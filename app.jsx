import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MotionConfig} from 'motion/react';
import {SketchPaper,SketchText,SketchButton,SketchAppShell,SketchSidebar,SketchSplitLayout,SketchDivider,SketchIcon,SketchOutline,SketchBadge,SketchTextarea,SketchDrawer,SketchDrawerDescription,SketchToggle,SketchSlider,SketchAccordion,SketchSearchInput} from 'blackchalk';
import 'blackchalk/styles.css';
import './style.css';
import chalkDrawing from './instinct-chalk.png';
import skillPacks from './skills-catalog.json';

const build='33';
const rooms=[{key:'board',title:'The board',purpose:'What you hand off.',icon:'hash',messages:[]},{key:'design',title:'Design notes',purpose:'How it should look.',icon:'message-square',messages:[]},{key:'build',title:'Build notes',purpose:'What got shipped.',icon:'terminal',messages:[]}];
const onPrivateHost=location.pathname==='/app';
const privateWorkspace='https://chalk-workspace.abdullah684u.workers.dev/';
const fileLimit=262144;
const timeLabel=(value)=>new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit'}).format(new Date(value));
const dayLabel=(value)=>{if(!value)return null;const d=new Date(value),now=new Date();const same=d.toDateString()===now.toDateString();const yesterday=new Date(now);yesterday.setDate(now.getDate()-1);if(same)return timeLabel(value);if(d.toDateString()===yesterday.toDateString())return 'Yesterday';return new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short'}).format(d)};
function useInstall(){
  const [prompt,setPrompt]=useState(null);
  const [installed,setInstalled]=useState(()=>window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true);
  useEffect(()=>{
    const onPrompt=event=>{event.preventDefault();setPrompt(event);};
    const onInstalled=()=>{setPrompt(null);setInstalled(true);};
    window.addEventListener('beforeinstallprompt',onPrompt);window.addEventListener('appinstalled',onInstalled);
    const mode=window.matchMedia('(display-mode: standalone)');
    const onMode=()=>setInstalled(mode.matches);
    mode.addEventListener?.('change',onMode);
    if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))void navigator.serviceWorker.register('./sw.js').catch(()=>{});
    return ()=>{window.removeEventListener('beforeinstallprompt',onPrompt);window.removeEventListener('appinstalled',onInstalled);mode.removeEventListener?.('change',onMode);};
  },[]);
  return {installed,canInstall:!!prompt&&!installed,ask:async()=>{if(!prompt)return;const offer=prompt;setPrompt(null);try{await offer.prompt();}catch{/* a browser offer may expire */}}};
}
const Icon=({name,size=16})=><SketchIcon name={name} size={size}/>;
function Label({children,className='',...props}){return <SketchText variant="caption" {...props} className={'meta '+className}>{children}</SketchText>}

function useRoomsMeta(refreshKey){
  const [meta,setMeta]=useState(null);
  useEffect(()=>{if(!onPrivateHost)return;let alive=true;let timer=null;
    const read=(attempt=0)=>{getJSON('/api/rooms').then(data=>{if(!alive)return;const next={};for(const r of data.rooms||[])next[r.key]={count:r.count||0,lastMessageAt:r.lastMessageAt||null};setMeta(next)}).catch(()=>{if(alive&&attempt<3)timer=setTimeout(()=>read(attempt+1),1200)})};
    void read();
    return ()=>{alive=false;if(timer)clearTimeout(timer)}},[refreshKey]);
  return meta;
}
function ProjectIndex({active,onSelect,meta}){const known=!!meta;const total=known?rooms.reduce((sum,r)=>sum+((meta[r.key]?.count)||0),0):null;
  return <aside className="rail" aria-label="Project index">
  <Label className="rail-label">Project index</Label>
  <nav className="project-index room-index" aria-label="Projects and chats">
    <span className="room-group"><Icon name="folder-open"/><span>Chalk</span></span>
    <ul className="room-list">{rooms.map(r=>{const info=meta?.[r.key];const when=info?.lastMessageAt?dayLabel(info.lastMessageAt):null;const count=info?.count||0;
      return <li key={r.key}><button type="button" className={'room-row'+(active===r.key?' is-active':'')} aria-current={active===r.key?'page':undefined} onClick={()=>onSelect(r.key)}>
        <span className="room-name"><Icon name={r.icon}/>{r.title}</span>
        {known&&<span className="meta room-meta">{count?`${count} ${count===1?'message':'messages'}${when?' · '+when:''}`:'Empty'}</span>}
      </button></li>})}</ul>
  </nav>
  <div className="rail-foot"><SketchDivider className="chalk-ink"/><Label>{String(rooms.length).padStart(2,'0')} chats{known?` · ${total} ${total===1?'message':'messages'}`:''}</Label></div>
</aside>}

const visibleInk = 'svg:first-child path[stroke]:not([stroke="none"])';
function drawInk(host,delay=0){
  if(!host || window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion==='reduced')return false;
  const paths=[...host.querySelectorAll(visibleInk)];
  paths.forEach((path,index)=>{
    const length=path.getTotalLength();
    if(!Number.isFinite(length)||length<1)return;
    path.getAnimations().filter(animation=>animation.id==='chalk-draw').forEach(animation=>animation.cancel());
    const stroke=path.animate([
      {strokeDasharray:`${length} ${length}`,strokeDashoffset:length,opacity:.55,transform:'translate(0,.36px)'},
      {strokeDasharray:`${length} ${length}`,strokeDashoffset:length*.53,opacity:.84,transform:'translate(0,-.28px)',offset:.44},
      {strokeDasharray:`${length} ${length}`,strokeDashoffset:length*.15,opacity:1,transform:'translate(0,.24px)',offset:.78},
      {strokeDasharray:`${length} ${length}`,strokeDashoffset:0,opacity:1,transform:'translate(0,0)'},
    ],{duration:560,delay:delay+index*40,easing:'cubic-bezier(.36,.07,.23,1)',fill:'backwards'});
    stroke.id='chalk-draw';
  });
  return paths.length>0;
}
function useChalkDraw(active,reduced){useEffect(()=>{
  if(reduced||window.matchMedia('(prefers-reduced-motion: reduce)').matches){document.getAnimations().filter(animation=>animation.id==='chalk-draw').forEach(animation=>animation.cancel());return;}
  const pending=new Set(document.querySelectorAll('.chalk-ink'));
  const paint=()=>{for(const host of pending){if(drawInk(host,Number(host.dataset.inkDelay)||0))pending.delete(host);} if(!pending.size)observer.disconnect();};
  const observer=new MutationObserver(paint);
  for(const host of pending)observer.observe(host,{childList:true,subtree:true});
  const frame=requestAnimationFrame(paint);
  return ()=>{observer.disconnect();cancelAnimationFrame(frame);};
},[active,reduced]);}

function Character({position}){return <figure className={'character character-'+position}>
  <img src={chalkDrawing} alt="Instinct as the original chalk figure" width="197" height="468" draggable="false"/>
  {position==='board'&&<figcaption><SketchDivider className="chalk-ink stage-floor" data-ink-delay="150"/><SketchText variant="note">Instinct</SketchText></figcaption>}
</figure>}

function Thread({messages,room,onOlder,hasOlder,onDelete}){
  const scroller=useRef(null);const seenCount=useRef(0);const seenRoom=useRef(room.key);
  useEffect(()=>{
    const el=scroller.current;if(!el)return;
    if(seenRoom.current!==room.key){seenRoom.current=room.key;seenCount.current=messages.length;el.scrollTop=el.scrollHeight;return;}
    const grew=messages.length>seenCount.current;seenCount.current=messages.length;
    if(!grew||!messages.length)return;
    const last=messages[messages.length-1];
    const near=el.scrollHeight-el.scrollTop-el.clientHeight<180;
    if(near||last.role==='owner')el.scrollTo({top:el.scrollHeight,behavior:'smooth'});
  },[messages,room.key]);
  return <div ref={scroller} className={'thread-scroll '+(messages.length?'has-messages':'')}>
  {messages.length ? <div className="thread-log" key={room.key}>
    {hasOlder&&<SketchButton variant="tertiary" size="sm" onClick={onOlder}>Older</SketchButton>}
    {messages.map((message,i)=><article key={message.id} className={'entry '+(message.role==='owner'?'outbound':'inbound')} style={{'--entry-delay':`${Math.min(i,3)*70}ms`}}>
      <span className="entry-tab"><Icon name={message.role==='owner'?'arrow-right':'arrow-left'}/></span>
      <div><div className="entry-byline"><Label>{message.role==='owner'?'You':'Instinct'}</Label><time dateTime={message.createdAt}>{timeLabel(message.createdAt)}</time>{onDelete?<button type="button" className="entry-delete" onClick={()=>onDelete(message)} aria-label="Delete this message"><Icon name="close" size={12}/></button>:null}</div><SketchOutline className="entry-text chalk-ink" data-ink-delay={Math.min(i,3)*70} shape="rounded" tone="muted">
        {message.text&&<SketchText variant="body" as="p">{message.text}</SketchText>}
        {message.file&&<a className="message-file" href={message.file.url} download><Icon name="paperclip"/>{message.file.name}<span>{Math.ceil(message.file.size/1024)} KiB</span></a>}
      </SketchOutline></div>
    </article>)}
  </div> : <div className="blank" key={room.key}><SketchText as="h2" variant="display">No messages.</SketchText>{room.purpose&&<SketchText variant="body" as="p">{room.purpose}</SketchText>}<div className="understroke"><SketchDivider className="chalk-ink"/></div><Character position="board"/></div>}
</div>}
async function getJSON(endpoint,options={}){
  const response=await fetch(endpoint,{cache:'no-store',...options});
  if(response.status===401){location.assign('/login');throw new Error('Sign in');}
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||'Request failed');
  return data;
}
function useSubagents(room){
  const [list,setList]=useState([]);
  useEffect(()=>{
    if(!onPrivateHost)return;
    const controller=new AbortController();
    const endpoint=room?`/api/subagents?room=${encodeURIComponent(room)}`:'/api/subagents';
    const read=async()=>{try{const data=await getJSON(endpoint,{signal:controller.signal});if(!controller.signal.aborted)setList(Array.isArray(data.subagents)?data.subagents:[]);}catch{}};
    const refresh=()=>{if(document.visibilityState==='visible')void read();};
    void read();const timer=setInterval(refresh,15000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[room]);
  return list;
}
function Subagents({list,compact=false}){
  const now=Date.now();
  return <section className={'subagents'+(compact?' is-compact':'')} aria-label="Subagents">
    <a className="subagents-open" href="#/agents"><Label>Subagents</Label><Icon name="arrow-right" size={12}/></a>{compact?null:<SketchDivider className="chalk-ink"/>}
    {list.length?<ul className="subagent-list">{list.map(agent=>{
      const fresh=now-Date.parse(agent.updatedAt)<10*60000;
      const working=agent.state==='working'&&fresh;
      return <li key={agent.id} className={'subagent '+(working?'is-working':'is-idle')}>
        <span className="subagent-top"><span className="subagent-name">{agent.name}</span>{compact?null:<span className="subagent-project">{agent.project}</span>}</span>
        {!compact&&agent.task?<span className="subagent-task">{agent.task}</span>:null}
        <span className="subagent-state"><span className="subagent-dot" aria-hidden="true"/>{working?'Working':`Last seen ${timeLabel(agent.updatedAt)}`}</span>
      </li>;
    })}</ul>:<p className="subagent-empty">No subagents.</p>}
  </section>;
}
function useThread(key){
  const [view,setView]=useState({key,messages:[],checked:null,error:false,older:false});
  const [emulator,setEmulator]=useState(null);
  const current=useRef(null);const poke=useRef(null);
  const q=`/api/rooms/${key}`;
  const apply=(data,replace=false,prepend=false)=>setView(old=>{
    const baseline=replace||old.key!==key?[]:old.messages;const mapped=new Map([...baseline,...data.messages].map(m=>[m.id,m]));
    return {key,messages:[...mapped.values()].sort((a,b)=>a.id-b.id),checked:data.checkedAt,error:false,older:replace||prepend?data.more:old.older};
  });
  const [generation,setGeneration]=useState(0);
  useEffect(()=>{
    if(!onPrivateHost)return;
    const controller=new AbortController();current.current=controller;
    let ready=false,cursor=0,busy=false;
    const options={signal:controller.signal};
    const read=async()=>{
      if(busy||controller.signal.aborted)return;
      busy=true;
      try{
        let data=await getJSON(`${q}/messages${ready?`?after=${cursor}`:''}`,options);
        if(controller.signal.aborted)return;
        apply(data,!ready);ready=true;
        while(data.messages.length){cursor=Math.max(cursor,data.messages.at(-1).id);if(!data.more||!data.messages.some(m=>m.id===cursor)||data.messages.length<80)break;
          data=await getJSON(`${q}/messages?after=${cursor}`,options);if(controller.signal.aborted)return;apply(data);}
      }catch{if(!controller.signal.aborted)setView(old=>({...old,error:true}));}
      finally{busy=false;}
    };
    const checkEmulator=async()=>{try{const data=await getJSON(`${q}/emulator`,options);if(!controller.signal.aborted)setEmulator(data.emulator?{...data.emulator,key}:null);}catch{if(!controller.signal.aborted)setEmulator(null);}};
    let ticks=0;const refresh=()=>{if(document.visibilityState!=='visible')return;void read();if(++ticks%4===0)void checkEmulator();};
    poke.current=()=>{void read();};
    void read();void checkEmulator();const timer=setInterval(refresh,15000);const expiryTimer=setInterval(()=>setEmulator(old=>old&&Date.parse(old.expiresAt)<=Date.now()?null:old),1000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{controller.abort();clearInterval(timer);clearInterval(expiryTimer);document.removeEventListener('visibilitychange',refresh);};
  },[key,generation]);
  const older=()=>{if(view.key!==key||!view.messages.length)return;const controller=current.current;getJSON(`${q}/messages?before=${view.messages[0].id}`,{signal:controller?.signal}).then(data=>{if(!controller?.signal.aborted)apply(data,false,true);}).catch(()=>{});};
  const sent=(message)=>{apply({messages:[message],checkedAt:new Date().toISOString()});[1500,3000,5000,8000,12000,18000,26000,36000].forEach(ms=>setTimeout(()=>{if(poke.current)poke.current();},ms));};
  const remove=(message)=>{getJSON(`${q}/messages/${message.id}`,{method:'DELETE'}).then(()=>setView(old=>({...old,messages:old.messages.filter(item=>item.id!==message.id)}))).catch(()=>{if(poke.current)poke.current();});};
  return {messages:view.key===key?view.messages:[],checked:view.key===key?view.checked:null,error:view.key===key&&view.error,older:view.key===key&&view.older,onOlder:older,sent,remove,emulator:emulator?.key===key&&Date.parse(emulator.expiresAt)>Date.now()?emulator:null,refresh:()=>setGeneration(n=>n+1)};
}
function Composer({room,draft,onDraft,onSent}){
  const [status,setStatus]=useState('');const [file,setFile]=useState(null);const [busy,setBusy]=useState(false);const filePicker=useRef(null);const operation=useRef(null);
  const pick=event=>{const selected=event.target.files[0];event.target.value='';if(!selected)return;if(!selected.size||selected.size>fileLimit){setStatus('256 KiB max');return;}setFile(selected);setStatus('');operation.current=null;};
  async function send(event){event.preventDefault();if(busy||(!draft.trim()&&!file))return;setBusy(true);setStatus('Sending');
    try{
      if(!operation.current){const payload={clientId:crypto.randomUUID(),text:draft};if(file){const bin=new Uint8Array(await file.arrayBuffer());let bytes='';for(const byte of bin)bytes+=String.fromCharCode(byte);payload.attachment={name:file.name,base64:btoa(bytes)};}operation.current=payload;}
      const data=await getJSON(`/api/rooms/${room.key}/messages`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(operation.current)});
      onSent(data.message);onDraft('');setFile(null);operation.current=null;setStatus('Sent');
    }catch(error){setStatus(error.message==='256 KiB max'?'256 KiB max':'Not sent');}
    finally{setBusy(false);}
  }
  if(!onPrivateHost)return <footer className="composer composer-public"><a href={privateWorkspace}>Open workspace <Icon name="arrow-right"/></a></footer>;
  return <form className="composer real-composer" onSubmit={send}>
    {file&&<div className="attachment-draft"><Label>{file.name} / {Math.ceil(file.size/1024)} KiB</Label><SketchButton size="sm" variant="tertiary" aria-label="Remove file" disabled={busy} onClick={()=>{setFile(null);operation.current=null;}}><Icon name="close"/></SketchButton></div>}
    <SketchTextarea className="chalk-ink" data-ink-delay="90" onFocus={event=>drawInk(event.currentTarget.parentElement)} rows={2} maxLength={4000} value={draft} onValueChange={value=>{onDraft(value);operation.current=null;setStatus('');}} placeholder="Message…" aria-label="Message" disabled={busy}/>
    <div className="send-actions"><input type="file" ref={filePicker} onChange={pick} hidden/><SketchButton size="sm" variant="secondary" disabled={busy} aria-label="Attach a file (256 KiB max)" onClick={()=>filePicker.current?.click()}><Icon name="upload" size={18}/></SketchButton><SketchButton size="sm" type="submit" disabled={busy||(!draft.trim()&&!file)} aria-label="Send message"><Icon name="send"/></SketchButton></div>
    <Label role="status" className="composer-status">{status || '256 KiB max'}</Label>
  </form>
}

function useMotionChoice(){
  const [reduced,setReduced]=useState(()=>{try{return window.localStorage.getItem('chalk.reduce-motion')==='yes'}catch{return false}});
  useEffect(()=>{
    document.documentElement.dataset.motion=reduced?'reduced':'system';
    try{window.localStorage.setItem('chalk.reduce-motion',reduced?'yes':'system')}catch{/* Settings still work in memory. */}
  },[reduced]);
  return [reduced,setReduced];
}
function Skills({headingId='skills-title'}){
  const [query,setQuery]=useState('');const q=query.trim().toLowerCase();
  const count=skillPacks.reduce((n,p)=>n+p.skills.length,0);
  const visible=skillPacks.map(p=>({...p,filtered:!q||p.name.toLowerCase().includes(q)?p.skills:p.skills.filter(skill=>skill.toLowerCase().includes(q))})).filter(p=>!q||p.name.toLowerCase().includes(q)||p.filtered.length);
  return <section className="skills-panel" aria-labelledby="skills-title">
    <div className="skills-header"><SketchText id={headingId} as="h2" variant="heading">Skills</SketchText><Label>{skillPacks.length} packs / {count} skills</Label></div>
    <SketchSearchInput size="sm" aria-label="Search skills" placeholder="Search skills" value={query} onValueChange={setQuery}/>
    {visible.length?<SketchAccordion className="skills-list" size="sm" items={visible.map(p=>({value:p.name,title:<span className="pack-title"><span>{p.name}</span><b>{p.filtered.length}</b></span>,content:p.filtered.length?<ul className="skills-items">{p.filtered.map((skill,i)=><li key={`${skill}-${i}`}>{skill}</li>)}</ul>:<span className="skills-items">0 skills</span>}))}/>:<Label>No matches</Label>}
  </section>
}
function usePolarity(){
  const [light,setLight]=useState(()=>{try{return localStorage.getItem('chalk.polarity')==='light'}catch{return false}});
  useEffect(()=>{document.documentElement.dataset.theme=light?'light':'dark';try{localStorage.setItem('chalk.polarity',light?'light':'dark')}catch{/* Theme works without storage. */}},[light]);
  return [light,setLight];
}
function useRoute(){
  const parse=()=>{const m=location.hash.match(/^#\/(settings|agents|room)(?:\/(board|design|build))?$/);if(m)return {view:m[1],room:m[2]||'board'};const saved=localStorage.getItem('chalk.room');return {view:'room',room:rooms.some(r=>r.key===saved)?saved:'board'};};
  const [route,setRoute]=useState(parse);
  useEffect(()=>{const onHash=()=>setRoute(parse());window.addEventListener('hashchange',onHash);return()=>window.removeEventListener('hashchange',onHash);},[]);
  return route;
}
function b64url(buffer){let text='';for(const byte of new Uint8Array(buffer))text+=String.fromCharCode(byte);return btoa(text).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function fromB64url(value){return Uint8Array.from(atob(String(value).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))}
const passkeyHosts=['chalk.cc.cd','www.chalk.cc.cd'];
function Passkeys(){
  const [list,setList]=useState(null);
  const [note,setNote]=useState('');
  const [busy,setBusy]=useState(false);
  const supported=typeof window!=='undefined'&&!!window.PublicKeyCredential&&!!navigator.credentials&&typeof navigator.credentials.create==='function'&&typeof navigator.credentials.get==='function';
  const hostOk=passkeyHosts.includes(location.hostname);
  useEffect(()=>{if(!onPrivateHost)return;let alive=true;getJSON('/api/passkeys').then(data=>{if(alive)setList(Array.isArray(data.passkeys)?data.passkeys:[])}).catch(()=>{if(alive)setList([])});return()=>{alive=false}},[]);
  const reload=async()=>{const data=await getJSON('/api/passkeys');setList(Array.isArray(data.passkeys)?data.passkeys:[])};
  async function add(){
    if(busy)return;setBusy(true);setNote('');
    try{
      const options=await getJSON('/api/passkey/register/options',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
      const publicKey={...options.publicKey,challenge:fromB64url(options.publicKey.challenge),user:{...options.publicKey.user,id:fromB64url(options.publicKey.user.id)},excludeCredentials:(options.publicKey.excludeCredentials||[]).map(entry=>({...entry,id:fromB64url(entry.id)}))};
      const credential=await navigator.credentials.create({publicKey});
      const response=credential.response;
      await getJSON('/api/passkey/register/verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:credential.id,rawId:b64url(credential.rawId),type:credential.type,response:{clientDataJSON:b64url(response.clientDataJSON),attestationObject:b64url(response.attestationObject),transports:typeof response.getTransports==='function'?response.getTransports():[]}})});
      await reload();
      setNote('Added.');
    }catch(error){
      const name=error&&error.name;
      setNote(name==='NotAllowedError'?'The prompt was cancelled or timed out.':name==='SecurityError'?'Passkeys need chalk.cc.cd.':(error&&error.message)||'That did not work.');
    }finally{setBusy(false)}
  }
  async function remove(id){
    if(busy)return;setBusy(true);setNote('');
    try{await getJSON('/api/passkeys/'+id,{method:'DELETE'});await reload();setNote('Removed.');}
    catch(error){setNote((error&&error.message)||'That did not work.');}
    finally{setBusy(false)}
  }
  return <div className="passkeys">
    {list&&list.length?<ul className="passkey-list">{list.map(item=><li key={item.id} className="passkey-row">
      <span className="passkey-name">{item.label}</span>
      <span className="meta">{item.lastUsedAt?'Used '+dayLabel(item.lastUsedAt):'Added '+dayLabel(item.createdAt)}</span>
      <SketchButton variant="tertiary" size="sm" onClick={()=>remove(item.id)} disabled={busy}>Remove</SketchButton>
    </li>)}</ul>:<p className="passkey-empty">{list?'No passkeys.':'Reading passkeys'}</p>}
    {supported&&hostOk?<SketchButton variant="secondary" size="sm" onClick={add} disabled={busy}>Add a passkey</SketchButton>
      :<p className="passkey-empty">{hostOk?'This browser cannot use passkeys.':'Passkeys work on chalk.cc.cd.'}</p>}
    {note?<p className="meta passkey-note" role="status">{note}</p>:null}
  </div>;
}

const quietLabel=(minutes)=>{const m=Math.max(0,Math.round(minutes));if(m<60)return `Quiet ${m}m`;const h=Math.floor(m/60);if(h<24)return `Quiet ${h}h`;return `Quiet ${Math.floor(h/24)}d`};
const whenLabel=(value)=>{if(!value)return '';const d=new Date(value),now=new Date();if(d.toDateString()===now.toDateString())return timeLabel(value);const yesterday=new Date(now);yesterday.setDate(now.getDate()-1);if(d.toDateString()===yesterday.toDateString())return 'Yesterday '+timeLabel(value);return new Intl.DateTimeFormat(undefined,{day:'numeric',month:'short'}).format(d)+' '+timeLabel(value)};
function useAgents(){
  const [state,setState]=useState({loading:true,projects:[],totals:{agents:0,running:0},checkedAt:null,error:''});
  useEffect(()=>{
    if(!onPrivateHost)return;
    let alive=true;const controller=new AbortController();
    const read=async()=>{try{const data=await getJSON('/api/agents',{signal:controller.signal});if(!alive)return;setState({loading:false,projects:Array.isArray(data.projects)?data.projects:[],totals:data.totals||{agents:0,running:0},checkedAt:data.checkedAt,error:''});}catch(error){if(alive)setState(prev=>({...prev,loading:false,error:(error&&error.message)||'Offline'}));}};
    void read();
    const timer=setInterval(()=>{if(document.visibilityState==='visible')void read();},20000);
    const onVisible=()=>{if(document.visibilityState==='visible')void read();};
    document.addEventListener('visibilitychange',onVisible);
    return ()=>{alive=false;controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
  },[]);
  return state;
}
function AgentCard({agent}){
  const stateText=agent.running?'Working':agent.state==='idle'?`Idle ${whenLabel(agent.updatedAt)}`:quietLabel(agent.quietMinutes);
  return <article className={'agent-card'+(agent.running?' is-running':' is-quiet')}>
    <div className="agent-head"><span className="agent-name">{agent.name}</span><span className="agent-state"><span className="agent-dot" aria-hidden="true"/>{stateText}</span></div>
    {agent.task?<p className="agent-task">{agent.task}</p>:null}
    {agent.updates.length?<ol className="agent-updates">{agent.updates.map((item,index)=><li key={index}><span className="agent-time">{whenLabel(item.at)}</span><span className="agent-note">{item.text}</span></li>)}</ol>:null}
    {agent.outputs.length?<ul className="agent-outputs">{agent.outputs.map((item,index)=><li key={index}><a href={item.url} target="_blank" rel="noopener noreferrer"><span className="agent-out-kind">{item.kind}</span><span className="agent-out-label">{item.label}</span><Icon name="arrow-right" size={13}/></a></li>)}</ul>:null}
  </article>;
}
function AgentsPage({onBack}){
  const data=useAgents();
  const totals=data.totals;
  return <div className="agents-page">
    <header className="agents-head">
      <SketchButton variant="secondary" size="sm" className="back-control" onClick={onBack} aria-label="Back to the conversation"><Icon name="arrow-left"/><span>Back</span></SketchButton>
      <SketchText as="h1" variant="display">Agents</SketchText>
      <Label className="agents-count">{totals.agents?`${totals.agents} ${totals.agents===1?'agent':'agents'} · ${totals.running} working`:'No agents'}</Label>
    </header>
    <SketchDivider className="chalk-ink"/>
    {data.projects.length?data.projects.map(group=><section className="agents-group" key={group.project} aria-label={group.project}>
      <div className="agents-group-head"><Label>{group.project}</Label><Label>{group.running?`${group.running} working`:'quiet'}</Label></div>
      <SketchDivider className="chalk-ink"/>
      <div className="agent-list">{group.agents.map(agent=><AgentCard key={agent.id} agent={agent}/>)}</div>
    </section>):<div className="blank"><SketchText as="h2" variant="display">{data.loading?'Reading agents':'No agents.'}</SketchText>{!data.loading&&<SketchText variant="body" as="p">{data.error||'An agent appears here once it reports what it is working on.'}</SketchText>}</div>}
    {data.checkedAt?<Label className="agents-checked">Checked {timeLabel(data.checkedAt)}</Label>:null}
  </div>;
}
function SettingsPage({onBack,reduced,onChange,scale,onScale,light,onPolarity,install,canInstall}){
  return <div className="settings-page">
    <header className="settings-head" aria-label="Settings header">
      <SketchButton variant="secondary" size="sm" className="back-control" onClick={onBack} aria-label="Back to the conversation"><Icon name="arrow-left"/><span>Back</span></SketchButton>
      <SketchText as="h1" variant="display">Settings</SketchText>
    </header>
    <SketchDivider className="chalk-ink"/>
    <div className="settings-grid">
      <section className="settings-section" aria-labelledby="preferences-title">
        <SketchText id="preferences-title" as="h2" variant="heading">Preferences</SketchText>
        <div className="preference-row"><div className="scale-row"><span id="scale-label">Workspace size</span><output aria-live="polite">{scale}%</output></div><SketchSlider aria-labelledby="scale-label" aria-valuetext={`${scale}%`} min={85} max={125} step={5} value={scale} onValueChange={onScale}/><SketchButton variant="tertiary" size="sm" disabled={scale===100} onClick={()=>onScale(100)}>Reset</SketchButton></div>
        <SketchDivider className="chalk-ink"/>
        <div className="preference-row"><SketchToggle checked={light} onCheckedChange={onPolarity} label="Light paper"/></div>
        <SketchDivider className="chalk-ink"/>
        <div className="preference-row"><SketchToggle checked={reduced} onCheckedChange={onChange} label="Reduce motion"/></div>
        {canInstall&&install&&<><SketchDivider className="chalk-ink"/><div className="preference-row install-row"><SketchButton variant="secondary" size="sm" onClick={install}>Install Chalk</SketchButton></div></>}
        {onPrivateHost&&<><SketchDivider className="chalk-ink"/><form className="preference-row sign-out" method="post" action="/logout"><SketchButton type="submit" variant="secondary" size="sm">Sign out</SketchButton></form></>}
      </section>
      <section className="settings-section" aria-labelledby="passkeys-title">
        <SketchText id="passkeys-title" as="h2" variant="heading">Passkeys</SketchText>
        <Passkeys/>
      </section>
      <section className="settings-section skills-section" aria-labelledby="skills-title">
        <Skills headingId="skills-title"/>
      </section>
    </div>
  </div>
}
function usePanelWidth(storageKey,initial,min,max){
  const [width,setWidth]=useState(()=>{try{const value=Number(localStorage.getItem(storageKey));return Number.isFinite(value)&&value>=min&&value<=max?value:initial}catch{return initial}});
  useEffect(()=>{document.documentElement.style.setProperty(storageKey==='chalk.rail-width'?'--rail-width':storageKey==='chalk.margin-width'?'--margin-width':'--panel-width',`${width}px`);try{localStorage.setItem(storageKey,String(width))}catch{/* Width still applies for this visit. */}},[width,storageKey]);
  return [width,value=>setWidth(Math.min(max,Math.max(min,Math.round(value))))];
}
function PanelHandle({width,setWidth,min,max,invert=false,label,edge='right'}){
  const start=useRef(null);
  useEffect(()=>{
    const move=event=>{
      if(!start.current)return;
      const delta=invert?start.current.x-event.clientX:event.clientX-start.current.x;
      setWidth(start.current.width+delta);
    };
    const end=()=>{if(!start.current)return;start.current=null;document.body.classList.remove('resizing');};
    window.addEventListener('pointermove',move);
    window.addEventListener('pointerup',end);
    window.addEventListener('pointercancel',end);
    return ()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',end);};
  },[invert,setWidth]);
  return <div className={"panel-handle panel-handle-"+edge} role="separator" aria-orientation="vertical" aria-label={label} aria-valuenow={width} aria-valuemin={min} aria-valuemax={max} tabIndex={0}
    onPointerDown={event=>{event.preventDefault();start.current={x:event.clientX,width};document.body.classList.add('resizing')}}
    onKeyDown={event=>{if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();const step=event.shiftKey?48:16;const sign=event.key==='ArrowRight'?1:-1;setWidth(width+(invert?-sign:sign)*step)}}}/>
}
function useWorkspaceSize(){
  const [scale,setScale]=useState(()=>{try{const value=Number(window.localStorage.getItem('chalk.workspace-size'));return value>=85&&value<=125&&value%5===0?value:100}catch{return 100}});
  useEffect(()=>{
    const root=document.documentElement;
    root.style.fontSize=`${scale}%`;
    root.style.setProperty('--drawing-scale',scale/100);
    try{window.localStorage.setItem('chalk.workspace-size',String(scale))}catch{/* Screen still resizes when storage is unavailable. */}
  },[scale]);
  return [scale,setScale];
}
function App(){const route=useRoute();const [lastRoom,setLastRoom]=useState(route.view==='room'?route.room:'board');const active=route.view==='settings'?lastRoom:route.room;const [mobile,setMobile]=useState(false);const [drafts,setDrafts]=useState({});const [reduced,setReduced]=useMotionChoice();const [scale,setScale]=useWorkspaceSize();const [light,setLight]=usePolarity();const [railWidth,setRailWidth]=usePanelWidth('chalk.rail-width',248,200,420);const [marginWidth,setMarginWidth]=usePanelWidth('chalk.margin-width',330,220,520);
  const thread=useThread(active);
  const roomsMeta=useRoomsMeta(thread.checked||route.view);
  const subagents=useSubagents(route.view==='room'?route.room:null);
  useChalkDraw(active,reduced);
  const room=rooms.find(r=>r.key===active); const selectRoom=key=>{setLastRoom(key);setMobile(false);try{localStorage.setItem('chalk.room',key)}catch{}location.hash=`#/room/${key}`};const {canInstall,ask:install}=useInstall();
  useEffect(()=>{if(route.view==='room')setLastRoom(route.room);},[route]);
  const openSettings=()=>{location.hash='#/settings'};
  const leaveSettings=()=>{if(history.length>1&&document.referrer!=='')history.back();else location.hash=`#/room/${lastRoom}`};
  if(!onPrivateHost)return <MotionConfig reducedMotion={reduced?'always':'user'}><SketchPaper className="chalk landing-shell" data-build={build}><Landing/></SketchPaper></MotionConfig>;
  return <MotionConfig reducedMotion={reduced?'always':'user'}><SketchPaper className="chalk" data-build={build}>
  <SketchAppShell className={"workspace"+((route.view==='settings'||route.view==='agents')?' no-rail':'')} sidebarWidth={248} header={<header className="masthead" aria-label="Workspace header">
    <a className="wordmark" href="#/room/board" aria-label="Chalk workspace, back to the first room" onClick={()=>selectRoom('board')}><SketchText variant="title" as="span">Chalk</SketchText><span className="mast-slash">/</span><Label className="brand-descriptor">Workspace</Label></a>
    <div className="mast-actions"><div className="mast-secondary">{install&&<SketchButton size="sm" variant="secondary" onClick={install} aria-label="Install Chalk">Install</SketchButton>}<Label>Build <span aria-hidden="true">/</span> {build}</Label></div><SketchButton variant="secondary" size="sm" aria-label="Settings" aria-current={route.view==='settings'?'page':undefined} onClick={openSettings}><Icon name="settings"/></SketchButton></div>
  </header>} sidebar={route.view==='settings'||route.view==='agents'?undefined:<><ProjectIndex active={active} onSelect={selectRoom} meta={onPrivateHost?roomsMeta:null}/><PanelHandle width={railWidth} setWidth={setRailWidth} min={200} max={420} label="Project index width" edge="right"/></>}>
    {route.view==='agents'?<AgentsPage onBack={leaveSettings}/>:route.view==='settings'?<SettingsPage install={install} canInstall={canInstall} onBack={leaveSettings} reduced={reduced} onChange={setReduced} scale={scale} onScale={setScale} light={light} onPolarity={setLight}/>:<SketchSplitLayout className="desk" ratio={[4,1.35]} gap={0} left={<section className="conversation" aria-labelledby="thread-title">
      <header className="thread-top" aria-label="Conversation header">
        <SketchDrawer title="Projects" side="left" size={288} open={mobile} onOpenChange={setMobile} className="chalk-project-drawer" trigger={<SketchButton className="project-toggle" variant="secondary" size="sm" aria-label="Show projects"><Icon name="menu"/></SketchButton>}><SketchDrawerDescription className="visually-hidden">Project chats</SketchDrawerDescription><ProjectIndex active={active} onSelect={selectRoom} meta={onPrivateHost?roomsMeta:null}/><div className="drawer-subagents"><Subagents list={subagents}/></div></SketchDrawer>
        <div className="thread-name"><Label>Chalk / Conversation</Label><SketchText id="thread-title" as="h1" variant="heading">{room.title}</SketchText></div>
        <div className="thread-controls">{thread.emulator&&<a className="emulator-link" href={thread.emulator.url} target="_blank" rel="noopener noreferrer"><Icon name="phone"/>Emulator</a>}{onPrivateHost&&<Label>{thread.error?'Offline':thread.checked?`Checked ${timeLabel(thread.checked)}`:'Checking'}</Label>}</div>
      </header>
      <SketchDivider className="chalk-ink"/>
      <Thread room={room} messages={thread.messages} onOlder={thread.onOlder} hasOlder={thread.older} onDelete={thread.remove}/>
      <div className="conversation-subagents"><Subagents list={subagents}/></div>
      <Composer key={room.key} room={room} draft={drafts[active] || ''} onDraft={(value)=>setDrafts(prev=>({...prev,[active]:value}))} onSent={thread.sent}/>
    </section>} right={<><PanelHandle width={marginWidth} setWidth={setMarginWidth} min={220} max={520} invert label="Instinct margin width" edge="left"/><aside className="margin-note" aria-label="Thread details">
      <Label>Status</Label><SketchDivider className="chalk-ink"/>
      {thread.messages.length>0&&<Character position="margin" key={room.key}/>}
      <SketchText variant="heading" as="h2">Instinct</SketchText>
      
      <SketchOutline className="margin-note-status" shape="rounded" tone="muted"><Label>{onPrivateHost?(thread.error?'Offline':'Private'):'Sign in'}</Label></SketchOutline>
      <Subagents list={subagents}/>
    </aside></>}/>}
  </SketchAppShell>
  </SketchPaper></MotionConfig>}
function Landing(){
  const enter=privateWorkspace;
  return <div className="landing">
    <header className="landing-head" aria-label="Site header">
      <a className="landing-name" href="./" aria-label="Chalk, home"><SketchText variant="title" as="span">Chalk</SketchText></a>
      <a className="landing-enter" href={enter}>Open workspace<Icon name="arrow-right"/></a>
    </header>
    <main className="landing-hero">
      <div className="landing-say">
        <SketchText as="h1" variant="display" className="landing-title">A quiet room for the work you hand off.</SketchText>
        <div className="landing-rule"><SketchDivider className="chalk-ink"/></div>
        <a className="landing-cta" href={enter}><span>Open the workspace</span><Icon name="arrow-right"/></a>
      </div>
      <div className="landing-figure"><Character position="board"/></div>
    </main>
    <section className="landing-preview" aria-label="The workspace">
      <div className="preview-rail">
        <Label>Project index</Label>
        {rooms.map(r=><span className="preview-room" key={r.key}><Icon name={r.icon}/>{r.title}</span>)}
      </div>
      <div className="preview-thread">
        <Label>Chalk / conversation</Label>
        <span className="preview-title">The board</span>
        <div className="preview-composer"><span>Message…</span><Icon name="arrow-up"/></div>
      </div>
    </section>
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
