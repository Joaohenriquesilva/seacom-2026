import React,{useEffect,useRef,useState} from 'react';

type Position={latitude:number;longitude:number;accuracy:number};
const OUTSIDE='Usuário Não Presente no Local';

export default function Checkin(){
 const [client,setClient]=useState<any>(null),[session,setSession]=useState<any>(null),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[position,setPosition]=useState<Position|null>(null),[locating,setLocating]=useState(false);
 const [address,setAddress]=useState<string|null>(null);
 const locationRequestRef=useRef(0);
 const id=new URLSearchParams(window.location.search).get('checkin')||'';
 function requestLocation(){
  const requestId=++locationRequestRef.current;
  setPosition(null);setLocating(true);setMessage('');
  if(!window.isSecureContext||!navigator.geolocation){setLocating(false);setMessage('Ative a localização em um navegador com HTTPS para validar a presença.');return;}
  navigator.geolocation.getCurrentPosition(
   p=>{if(requestId!==locationRequestRef.current)return;setPosition({latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy});setMessage('');setLocating(false)},
   e=>{if(requestId!==locationRequestRef.current)return;setLocating(false);setMessage(e.code===1?'Localização bloqueada. Permita a localização precisa nas configurações deste site e tente novamente. Se abriu o link dentro de um aplicativo, abra-o no navegador.':e.code===3?'Não foi possível obter a localização a tempo. Tente novamente.':'Não foi possível identificar sua localização. Ative o GPS e tente novamente.')},
   {enableHighAccuracy:true,timeout:20000,maximumAge:0}
  );
 }
 useEffect(()=>{let active=true;let sub:any;(async()=>{try{const {supabase:c}=await import('./lib/supabase');if(!active)return;setClient(c);const {data}=await c.auth.getSession();if(active)setSession(data.session);const {data:a}=c.auth.onAuthStateChange((_e:any,s:any)=>{if(active)setSession(s)});sub=a.subscription}catch(e:any){if(active)setMessage(e.message)}})();return()=>{active=false;locationRequestRef.current++;sub?.unsubscribe()}},[]);
 useEffect(()=>{
  if(!client||!id)return;
  let active=true;
  void (async()=>{
   const {data,error}=await client.rpc('seacom_checkin_address',{p_activity_id:id});
   if(active&&!error)setAddress(data);
  })();
  return()=>{active=false;};
 },[client,id]);
 async function login(e:React.FormEvent){e.preventDefault();if(!client||busy)return;setBusy(true);setMessage('');const {error}=await client.auth.signInWithPassword({email,password});setPassword('');setBusy(false);if(error){setMessage(error.message);return;}}
 async function checkin(){if(!client||busy||locating)return;if(!position){requestLocation();return;}setBusy(true);try{const {data,error}=await client.rpc('seacom_checkin_local',{p_activity_id:id,p_latitude:position.latitude,p_longitude:position.longitude,p_accuracy:position.accuracy});if(error){setMessage(/fora do local|localização fora|localizacao fora/i.test(error.message)?OUTSIDE:error.message)}else setMessage(data||'Presença confirmada.')}catch{setMessage('Não foi possível validar a presença. Tente novamente.')}finally{setBusy(false)}}
 return <main className="min-h-screen bg-slate-50 p-6"><section className="max-w-lg mx-auto bg-surface rounded-2xl shadow p-6 space-y-4"><h1 className="text-2xl font-bold">SEACOM 2026 — Confirmar presença</h1><p>Para confirmar sua presença, permita o acesso à localização do dispositivo e esteja no local de confirmação da atividade{address ? <>: <strong>{address}</strong>.</> : "."}</p><button type="button" disabled={locating||busy} onClick={requestLocation} className="w-full rounded-lg border border-indigo-700 p-3 font-semibold text-indigo-700 disabled:opacity-50">{locating?"Buscando localização…":position?"Atualizar localização":"Ativar localização"}</button>{position&&<p role="status" className="text-sm text-slate-600">Localização obtida.</p>}{message&&<p role="status" className="bg-indigo-50 rounded-lg p-3">{message}</p>}{!session?<form onSubmit={login} className="space-y-3"><p>Entre com o e-mail e a senha da sua inscrição.</p><input required type="email" className="border rounded-lg p-3 w-full" placeholder="E-mail" value={email} onChange={e=>setEmail(e.target.value)}/><input required type="password" className="border rounded-lg p-3 w-full" placeholder="Senha" value={password} onChange={e=>setPassword(e.target.value)}/><button disabled={busy||!client} className="bg-indigo-700 text-white rounded-lg p-3 w-full">Entrar</button></form>:<><p>Conectado: <strong>{session.user.email}</strong></p><button disabled={busy||locating||!position} onClick={checkin} className="bg-indigo-700 text-white rounded-lg p-3 w-full">Confirmar presença</button><button onClick={()=>{locationRequestRef.current++;setPosition(null);setLocating(false);setMessage('');void client.auth.signOut();}} className="underline">Trocar conta</button></>}<a href="/" className="block underline text-indigo-700">Voltar ao site</a></section></main>
}
