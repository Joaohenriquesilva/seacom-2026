import React, { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';

type Activity = { id: string; title: string; starts_at: string };
type Preview = { count: number; audience: string };
const field = 'mt-1 w-full rounded-xl border px-3 py-2';
const button = 'rounded-xl bg-indigo-700 px-4 py-2 text-white font-semibold disabled:opacity-50';
const date = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Rio_Branco', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
});

async function notice(body: Record<string, unknown>) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Entre novamente no painel.');
  const response = await fetch(import.meta.env.VITE_SUPABASE_URL + '/functions/v1/seacom-send-participant-notice', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      Authorization: 'Bearer ' + session.access_token,
    },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'A função de envio está indisponível.');
  return result;
}

export default function EmailInscritosAdmin() {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [activity, setActivity] = useState('all');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [images, setImages] = useState<{ path: string; url: string; alt: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [uncertain, setUncertain] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data, error } = await supabase.from('activities').select('id,title,starts_at').order('starts_at');
      if (!active) return;
      if (error) setStatus('Não foi possível carregar as atividades.');
      else setActivities(data || []);
    }
    void load();
    return () => { active = false; };
  }, []);

  async function addImage(file: File) {
    const extension = { 'image/png': 'png', 'image/jpeg': 'jpg' }[file.type];
    if (!extension || file.size === 0 || file.size > 5 * 1024 * 1024 || images.length >= 5) {
      setStatus('Escolha até cinco imagens JPG ou PNG de até 5 MB cada.');
      return;
    }
    setUploading(true);
    setStatus('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Entre novamente no painel.');
      const bucket = supabase.storage.from('seacom-images');
      const path = `cover/${session.user.id}/email-${crypto.randomUUID()}.${extension}`;
      const { error } = await bucket.upload(path, file, { contentType: file.type });
      if (error) throw new Error(error.message);
      setImages(current => [...current, { path, url: bucket.getPublicUrl(path).data.publicUrl, alt: '' }]);
    } catch (error) {
      setStatus('Não foi possível carregar a imagem. ' + (error instanceof Error ? error.message : ''));
    } finally {
      setUploading(false);
    }
  }

  async function review(event: React.FormEvent) {
    event.preventDefault();
    if (busy || uploading || uncertain || !subject.trim() || (!message.trim() && !images.length)) return;
    setBusy(true);
    setStatus('');
    try {
      const result: Preview = await notice({ action: 'count', activity });
      if (result.count) setPreview(result);
      else setStatus('Nenhum inscrito confirmado com e-mail válido para este público.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Não foi possível conferir o público.');
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!preview || busy || uncertain) return;
    setBusy(true);
    setStatus('');
    try {
      const result = await notice({
        action: 'send', activity, subject, message, audience: preview.audience, requestId: crypto.randomUUID(),
        ...(images.length ? { images: images.map(({ path, alt }) => ({ path, alt })) } : {}),
      });
      setStatus(`${result.accepted} de ${result.total} e-mails aceitos pelo Brevo.${result.error ? ' ' + result.error : ''}`);
      setUncertain(!!result.error);
      if (!result.error) { setSubject(''); setMessage(''); setImages([]); }
    } catch (error) {
      setStatus((error instanceof Error ? error.message + ' ' : '') + 'Confira o histórico no Brevo antes de tentar novamente.');
      setUncertain(true);
    } finally {
      setPreview(null);
      setBusy(false);
    }
  }

  return <section className="max-w-3xl space-y-4">
    <h2 className="text-lg font-bold">E-mails aos inscritos</h2>
    <form className="space-y-4" onSubmit={review}>
      <fieldset className="space-y-4" disabled={busy || uploading || !!preview || uncertain}>
        <label className="block">Destinatários
          <select className={field} value={activity} onChange={e => setActivity(e.target.value)}>
            <option value="all">Todos os inscritos confirmados</option>
            {activities.map(item => <option key={item.id} value={item.id}>
              {item.title} · {item.starts_at ? date.format(new Date(item.starts_at)) : 'Horário a definir'}
            </option>)}
          </select>
        </label>
        <label className="block">Assunto
          <input className={field} required maxLength={160} value={subject} onChange={e => setSubject(e.target.value)} />
        </label>
        <label className="block">Mensagem
          <textarea className={field} required={!images.length} rows={9} maxLength={10000} value={message} onChange={e => setMessage(e.target.value)} />
        </label>
        <label className="block">
          Inserir imagem no corpo do e-mail (JPG ou PNG)
          <input className={field} type="file" accept="image/png,image/jpeg" disabled={images.length >= 5}
            onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void addImage(file);
            }} />
        </label>
        <p className="text-sm text-slate-600">As imagens aparecem abaixo do texto. Envie somente imagens que possam ficar públicas.</p>
        {images.map(image => <div key={image.path} className="space-y-2 rounded-xl border p-3">
          <img className="max-h-40 max-w-full" src={image.url} alt={image.alt || 'Imagem do e-mail'} />
          <label className="block">Descrição da imagem
            <input className={field} maxLength={160} value={image.alt} onChange={event => {
              const alt = event.target.value;
              setImages(current => current.map(item => item.path === image.path ? { ...item, alt } : item));
            }} />
          </label>
          <button className="underline" type="button" onClick={() => setImages(current => current.filter(item => item.path !== image.path))}>Remover imagem</button>
        </div>)}
        {uploading && <p role="status">Carregando imagem…</p>}
        {!preview && <button className={button} type="submit">{busy ? 'Aguarde…' : 'Revisar envio'}</button>}
      </fieldset>
    </form>
    {preview && <section className="space-y-3 rounded-xl border p-4" aria-label="Revisão do envio">
      <p><strong>{preview.count}</strong> {preview.count === 1 ? 'destinatário' : 'destinatários'}. Cada endereço recebe uma única cópia.</p>
      <p className="font-bold break-words">{subject}</p>
      <p className="whitespace-pre-wrap break-words">{message}</p>
      {images.map(image => <img key={image.path} className="h-auto max-w-full" src={image.url} alt={image.alt} />)}
      <button className={button} type="button" disabled={busy} onClick={send}>{busy ? 'Enviando…' : 'Confirmar envio'}</button>
      <button className="ml-3 underline" type="button" disabled={busy} onClick={() => setPreview(null)}>Voltar à edição</button>
    </section>}
    {status && <p role="status">{status}</p>}
    {uncertain && <button type="button" className="underline" onClick={() => setUncertain(false)}>Já conferi o histórico</button>}
  </section>;
}
