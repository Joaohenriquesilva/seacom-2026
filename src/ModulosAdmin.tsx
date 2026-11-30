import { displayTime } from './lib/displayTime';
import IdentityEditor from './IdentityEditor';
import React,{useEffect,useState} from 'react';
import EditorNoticia from './EditorNoticia';
import ProgramacaoAdmin from './ProgramacaoAdmin';
import {newsPlainText} from './lib/newsRichText';
import {buildActivityWorkbook} from './lib/activityWorkbook';
import {supabase} from './lib/supabase';
const url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const sb=url&&key?supabase:null;
type News={id:string,title:string,summary:string,body:string,image_url:string|null,published:boolean};
type HomeSection={id:string,type:'hero'|'about'|'text'|'schedule'|'news'|'register',visible:boolean,title?:string,body?:string};
type Site={hero_badge:string,hero_title:string,hero_subtitle:string,cover_url:string,about_text:string,home_sections:HomeSection[],favicon_url?:string,header_logo_url?:string,header_name?:string,header_subtitle?:string,header_edition?:string,header_show_edition?:boolean,header_logo_size?:number};
const defaultSections:HomeSection[]=[{id:'hero',type:'hero',visible:true},{id:'about',type:'about',visible:true}];
const blank:News={id:'',title:'',summary:'',body:'',image_url:'',published:false};
export default function ModulosAdmin({isOwner,activeTab}:{isOwner:boolean,activeTab:string}){
 const [rights,setRights]=useState<Record<string,boolean>>({}),[news,setNews]=useState<News[]>([]),[draft,setDraft]=useState<News>(blank);
 const [site,setSite]=useState<Site>({hero_badge:'',hero_title:'',hero_subtitle:'',cover_url:'',about_text:'',home_sections:defaultSections,favicon_url:'',header_logo_url:'',header_name:'SEACOM',header_subtitle:'Semana Acadêmica de Comunicação',header_edition:'XIII EDIÇÃO • 2026',header_show_edition:true,header_logo_size:44});
 const [sectionNotice,setSectionNotice]=useState('');
 const [uploading,setUploading]=useState<'news'|'cover'|'favicon'|'logo'|null>(null);
 const [activities,setActivities]=useState<any[]>([]),[activity,setActivity]=useState(''),[qr,setQr]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [enrollments,setEnrollments]=useState<any[]>([]),[enrollLoading,setEnrollLoading]=useState(false),[enrollError,setEnrollError]=useState('');
 const [enrollmentRefresh,setEnrollmentRefresh]=useState(0);
 const [activityError,setActivityError]=useState('');
 const [showTotal,setShowTotal]=useState(false);
 const [total,setTotal]=useState<number|null>(null);
 const [totalError,setTotalError]=useState(false);
 const [totalRevision,setTotalRevision]=useState(0);
 const [activitiesLoading,setActivitiesLoading]=useState(false);
 const [qrLoading,setQrLoading]=useState(false);
 const [checkinLink,setCheckinLink]=useState('');
 const [copyStatus,setCopyStatus]=useState('');
 const permissions=['noticias.visualizar','noticias.criar','noticias.editar','noticias.excluir','noticias.publicar','site.editar','inscricoes.exportar','credenciamento.visualizar'];
 useEffect(()=>{if(!sb)return;(async()=>{
  const results=await Promise.all(permissions.map(async p=>{const {data}=await sb.rpc('seacom_can',{p_permission:p});return [p,!!data] as const}));
  setRights(Object.fromEntries(results));
  const [n,s]=await Promise.all([sb.from('seacom_news').select('*').order('created_at',{ascending:false}),sb.from('seacom_site_content').select('*').eq('id',1).single()]);
  if(n.error)setMessage('Não foi possível carregar as notícias: '+n.error.message);else setNews(n.data||[]);
  if(s.data){const {visual_theme,...content}=s.data;setSite({...content,home_sections:Array.isArray(s.data.home_sections)?s.data.home_sections:defaultSections,favicon_url:s.data.favicon_url||'',header_logo_url:s.data.header_logo_url||'',header_name:s.data.header_name??'SEACOM',header_subtitle:s.data.header_subtitle??'Semana Acadêmica de Comunicação',header_edition:s.data.header_edition??'XIII EDIÇÃO • 2026',header_show_edition:s.data.header_show_edition!==false,header_logo_size:s.data.header_logo_size??44});}
 })()},[]);
 async function uploadImage(file:File,kind:'news'|'cover'|'favicon'|'logo'){
  if(!sb)return;
  setMessage('');
  if(!file.type.startsWith('image/')||!['image/jpeg','image/png','image/webp'].includes(file.type)){setMessage('Selecione uma imagem JPG, PNG ou WebP.');return;}
  if(file.size>5*1024*1024){setMessage('A imagem deve ter no máximo 5 MB.');return;}
  setUploading(kind);
  try{
   const {data:{user},error:authError}=await sb.auth.getUser();if(authError||!user)throw Error('Entre novamente na área administrativa.');
   const extension=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
   const path=`${kind}/${user.id}/${crypto.randomUUID()}.${extension}`;
   const {error}=await sb.storage.from('seacom-images').upload(path,file,{contentType:file.type,upsert:false});
   if(error){
    if(/bucket not found/i.test(error.message))throw Error('O armazenamento de imagens ainda não está configurado. Contate a administração.');
    throw error;
   }
   const {data}=sb.storage.from('seacom-images').getPublicUrl(path);
   if(kind==='news')setDraft(old=>({...old,image_url:data.publicUrl}));
   else if(kind==='favicon')setSite(old=>({...old,favicon_url:data.publicUrl}));
   else if(kind==='logo')setSite(old=>({...old,header_logo_url:data.publicUrl}));
   else setSite(old=>({...old,cover_url:data.publicUrl}));
   setMessage('Imagem enviada. Clique em Salvar para publicar a alteração.');
  }catch(e:any){setMessage('Falha no envio da imagem: '+(e?.message||String(e)))}finally{setUploading(null)}
 }
 async function uploadInlineNewsImage(file:File):Promise<string>{
  if(!sb)throw Error('Serviço temporariamente indisponível.');
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Use JPG, PNG ou WebP.');
  if(file.size>5*1024*1024)throw Error('Cada imagem deve ter até 5 MB.');
  const {data:{user},error:authError}=await sb.auth.getUser();if(authError||!user)throw Error('Entre novamente na área administrativa.');
  const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
  const path=`news/${user.id}/${crypto.randomUUID()}.${ext}`;
  const {error}=await sb.storage.from('seacom-images').upload(path,file,{contentType:file.type,upsert:false});if(error)throw error;
  return sb.storage.from('seacom-images').getPublicUrl(path).data.publicUrl;
 }
 async function saveNews(){if(!sb)return;setBusy(true);setMessage('');try{
  if(!draft.title.trim()||!newsPlainText(draft.body))throw Error('Preencha título e texto.');
  const {data:{user}}=await sb.auth.getUser();if(!user)throw Error('Faça login novamente.');
  const payload={title:draft.title.trim(),summary:draft.summary,body:draft.body,image_url:draft.image_url||null,published:draft.published};
  const result=draft.id?await sb.from('seacom_news').update({...payload,updated_at:new Date().toISOString()}).eq('id',draft.id):await sb.from('seacom_news').insert({...payload,created_by:user.id});
  if(result.error)throw result.error;
  const {data,error}=await sb.from('seacom_news').select('*').order('created_at',{ascending:false});if(error)throw error;setNews(data||[]);setDraft(blank);setMessage('Notícia salva com sucesso.');window.dispatchEvent(new Event('seacom:content-updated'));
 }catch(e:any){setMessage(e.message)}finally{setBusy(false)}}
 async function removeNews(id:string){if(!sb||!window.confirm('Excluir definitivamente esta notícia?'))return;const {error}=await sb.from('seacom_news').delete().eq('id',id);if(error)setMessage(error.message);else{setNews(x=>x.filter(n=>n.id!==id));setMessage('Notícia excluída.');window.dispatchEvent(new Event('seacom:content-updated'))}}
 function changeSections(next:HomeSection[]){setSite(old=>({...old,home_sections:next}));setSectionNotice('Alterações pendentes. Clique em Salvar alterações da página inicial.');}
 function addHomeSection(type:HomeSection['type']){
  const existing=site.home_sections.find(s=>s.type===type);
  if(existing){
   if(existing.visible!==false){setSectionNotice('Este bloco já está na página inicial. Você pode mudar sua posição usando as setas abaixo.');return;}
   changeSections(site.home_sections.map(s=>s.id===existing.id?{...s,visible:true}:s));
   setSectionNotice('Bloco reativado! Clique em Salvar alterações da página inicial.');return;
  }
  changeSections([...site.home_sections,{id:crypto.randomUUID(),type,visible:true}]);
  setSectionNotice('Bloco adicionado! Clique em Salvar alterações da página inicial.');
 }
 function moveSection(index:number,direction:number){const next=[...site.home_sections];const target=index+direction;if(target<0||target>=next.length)return;[next[index],next[target]]=[next[target],next[index]];changeSections(next)}
 async function saveSite(){if(!sb)return;setBusy(true);const {error}=await sb.from('seacom_site_content').update({...site,updated_at:new Date().toISOString()}).eq('id',1);setMessage(error?'Erro ao salvar a página inicial: '+error.message:'Página inicial salva com sucesso. A página pública será atualizada automaticamente.');if(!error){setSectionNotice('');window.dispatchEvent(new Event('seacom:content-updated'));}setBusy(false)}
 useEffect(()=>{
  if(!sb||activeTab!=='attendance')return;
  let current=true;
  setActivitiesLoading(true);
  setActivityError('');
  void (async()=>{
   try {
    const {data,error}=await sb.from('activities').select('id,title,starts_at')
     .eq('is_published',true).order('starts_at').order('id');
    if(error)throw error;
    if(!current)return;
    const available=data||[];
    setActivities(available);
    if(!available.some(item=>item.id===activity)){
     setActivity('');setQr('');setCheckinLink('');setCopyStatus('');setEnrollments([]);
    }
   }catch(e:any){
    if(current)setActivityError(e.message);
   }finally{
    if(current)setActivitiesLoading(false);
   }
  })();
  return ()=>{current=false;};
 },[activeTab]);
 useEffect(()=>{
  if(!sb||activeTab!=='attendance'||!showTotal)return;
  let current=true;
  setTotal(null);
  setTotalError(false);
  void (async()=>{
   try {
    const {data,error}=await sb.rpc('seacom_total_inscritos');
    if(error||data===null)throw error;
    if(current)setTotal(Number(data));
   } catch {
    if(current)setTotalError(true);
   }
  })();
  return ()=>{current=false;};
 },[activeTab,showTotal,totalRevision]);
 useEffect(()=>{
  if(!sb||activeTab!=='attendance'||!activity)return;
  let current=true;
  setEnrollLoading(true);
  setEnrollError('');
  void (async()=>{
   try {
    const {data,error}=await sb.rpc('seacom_activity_enrollments',{p_activity_id:activity});
    if(error)throw error;
    if(current)setEnrollments(data||[]);
   }catch(e:any){
    if(current){setEnrollError(e.message);setEnrollments([]);}
   }finally{
    if(current)setEnrollLoading(false);
   }
  })();
  return ()=>{current=false;};
 },[activeTab,activity,enrollmentRefresh]);
 async function makeQR(){
  if(!activity||qrLoading)return;
  setQrLoading(true);
  setCopyStatus('');
  const link=window.location.origin+window.location.pathname+'?checkin='+encodeURIComponent(activity);
  try {
   const qrcode=await import('qrcode');
   setQr(await qrcode.toDataURL(link,{width:360,margin:2}));
   setCheckinLink(link);
  }catch(e:any){setMessage('QR Code: '+e.message)}
  finally{setQrLoading(false);}
 }
 async function copyCheckinLink(){
  try {
   await navigator.clipboard.writeText(checkinLink);
   setCopyStatus('Link copiado.');
  } catch {
   setCopyStatus('Selecione o endereço no campo e copie manualmente.');
  }
 }
 async function exportExcel(kind:'inscritos'|'presencas') {
  const selected=activities.find(item=>item.id===activity);
  if(!sb||!selected||busy)return;
  setBusy(true);
  setMessage('');
  try {
   const {bytes,count}=await buildActivityWorkbook(kind,selected.title,async(offset,end)=>{
    const {data,error}=await sb.rpc('seacom_attendance_export',{p_activity_id:selected.id}).range(offset,end);
    if(error)throw error;
    return data||[];
   });
   const fileUrl=URL.createObjectURL(new Blob([bytes],{
    type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
   }));
   const link=document.createElement('a');
   link.href=fileUrl;
   link.download='seacom-'+kind+'-'+selected.id+'.xlsx';
   link.click();
   window.setTimeout(()=>URL.revokeObjectURL(fileUrl),1000);
   setMessage(count ? count+' inscrições exportadas para '+selected.title+'.' : 'Planilha sem registros para '+selected.title+'.');
  }catch(error){
   setMessage('Não foi possível exportar: '+(error as Error).message);
  }finally{
   setBusy(false);
  }
 }
 const input='w-full border rounded-lg p-2',btn='bg-indigo-700 text-white rounded-lg px-4 py-2 disabled:opacity-50';
 return <div className="space-y-6 mt-5">{message&&<p role="alert" className="p-3 rounded-lg bg-amber-50 text-amber-900">{message}</p>}
 {activeTab==='identity'&&(isOwner||rights['site.editar'])&&<IdentityEditor/>}
 {activeTab==='identity'&&!isOwner&&!rights['site.editar']&&<p>Você não tem permissão para editar a identidade visual.</p>}
 {activeTab==='programming'&&<ProgramacaoAdmin isOwner={isOwner}/>}
 {activeTab==='news'&&(isOwner||rights['noticias.visualizar']||rights['noticias.criar']||rights['noticias.editar'])&&<section className="space-y-3"><h3 className="text-lg font-semibold">Notícias e comunicados</h3>{(isOwner||rights['noticias.criar']||rights['noticias.editar'])&&<div className="space-y-2 border rounded-xl p-4"><input className={input} placeholder="Título da notícia" value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/><input className={input} placeholder="Resumo" value={draft.summary} onChange={e=>setDraft({...draft,summary:e.target.value})}/><label className="block text-sm font-medium">Imagem de capa da notícia — proporção 4:3 (JPG, PNG ou WebP, até 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" className={input} disabled={!!uploading} onChange={e=>{const file=e.target.files?.[0];if(file)void uploadImage(file,'news');e.currentTarget.value='';}}/></label>{uploading==='news'&&<p role="status">Enviando imagem...</p>}{draft.image_url&&<img src={draft.image_url} alt="Prévia da capa da notícia em proporção 4:3" className="w-full max-w-md aspect-[4/3] rounded-xl object-cover"/>}<EditorNoticia onUploadImage={uploadInlineNewsImage} resetKey={draft.id||"nova-noticia"} value={draft.body} onChange={body=>setDraft(old=>({...old,body}))}/><label className="flex gap-2"><input type="checkbox" checked={draft.published} disabled={!isOwner&&!rights['noticias.publicar']} onChange={e=>setDraft({...draft,published:e.target.checked})}/> Publicar no site</label><button type="button" className={btn} disabled={busy||!!uploading||(!isOwner&&!(draft.id?rights['noticias.editar']:rights['noticias.criar']))} onClick={saveNews}>Salvar notícia</button>{draft.id&&<button type="button" className="ml-2 border rounded-lg px-4 py-2" onClick={()=>setDraft(blank)}>Cancelar edição</button>}</div>}
 {news.map(n=><div key={n.id} className="border rounded-xl p-3 flex justify-between gap-3"><div><strong>{n.title}</strong><p className="text-xs text-slate-500">{n.published?'Publicada':'Rascunho'}</p></div><div className="flex gap-2">{(isOwner||rights['noticias.editar'])&&<button type="button" className="border rounded-lg px-3" onClick={()=>setDraft(n)}>Editar</button>}{(isOwner||rights['noticias.excluir'])&&<button type="button" className="border border-red-300 text-red-700 rounded-lg px-3" onClick={()=>removeNews(n.id)}>Excluir</button>}</div></div>)}</section>}
 {activeTab==='home'&&(isOwner||rights['site.editar'])&&<section className="space-y-3"><h3 className="text-lg font-semibold">Página inicial e capa</h3><p className="text-sm text-slate-600">Envie uma imagem do seu computador. A imagem ficará disponível publicamente no site.</p>{([['hero_badge','Selo da capa'],['hero_title','Título principal'],['hero_subtitle','Subtítulo'],['about_text','Sobre o evento']] as const).map(([k,label])=><label key={k} className="block text-sm">{label}<textarea rows={k==='about_text'?3:1} className={input} value={site[k]} onChange={e=>setSite({...site,[k]:e.target.value})}/></label>)}<label className="block text-sm font-medium">Imagem de capa (JPG, PNG ou WebP, até 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" className={input} disabled={!!uploading} onChange={e=>{const file=e.target.files?.[0];if(file)void uploadImage(file,'cover');e.currentTarget.value='';}}/></label>{uploading==='cover'&&<p role="status">Enviando capa...</p>}{site.cover_url&&<img alt="Prévia da capa" src={site.cover_url} className="max-h-48 rounded-xl object-cover"/>}<div className="border rounded-xl p-4 space-y-2"><h4 className="font-bold">Ícone da aba do navegador (favicon)</h4><p className="text-sm text-slate-600">Envie uma imagem quadrada, de preferência PNG 512 × 512 pixels. Clique em Salvar alterações para aplicar.</p><input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Enviar ícone da página" disabled={!!uploading} onChange={e=>{const file=e.target.files?.[0];if(file)void uploadImage(file,'favicon');e.currentTarget.value='';}}/>{uploading==='favicon'&&<p role="status">Enviando ícone...</p>}{site.favicon_url&&<img src={site.favicon_url} alt="Prévia do ícone do site" className="w-16 h-16 object-contain rounded border"/>}</div><div className="border rounded-xl p-4 space-y-3"><div><h4 className="font-bold">Identidade do cabeçalho (parte superior do site)</h4><p className="text-sm text-slate-600">Personalize a logomarca, o nome, o subtítulo e o selo que aparecem no menu superior. Salve as alterações da página inicial para publicar.</p></div><label className="block text-sm">Nome principal<input className={input} value={site.header_name??''} onChange={e=>setSite(old=>({...old,header_name:e.target.value}))} placeholder="SEACOM"/></label><label className="block text-sm">Subtítulo<input className={input} value={site.header_subtitle??''} onChange={e=>setSite(old=>({...old,header_subtitle:e.target.value}))} placeholder="Semana Acadêmica de Comunicação"/></label><label className="block text-sm">Texto do selo da edição<input className={input} value={site.header_edition??''} onChange={e=>setSite(old=>({...old,header_edition:e.target.value}))} placeholder="XIII EDIÇÃO • 2026"/></label><label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={site.header_show_edition!==false} onChange={e=>setSite(old=>({...old,header_show_edition:e.target.checked}))}/>Mostrar selo da edição</label><label className="block text-sm font-medium">Enviar logomarca (PNG, JPG ou WebP, até 5 MB)<input type="file" accept="image/png,image/jpeg,image/webp" className={input} disabled={!!uploading} onChange={e=>{const file=e.target.files?.[0];if(file)void uploadImage(file,'logo');e.currentTarget.value='';}}/></label>{uploading==='logo'&&<p role="status">Enviando logomarca...</p>}{site.header_logo_url&&<div className="flex items-center gap-3"><img src={site.header_logo_url} alt="Prévia da logomarca" className="w-16 h-16 rounded-lg object-contain border"/><button type="button" className="border rounded-lg px-3 py-2 text-sm" onClick={()=>setSite(old=>({...old,header_logo_url:''}))}>Usar ícone original</button></div>}<label className="block text-sm">Tamanho da logomarca: {site.header_logo_size??44} px<input type="range" min="32" max="80" step="2" className="w-full" value={site.header_logo_size??44} onChange={e=>setSite(old=>({...old,header_logo_size:Number(e.target.value)}))}/></label><div className="border rounded-xl p-3 bg-surface flex items-center gap-3"><div className="rounded-xl bg-indigo-600 flex items-center justify-center text-white font-bold shrink-0 overflow-hidden" style={{width:site.header_logo_size??44,height:site.header_logo_size??44}}>{site.header_logo_url?<img src={site.header_logo_url} alt="" className="w-full h-full object-contain"/>:'◉'}</div><div className="min-w-0"><div className="flex items-center gap-2 flex-wrap"><strong className="text-xl">{site.header_name||'SEACOM'}</strong>{site.header_show_edition!==false&&site.header_edition&&<span className="text-xs bg-indigo-50 text-indigo-700 px-2 py-1 rounded">{site.header_edition}</span>}</div><p className="text-xs text-slate-500">{site.header_subtitle}</p></div></div></div><div className="border rounded-xl p-4 space-y-3"><div><h4 className="font-bold">Organizar seções da página inicial</h4><p className="text-sm text-slate-600">Use as setas para mudar a ordem, marque as seções visíveis e adicione blocos de informações. As alterações só aparecem no site depois de salvar.</p></div>{site.home_sections.map((section,index)=><div key={section.id} className="border rounded-lg p-3 space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={section.visible!==false} onChange={e=>changeSections(site.home_sections.map((x,i)=>i===index?{...x,visible:e.target.checked}:x))}/>{section.type==='hero'?'Capa principal':section.type==='about'?'Sobre a SEACOM':section.type==='schedule'?'Programação':section.type==='news'?'Notícias':section.type==='register'?'Inscrições':section.title||'Bloco de informações'}</label><div className="flex gap-2"><button type="button" className="border rounded-lg px-3 py-1 disabled:opacity-40" disabled={index===0} onClick={()=>moveSection(index,-1)} aria-label="Mover seção para cima">↑</button><button type="button" className="border rounded-lg px-3 py-1 disabled:opacity-40" disabled={index===site.home_sections.length-1} onClick={()=>moveSection(index,1)} aria-label="Mover seção para baixo">↓</button>{!['hero','about'].includes(section.type)&&<button type="button" className="border border-red-300 text-red-700 rounded-lg px-3 py-1" onClick={()=>changeSections(site.home_sections.filter(x=>x.id!==section.id))}>Remover</button>}</div></div>{section.type==='text'&&<><input className={input} aria-label="Título do bloco" placeholder="Título do bloco" value={section.title||''} onChange={e=>changeSections(site.home_sections.map((x,i)=>i===index?{...x,title:e.target.value}:x))}/><textarea className={input} rows={3} aria-label="Texto do bloco" placeholder="Conteúdo do bloco" value={section.body||''} onChange={e=>changeSections(site.home_sections.map((x,i)=>i===index?{...x,body:e.target.value}:x))}/></>}</div>)}<button type="button" className="border border-indigo-300 text-indigo-700 rounded-lg px-4 py-2" onClick={()=>changeSections([...site.home_sections,{id:crypto.randomUUID(),type:'text',visible:true,title:'Nova seção',body:''}])}>+ Adicionar seção de texto</button><div className="flex flex-wrap gap-2 pt-2">{([['schedule','Programação'],['news','Notícias'],['register','Inscrições']] as const).map(([type,label])=><button key={type} type="button" className="border border-indigo-300 text-indigo-700 rounded-lg px-4 py-2 disabled:opacity-40" onClick={()=>addHomeSection(type)}>{site.home_sections.some(s=>s.type===type&&s.visible!==false)?'✓ '+label+' já está na página':site.home_sections.some(s=>s.type===type)?'+ Mostrar '+label:'+ Adicionar '+label}</button>)}</div><p role="status" className="text-sm text-indigo-700" aria-live="polite">{sectionNotice}</p><p className="text-xs text-slate-500">Os blocos mostram uma prévia e um botão para abrir a aba completa. Você pode reorganizar, ocultar ou remover cada bloco.</p></div><button type="button" className={btn} disabled={busy||!!uploading} onClick={saveSite}>Salvar alterações da página inicial</button></section>}
 {activeTab==='attendance'&&(isOwner||rights['inscricoes.exportar']||rights['credenciamento.visualizar'])&&<section className="space-y-3"><h3 className="text-lg font-semibold">QR Code e lista de presença</h3><p className="text-sm text-slate-600">O QR Code abre a confirmação autenticada. Somente participantes com inscrição confirmada e conta Auth com o mesmo e-mail poderão registrar presença, próximo ao horário da atividade.</p><label className="block text-sm font-medium">Evento ou atividade
 <select className={input} value={showTotal?'all':activity} disabled={busy||qrLoading} onChange={e=>{
  const all=e.target.value==='all';
  setShowTotal(all);setActivity(all?'':e.target.value);
  setQr('');setCheckinLink('');setCopyStatus('');setEnrollments([]);setEnrollError('');setMessage('');
 }}>
  <option value="">{activitiesLoading?'Carregando atividades…':activities.length?'Selecione uma atividade':'Nenhuma atividade publicada'}</option>
  <option value="all">Total de inscritos em todos os eventos</option>
  {activities.map(a=><option key={a.id} value={a.id}>{a.title}{a.starts_at?' · '+displayTime(new Date(a.starts_at).toLocaleString('pt-BR',{timeZone:'America/Rio_Branco',dateStyle:'short',timeStyle:'short'})):''}{activities.some(other=>other.id!==a.id&&other.title===a.title&&other.starts_at===a.starts_at)?' · '+a.id:''}</option>)}
 </select></label>
 {activityError&&<p role="alert">Não foi possível carregar as atividades. {activityError}</p>}
 {showTotal?<div className="rounded-xl border p-4 space-y-2">
  <h4 className="font-bold">Total de inscritos em todos os eventos</h4>
  {totalError?<p role="alert">Não foi possível consultar o total de inscritos.</p>:<p role="status">
   {total===null?'Calculando total…':total.toLocaleString('pt-BR')+' '+(total===1?'pessoa inscrita':'pessoas inscritas')}
  </p>}
  {(total!==null||totalError)&&<button type="button" className="border rounded-lg px-3 py-2"
   onClick={()=>setTotalRevision(value=>value+1)}>Atualizar total</button>}
 </div>:<>
 <div className="flex flex-wrap gap-2">
  <button type="button" className={btn} disabled={!activity||qrLoading||activitiesLoading||!!activityError} onClick={makeQR}>Gerar QR Code</button>
  {(isOwner||rights['inscricoes.exportar'])&&<>
   <button type="button" className={btn} disabled={!activity||busy||activitiesLoading||!!activityError} onClick={()=>void exportExcel('presencas')}>Exportar presenças (.xlsx)</button>
   <button type="button" className={btn} disabled={!activity||busy||activitiesLoading||!!activityError} onClick={()=>void exportExcel('inscritos')}>Exportar lista de inscritos (.xlsx)</button>
   <p className="basis-full text-sm text-slate-600">Para imprimir a lista de inscritos, abra a planilha exportada no Excel e selecione Arquivo → Imprimir.</p>
  </>}
 </div>{qr&&<div className="space-y-3">
  <img src={qr} alt="QR Code da atividade selecionada" className="w-64 h-64"/>
  <a href={qr} download={`seacom-qr-${activity}.png`} className="underline text-indigo-700">Baixar QR Code PNG</a>
  <label className="block text-sm font-medium">Link para confirmar presença
   <input className={input} readOnly value={checkinLink} onFocus={event=>event.currentTarget.select()}/>
  </label>
  <button type="button" className={btn} onClick={copyCheckinLink}>Copiar link</button>
  <p role="status" className="text-sm">{copyStatus}</p>
 </div>}
 {activity&&<div className="border rounded-xl p-4 space-y-3"><div className="flex flex-wrap justify-between items-center gap-2"><h4 className="font-bold">Participantes inscritos nesta atividade ({enrollments.length})</h4><button type="button" className="border rounded-lg px-3 py-2 disabled:opacity-50" onClick={()=>setEnrollmentRefresh(value=>value+1)} disabled={enrollLoading}>{enrollLoading?'Atualizando...':'Atualizar lista'}</button></div>
 <p className="text-sm text-slate-600">Inscrição e presença são etapas diferentes. A presença só fica confirmada depois que o participante usa o QR Code no horário permitido.</p>
 {enrollError&&<p role="alert" className="text-red-700 text-sm">Não foi possível consultar inscritos: {enrollError}.</p>}
 {!enrollLoading&&!enrollError&&enrollments.length===0&&<p className="text-sm text-slate-500">Nenhuma inscrição encontrada para esta atividade.</p>}
 {enrollments.length>0&&<div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr className="border-b"><th className="p-2">Nome</th><th className="p-2">E-mail</th><th className="p-2">Inscrição</th><th className="p-2">Presença</th></tr></thead><tbody>{enrollments.map((r:any)=><tr key={r.registration_id} className="border-b"><td className="p-2">{r.nome}</td><td className="p-2">{r.email}</td><td className="p-2">{r.status_inscricao}</td><td className="p-2">{r.confirmado_em?'Confirmada':'Pendente'}</td></tr>)}</tbody></table></div>}</div>}</>}</section>}
 {['news','home','attendance'].includes(activeTab)&&!isOwner&&((activeTab==='news'&&!rights['noticias.visualizar']&&!rights['noticias.criar']&&!rights['noticias.editar'])||(activeTab==='home'&&!rights['site.editar'])||(activeTab==='attendance'&&!rights['inscricoes.exportar']&&!rights['credenciamento.visualizar']))&&<p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">Você não tem permissão para acessar esta seção. Solicite acesso à administração principal.</p>}
 </div>
}
