const $=i=>document.getElementById(i), MAX=32*1024*1024, KEEP=30, TZ='Europe/Madrid', H=36e5;
const el=(t,p={},...k)=>{const e=Object.assign(document.createElement(t),p);e.append(...k);return e};
const pad=n=>String(n).padStart(2,'0');
// Las fechas son textos AAAA-MM-DD; el día empieza a las 3:00 de Madrid.
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:TZ,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'});
const wall=t=>{const p={};fmt.formatToParts(t).forEach(x=>p[x.type]=+x.value);return Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second)};
const dayOf=t=>new Date(wall(t)-3*H).toISOString().slice(0,10);
const dt=k=>new Date(k+'T12:00:00Z');
const add=(k,n)=>new Date(+dt(k)+n*24*H).toISOString().slice(0,10);
const closes=t=>{const w=+new Date(add(dayOf(t),1)+'T03:00:00Z'),s=Math.floor(t/1000)*1000;let e=w-(wall(s)-s);return w-(wall(e)-e)};
const nice=(k,o)=>dt(k).toLocaleDateString('es-ES',{timeZone:'UTC',...o});
const time=t=>new Date(t).toLocaleTimeString('es-ES',{timeZone:TZ,hour:'2-digit',minute:'2-digit'});
let sb,today=dayOf(Date.now()),sel=today,uid=null,members=[],videos=[],ready=false,busy=false,editing=false,claim='',armed='',urls={},cleaned=false;
const say=t=>$('msg').textContent=t||'';
const vid=(u,d)=>videos.find(v=>v.member===u&&v.day===d);
const me=()=>members.find(m=>m.id===uid);
const inDay=d=>members.filter(m=>m.joined<=d||vid(m.id,d));
const streak=u=>{let d=vid(u,today)?today:add(today,-1),n=0;while(vid(u,d)){n++;d=add(d,-1)}return n};
const ok=({data,error})=>{if(error)throw error;return data};

function tick(){
 const now=Date.now(),k=dayOf(now);
 if(k!==today){if(sel===today)sel=k;today=k;render();load()}
 const s=Math.max(0,Math.ceil((closes(now)-now)/1000));
 $('clock').textContent=pad(Math.floor(s/3600))+':'+pad(Math.floor(s/60)%60)+':'+pad(s%60);
}
function render(){
 const m=me(),mine=m&&vid(uid,today);
 $('who').hidden=!m;if(m)$('hi').textContent='Hola, '+m.name;
 $('join').hidden=!(ready&&(!m||editing));$('codebox').hidden=!!m;$('code').required=!m;$('cancel').hidden=!(editing||claim);
 $('enter').textContent=editing?'Guardar nombre':claim?'Sí, soy yo':'Entrar al reto';
 $('act').hidden=!(m&&!mine&&!busy&&!editing);
 if(ready)$('lead').textContent=!m?'Entra con tu nombre y el código del grupo.':mine?'Hoy ya has cumplido. A las 3:00 podrás mandar el siguiente vídeo.':'Te queda este tiempo para mandar tu vídeo de hoy. El día cierra a las 3:00.';
 $('board').hidden=$('main').hidden=!m;if(!m)return;
 $('lanes').replaceChildren(...members.map(p=>{const v=vid(p.id,today),n=streak(p.id);
  return el('li',{},el('div',{className:'lane'+(v?' ok':'')},el('span',{className:'n',textContent:p.name}),el('span',{className:'bar'},el('i')),
   el('span',{className:'s'},v?'Enviado '+time(v.sent_at):'Falta',el('small',{textContent:n?'Racha: '+n+(n===1?' día':' días'):'Sin racha'}))))}));
 const first=[today,...members.map(p=>p.joined),...videos.map(v=>v.day)].sort()[0],ds=[];
 for(let d=today;d>=first&&ds.length<=KEEP;d=add(d,-1))ds.push(d);
 $('days').replaceChildren(...ds.map(d=>{const P=inDay(d),b=el('button',{type:'button',className:'day'},el('b',{textContent:P.filter(p=>vid(p.id,d)).length+'/'+P.length}),d===today?'Hoy':nice(d,{weekday:'short',day:'numeric',month:'short'}));
  b.setAttribute('aria-pressed',d===sel);b.onclick=()=>{sel=d;armed='';render();sign()};return b}));
 const P=inDay(sel),miss=P.filter(p=>!vid(p.id,sel)),now=sel===today;
 $('title').textContent=now?'Vídeos de hoy':'Vídeos del '+nice(sel,{weekday:'long',day:'numeric',month:'long'});
 $('sum').textContent=!P.length?'':!miss.length?'Han cumplido todos.':(now?'Faltan por mandar: ':'No lo mandaron: ')+miss.map(p=>p.name).join(', ')+'.';
 $('copy').hidden=!(now&&miss.length);
 const g=$('grid'),old=new Map([...g.children].map(c=>[c.dataset.k,c]));
 // se conservan las tarjetas sin cambios para no cortar un vídeo en marcha
 const next=P.map(p=>{const v=vid(p.id,sel),url=v&&urls[v.path],k=[p.id,sel,p.name,v?.path,!!url,now,armed===p.id].join('|');if(old.has(k))return old.get(k);
  let f;if(url){const x=el('video',{controls:true,playsInline:true,preload:'metadata',src:url+'#t=0.1'});f=el('div',{className:'frame has'},x);x.onerror=()=>{f.className='frame';f.textContent='No se puede reproducir este vídeo aquí.'}}
  else f=el('div',{className:'frame',textContent:v?(v.path?'Cargando vídeo…':'Cumplido. El vídeo ya se ha borrado.'):now?'Aún no ha mandado su vídeo':'Ese día no mandó vídeo'});
  const c=el('div',{className:'cap'},el('span',{className:'n',style:'color:var(--ink)',textContent:p.name}));
  if(v&&now&&p.id===uid){const b=el('button',{type:'button',className:'text',textContent:armed===p.id?'¿Seguro? Borrar':'Borrar'});b.onclick=()=>armed===p.id?erase(v):(armed=p.id,render());c.append(b)}else if(v)c.append(el('span',{textContent:time(v.sent_at)}));
  const a=el('article',{},f,c);a.dataset.k=k;return a});
 fails();
 const keep=new Set(next);[...g.children].forEach(c=>keep.has(c)||c.remove());
 next.forEach((c,i)=>{if(g.children[i]!==c)g.insertBefore(c,g.children[i]||null)});
}
// Fallos: días ya cerrados, desde que cada uno entró, sin vídeo.
const opened=new Set();let failSig='';
function fails(){
 const R=members.map(p=>{const miss=[];let total=0;for(let d=add(today,-1);d>=p.joined;d=add(d,-1)){total++;if(!vid(p.id,d))miss.push(d)}return{p,miss,total}}).sort((a,b)=>b.miss.length-a.miss.length||a.p.name.localeCompare(b.p.name,'es'));
 const k=JSON.stringify(R);if(k===failSig)return;failSig=k;
 $('faillist').replaceChildren(...R.map(({p,miss,total})=>{const n=miss.length,b=el('div',{},el('div',{className:'n',textContent:p.name}),el('p',{textContent:!total?'Acaba de empezar.':'Ha cumplido '+(total-n)+' de '+total+(total===1?' día.':' días.')}));
  if(n){const x=el('details',{open:opened.has(p.id)},el('summary',{textContent:'Ver qué días falló'}),el('div',{className:'dates'},...miss.map(d=>el('span',{textContent:nice(d,{weekday:'short',day:'numeric',month:'short',...(d.slice(0,4)!==today.slice(0,4)&&{year:'numeric'})})}))));
   x.ontoggle=()=>x.open?opened.add(p.id):opened.delete(p.id);b.append(x)}
  const c=el('span',{className:'x'+(n?'':' zero'),textContent:n});c.setAttribute('aria-label',n+(n===1?' fallo':' fallos'));return el('li',{},c,b)}));
}
// Enlaces privados que caducan a las 24 horas.
async function sign(){
 const need=videos.filter(v=>v.day===sel&&v.path&&!urls[v.path]).map(v=>v.path);if(!need.length)return;
 const {data}=await sb.storage.from('videos').createSignedUrls(need,86400);
 data?.forEach(x=>{if(x.signedUrl)urls[x.path]=x.signedUrl});render();
}
async function load(){
 try{
  uid=ok(await sb.auth.getSession()).session?ok(await sb.rpc('my_member')):null;
  if(uid){
   const m=ok(await sb.from('members').select('id,name,joined')),V=[];
   for(let i=0;;i+=1000){const p=ok(await sb.from('videos').select('member,day,path,sent_at').order('day',{ascending:false}).order('member').range(i,i+999));V.push(...p);if(p.length<1000)break}
   members=m.sort((a,b)=>a.name.localeCompare(b.name,'es'));videos=V;
  }
  if($('msg').textContent.startsWith('Sin conexión'))say('');
  ready=true;render();if(uid){initPush();await sign();clean()}
 }catch{say('Sin conexión con el reto. Lo intento otra vez en un momento.')}
}
// Libera espacio: la primera visita del día borra los archivos de más de 30 días.
async function clean(){
 if(cleaned)return;cleaned=true;
 const old=videos.filter(v=>v.path&&v.day<add(today,-KEEP-2)).map(v=>v.path).slice(0,100);if(!old.length)return;
 const {error}=await sb.storage.from('videos').remove(old);if(!error)await sb.rpc('clean_old');
}
async function erase(v){armed='';try{ok(await sb.rpc('delete_video',{p_day:v.day}));await sb.storage.from('videos').remove([v.path]);say('Vídeo borrado.')}catch{say('No se ha podido borrar. Prueba otra vez.')}load()}

const once=(t,ev,ms)=>new Promise((ok,no)=>{const x=setTimeout(()=>no(Error('timeout')),ms);t.addEventListener(ev,()=>{clearTimeout(x);ok()},{once:true});t.addEventListener('error',()=>{clearTimeout(x);no(Error('media'))},{once:true})});
// Reduce el vídeo en el propio móvil: lo reproduce en un lienzo pequeño y lo vuelve a grabar, sin sonido.
async function shrink(file,prog){
 const type=['video/mp4;codecs=avc1.42E01F','video/mp4;codecs=avc1.4D401F','video/webm;codecs=vp8','video/mp4','video/webm'].find(t=>window.MediaRecorder&&MediaRecorder.isTypeSupported(t));
 const cv=$('cv');if(!type||!cv.captureStream)throw Error('unsupported');
 const v=el('video',{muted:true,playsInline:true,preload:'auto'}),url=URL.createObjectURL(file);
 v.style.cssText='position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:.01';document.body.append(v);
 let raf,rec,vis;
 try{
  const got=once(v,'loadeddata',20000);v.src=url;v.load();await got;
  if(isFinite(v.duration)&&v.duration>180)throw Error('long');
  const r=Math.min(1,854/Math.max(v.videoWidth,v.videoHeight));
  cv.width=Math.round(v.videoWidth*r/2)*2;cv.height=Math.round(v.videoHeight*r/2)*2;
  const c=cv.getContext('2d'),parts=[];c.drawImage(v,0,0,cv.width,cv.height);
  rec=new MediaRecorder(cv.captureStream(24),{mimeType:type,videoBitsPerSecond:800000});
  rec.ondataavailable=e=>e.data.size&&parts.push(e.data);
  const stopped=new Promise((ok,no)=>{rec.onstop=ok;rec.onerror=()=>no(Error('rec'))});
  const draw=()=>{c.drawImage(v,0,0,cv.width,cv.height);if(isFinite(v.duration))prog(v.currentTime/v.duration);if(v.currentTime>180)v.pause(),rec.state!=='inactive'&&rec.stop();raf=requestAnimationFrame(draw)};
  vis=()=>{if(rec.state==='inactive')return;if(document.hidden){v.pause();rec.state==='recording'&&rec.pause()}else{rec.state==='paused'&&rec.resume();v.play().catch(()=>{})}};
  document.addEventListener('visibilitychange',vis);
  v.onended=()=>rec.state!=='inactive'&&rec.stop();
  rec.start(1000);await v.play();draw();await stopped;
  const b=new Blob(parts,{type:type.split(';')[0]});if(!b.size)throw Error('empty');return b;
 }finally{cancelAnimationFrame(raf);document.removeEventListener('visibilitychange',vis);v.remove();URL.revokeObjectURL(url)}
}
async function send(file){
 if(!file||busy||!me())return;const day=today;if(vid(uid,day))return;
 busy=true;say('');render();$('work').hidden=false;
 const direct=/^video\/(mp4|webm)$/.test(file.type),box=sb.storage.from('videos');let up;
 try{
  let blob=file;
  if(!direct||file.size>4*1024*1024){
   $('step').textContent='Preparando el vídeo. Tarda lo mismo que dura; no cierres la app.';$('bar').value=0;
   try{blob=await shrink(file,p=>$('bar').value=p)}catch(e){if(e.message==='long'||!direct||file.size>MAX)throw Error(e.message==='long'?'long':'prep');blob=file}
  }
  $('step').textContent='Subiendo…';$('bar').removeAttribute('value');
  const path=uid+'/'+day+'-'+crypto.randomUUID()+(blob.type==='video/mp4'?'.mp4':'.webm');
  ok(await box.upload(path,blob,{contentType:blob.type,cacheControl:'31536000'}));up=path;
  const r=ok(await sb.rpc('send_video',{p_path:path,p_day:day}));if(r!=='ok')throw Error(r);
  say('Vídeo enviado. ¡Bien hecho!');
 }catch(e){
  if(up)box.remove([up]).catch(()=>{});
  say({long:'El vídeo dura más de 3 minutos. Recórtalo y prueba otra vez.',prep:'Este móvil no puede preparar ese vídeo. Prueba con otro en MP4 de menos de 32 MB.',late:'Han dado las 3:00 y ese día ya se ha cerrado. Mándalo de nuevo para el día nuevo.',done:'Ya habías mandado el vídeo de hoy.'}[e.message]||'No se ha podido subir. Revisa la conexión y prueba otra vez.');
 }
 busy=false;$('work').hidden=true;await load();render();
}
for(const i of['rec','pick'])$(i).onchange=e=>{const f=e.target.files[0];e.target.value='';send(f)};
// Avisos: cuando alguien sube su vídeo, y a 5 h, 3 h, 1 h y 10 min del cierre a quien le falta el suyo.
let sub=null,pushOwner=null;
const canPush='serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window;
function bell(t){
 $('push').hidden=!uid;
 const ios=/iPhone|iPad/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 $('bell').hidden=!canPush;$('bell').textContent=sub?'Quitar avisos':'Activar avisos';
 $('bellnote').textContent=t||(!canPush?(ios?'Para recibir avisos en iPhone, añade la app a la pantalla de inicio y ábrela desde su icono.':'Este navegador no admite avisos. Prueba con Chrome.'):sub?'Te avisaremos cuando alguien suba su vídeo y, si te falta el tuyo, cuando queden 5 h, 3 h, 1 h y 10 min.':'Te avisamos cuando alguien suba su vídeo y cuando te quede poco tiempo.');
}
const saveSub=async()=>{const j=sub.toJSON();ok(await sb.rpc('save_push',{p_endpoint:j.endpoint,p_p256dh:j.keys.p256dh,p_auth:j.keys.auth}));pushOwner=uid};
async function initPush(){
 if(pushOwner===uid)return;
 if(canPush)try{const r=await navigator.serviceWorker.register('sw.js');sub=await r.pushManager.getSubscription();if(sub)await saveSub();pushOwner=uid}catch{}
 bell();
}
$('bell').onclick=async()=>{$('bell').disabled=true;let t='';
 try{
  if(sub){const e=sub.endpoint;await sub.unsubscribe();sub=null;ok(await sb.rpc('drop_push',{p_endpoint:e}));t='Avisos quitados.'}
  else if(await Notification.requestPermission()!=='granted')t='Los avisos están bloqueados. Permítelos en los ajustes del móvil o del navegador para esta web.';
  else{
   const r=await navigator.serviceWorker.ready,k=ok(await sb.rpc('push_key')).replace(/-/g,'+').replace(/_/g,'/');
   sub=await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(k+'='.repeat((4-k.length%4)%4)),c=>c.charCodeAt(0))});
   try{await saveSub()}catch(e){await sub.unsubscribe();sub=null;throw e}
   r.showNotification('Avisos activados',{body:'Así te llegarán los avisos del reto.',icon:'icon-192.png',tag:'reto'}).catch(()=>{});
  }
 }catch{t='No se han podido cambiar los avisos. Prueba otra vez.'}
 $('bell').disabled=false;bell(t)};
$('rename').onclick=()=>{editing=true;$('name').value=me().name;render();$('name').focus()};
$('cancel').onclick=()=>{editing=false;claim='';$('name').value='';say('');render()};
$('name').oninput=()=>{if(claim){claim='';say('');render()}};
$('join').onsubmit=async e=>{e.preventDefault();const name=$('name').value.trim();if(!name)return;$('enter').disabled=true;
 try{let r;
  if(editing)r=ok(await sb.rpc('rename_me',{p_name:name}));
  else{const d=ok(await sb.functions.invoke('entrar',{body:{code:$('code').value,name,claim:claim===name}}));r=d.status;
   if(r==='ok')ok(await sb.auth.signInWithPassword({email:d.email,password:d.password}))}
  if(r==='ok'){editing=false;claim='';$('name').value=$('code').value='';say('');await load()}
  else if(r==='taken'&&!editing){claim=name;say('Ya hay alguien en el reto con el nombre '+name+'. ¿Eres tú, desde otro móvil? Si no, escribe otro nombre.');render()}
  else say({taken:'Ese nombre ya está cogido.',code:'El código no es correcto.',many:'Demasiados intentos fallidos. Espera una hora.',name:'Escribe un nombre de hasta 24 letras.'}[r]||'No se ha podido entrar. Prueba otra vez.');
 }catch{say('No se ha podido entrar. Revisa la conexión y prueba otra vez.')}
 $('enter').disabled=false};
$('copy').onclick=async()=>{const t='Reto 15 flexiones: hoy faltan '+inDay(today).filter(p=>!vid(p.id,today)).map(p=>p.name).join(', ')+'. El día cierra a las 3:00.';
 try{await navigator.clipboard.writeText(t);$('copy').textContent='Copiado'}catch{say(t)}setTimeout(()=>$('copy').textContent='Copiar aviso para WhatsApp',2000)};

const C=window.RETO||{};
if(!C.url||!C.key)$('lead').textContent='Falta conectar la app con Supabase en config.js.',tick();
else{sb=supabase.createClient(C.url,C.key);tick();setInterval(tick,1000);load();
 setInterval(()=>document.hidden||busy||load(),30000);document.addEventListener('visibilitychange',()=>document.hidden||busy||load())}
