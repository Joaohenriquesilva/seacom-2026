import React, { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { rioBrancoInput, type RegistrationSettings } from './lib/registrationDeadlines';

export default function RegistrationDeadlineAdmin({ items }: { items: { id: string; title: string }[] }) {
  const [settings, setSettings] = useState<RegistrationSettings>();
  const [activity, setActivity] = useState('');
  const [deadline, setDeadline] = useState('');
  const [notice, setNotice] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    async function load() {
      const { data, error } = await supabase.from('seacom_registration_settings')
        .select('closes_at,message,activity_deadlines').eq('id', 1).single();
      if (error) {
        setStatus('Não foi possível carregar as configurações de inscrições.');
        return;
      }
      setSettings(data);
      setDeadline(rioBrancoInput(data.closes_at));
      setNotice(data.message);
    }
    void load();
  }, []);

  async function save(reopen: boolean) {
    if (!settings || busy) return;
    setBusy(true);
    setStatus('');
    try {
      const savedDeadline = reopen ? '' : deadline;
      const { error } = await supabase.rpc('seacom_save_registration_deadline', {
        p_activity: activity || null,
        p_local: savedDeadline || null,
        p_message: activity ? null : notice,
      });
      if (error) throw error;
      const { data, error: readError } = await supabase.from('seacom_registration_settings')
        .select('closes_at,message,activity_deadlines').eq('id', 1).single();
      if (readError) {
        setSettings(undefined);
        setStatus('Alteração salva. Atualize a página para recarregar as configurações.');
      } else {
        setSettings(data);
        setDeadline(rioBrancoInput(activity ? data.activity_deadlines[activity] : data.closes_at));
        setNotice(data.message);
        setStatus(reopen ? 'Prazo removido.' : 'Configurações de inscrições salvas.');
      }
      window.dispatchEvent(new Event('seacom:content-updated'));
    } catch (error) {
      setStatus('Não foi possível salvar. ' + ((error as { message?: string })?.message || 'Tente novamente.'));
    } finally {
      setBusy(false);
    }
  }

  return <section className="rounded-2xl border bg-surface p-5 space-y-3">
    <h2 className="text-lg font-bold">Encerramento das inscrições</h2>
    {settings && <form className="space-y-3" onSubmit={event => { event.preventDefault(); void save(false); }}>
      <label className="block">Aplicar a
        <select className="block w-full rounded-lg border p-2" value={activity} disabled={busy} onChange={event => {
          const id = event.target.value;
          setActivity(id);
          setDeadline(rioBrancoInput(id ? settings.activity_deadlines[id] : settings.closes_at));
          setNotice(settings.message);
          setStatus('');
        }}>
          <option value="">Todas as inscrições</option>
          {items.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </label>
      <label className="block">Data e hora de encerramento (horário de Rio Branco)
        <input className="block rounded-lg border p-2" type="datetime-local" value={deadline}
          disabled={busy} onChange={event => setDeadline(event.target.value)} />
      </label>
      {activity ? <p className="text-sm">O prazo geral também se aplica a esta atividade.</p> :
        <label className="block">Texto exibido na aba Inscrição
          <textarea className="block w-full rounded-lg border p-2" maxLength={3000} rows={4}
            disabled={busy} value={notice} onChange={event => setNotice(event.target.value)} />
        </label>}
      <div className="flex flex-wrap gap-2">
        <button className="rounded-lg bg-indigo-600 px-4 py-2 text-white disabled:opacity-50" disabled={busy} type="submit">Salvar</button>
        <button className="rounded-lg border px-4 py-2 disabled:opacity-50" disabled={busy || !deadline}
          type="button" onClick={() => void save(true)}>Reabrir e remover prazo</button>
      </div>
    </form>}
    <p role="status" className="text-sm">{status || (!settings ? 'Carregando configurações…' : '')}</p>
  </section>;
}
