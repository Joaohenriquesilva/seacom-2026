import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) => Response.json(body, { status, headers: cors });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const escapeHtml = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Método não permitido.' });

  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const token = /^Bearer (\S+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1];
    if (!token) return reply(401, { error: 'Faça login novamente.' });
    const { data: { user }, error: authError } = await db.auth.getUser(token);
    if (authError || !user) return reply(401, { error: 'Faça login novamente.' });
    const { data: admin, error: permissionError } = await db.from('admin_members')
      .select('is_owner,is_active').eq('user_id', user.id).maybeSingle();
    if (permissionError) throw permissionError;
    if (!admin?.is_owner || !admin.is_active) return reply(403, { error: 'Acesso restrito à administração principal.' });

    const body = await req.json().catch(() => null);
    const activity = body?.activity;
    if (!body || !['count', 'send'].includes(body.action) ||
        (activity !== 'all' && (typeof activity !== 'string' || !uuid.test(activity)))) {
      return reply(400, { error: 'Selecione um público válido.' });
    }

    const query = () => {
      const rows = db.from('registration_activities')
        .select('registration_id,activity_id,registrations!inner(status,participants!inner(email))')
        .eq('registrations.status', 'confirmed')
        .order('registration_id').order('activity_id');
      return activity === 'all' ? rows : rows.eq('activity_id', activity);
    };
    const addresses = new Set<string>();
    const pageSize = 500;
    for (let start = 0; ; start += pageSize) {
      const { data, error } = await query().range(start, start + pageSize - 1);
      if (error) throw error;
      const rows = data as unknown as { registrations: { participants: { email: string | null } } }[];
      for (const row of rows) {
        const address = row.registrations.participants.email?.trim().toLowerCase();
        if (address && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) addresses.add(address);
      }
      if (rows.length < pageSize) break;
    }
    const recipients = [...addresses].sort();
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(recipients)));
    const audience = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    if (body.action === 'count') return reply(200, { count: recipients.length, audience });
    if (!recipients.length || body.audience !== audience) {
      return reply(409, { error: 'A lista mudou ou está vazia. Confira o público novamente.' });
    }

    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const images = body.images ?? [];
    if (!Array.isArray(images) || images.length > 5 || images.some(image =>
      !image || typeof image.path !== 'string' || typeof image.alt !== 'string' || image.alt.length > 160 ||
      !new RegExp(`^cover/${user.id}/email-[a-f0-9-]{36}\\.(png|jpg)$`).test(image.path))) {
      return reply(400, { error: 'Confira as imagens da mensagem.' });
    }
    if (!subject || subject.length > 160 || /[\r\n]/.test(subject) || (!message && !images.length) || message.length > 10000 || !uuid.test(body.requestId ?? '')) {
      return reply(400, { error: 'Confira o assunto e a mensagem.' });
    }
    const key = Deno.env.get('BREVO_API_KEY')?.trim();
    const from = Deno.env.get('SEACOM_EMAIL_FROM')?.trim();
    if (!key || !from) return reply(500, { error: 'O remetente ou a chave do Brevo ainda não está configurado.' });
    const legacy = /^([^<>]*)<([^<>]+)>$/.exec(from);
    const sender = { email: legacy?.[2].trim() || from, name: Deno.env.get('SEACOM_EMAIL_FROM_NAME')?.trim() || legacy?.[1].trim() || 'SEACOM 2026' };

    // Cada versão recebe um único destinatário. Os endereços ficam no servidor.
    const linkedImages = images.map(({ path, alt }) => ({
      url: db.storage.from('seacom-images').getPublicUrl(path).data.publicUrl,
      alt: alt.trim() || 'Imagem do e-mail',
    }));
    const htmlImages = linkedImages.map(({ url, alt }) =>
      `<p><img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0"></p>`
    ).join('');
    const htmlContent = '<html><body><div style="white-space:pre-wrap">' +
      escapeHtml(message).replace(/\r?\n/g, '<br>') + '</div>' + htmlImages + '</body></html>';
    const textContent = [message, ...linkedImages.map(({ url, alt }) => `${alt} — ${url}`)].filter(Boolean).join('\n\n');
    let accepted = 0;
    for (let start = 0; start < recipients.length; start += 500) {
      const batch = recipients.slice(start, start + 500);
      // Altera apenas os últimos oito dígitos para distinguir os lotes do mesmo envio.
      const idempotencyKey = body.requestId.slice(0, 28) +
        ((parseInt(body.requestId.slice(28), 16) ^ (start / 500)) >>> 0).toString(16).padStart(8, '0');
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', signal: AbortSignal.timeout(15000),
        headers: { 'api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender, subject, htmlContent, textContent, headers: { idempotencyKey },
          messageVersions: batch.map(email => ({ to: [{ email }] })),
        }),
      }).catch(() => null);
      if (!response?.ok) return reply(200, {
        accepted, total: recipients.length,
        error: 'O envio foi interrompido. Consulte o histórico no Brevo antes de reenviar, pois o último lote pode ter sido aceito.',
      });
      accepted += batch.length;
    }
    return reply(200, { accepted, total: recipients.length });
  } catch {
    return reply(500, { error: 'Não foi possível confirmar a operação. Se iniciou um envio, confira o histórico no Brevo antes de tentar novamente.' });
  }
});
