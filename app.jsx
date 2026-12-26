import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MotionConfig} from 'motion/react';
import {SketchPaper,SketchText,SketchButton,SketchAppShell,SketchSidebar,SketchSplitLayout,SketchDivider,SketchIcon,SketchOutline,SketchBadge,SketchTextarea,SketchDrawer,SketchDrawerDescription,SketchToggle,SketchSlider} from 'blackchalk';
import 'blackchalk/styles.css';
import 'blackchalk/fonts.css';
import './style.css';
import chalkDrawing from './instinct-chalk.png';

const build='04';
const rooms=[
  {key:'board',title:'The board',icon:'hash',note:'A room for project-wide notes. Agent exchanges have their own rooms.',messages:[]},
  {key:'design',title:'Design notes',icon:'message-square',session:'DEMO-01',note:'An example exchange between Instinct and a design agent.',messages:[['Instinct','Keep the project list and the chat separate. On a phone, let the project list get out of the way.'],['Design agent','The phone shows the thread on its own. In landscape, the project index stays beside the chat.']]},
  {key:'build',title:'Build notes',icon:'terminal',session:'DEMO-02',note:'An example exchange between Instinct and a build agent.',messages:[['Instinct','Check that the composer still fits when the window is short.'],['Build agent','The conversation scrolls on its own. The title and composer stay in view.']]},
];
const Icon=({name,size=16})=><SketchIcon name={name} size={size}/>;
function Label({children,className='',...props}){return <SketchText variant="caption" {...props} className={'meta '+className}>{children}</SketchText>}

function ProjectIndex({active,onSelect}){return <aside className="rail">
  <Label className="rail-label">Project index</Label>
  <SketchSidebar className="project-index" aria-label="Projects and chats" width={216} value={active} onValueChange={onSelect} items={[{label:'Chalk',icon:'folder-open',defaultOpen:true,children:rooms.map(r=>({label:r.title,icon:r.icon,value:r.key}))}]}/>
  <div className="rail-foot"><SketchDivider className="chalk-ink"/><Label>01 project / 03 chats</Label></div>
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

function Thread({room}){return <div className={'thread-scroll '+(room.messages.length?'has-messages':'')}>
  {room.messages.length ? <div className="thread-log" key={room.key}>
    <Label className="preview-section">Example exchange</Label>
    {room.messages.map(([author,text],i)=><article key={author} className={"entry "+(i===0?'outbound':'inbound')} style={{'--entry-delay':`${i*85}ms`}}>
      <span className="entry-tab"><Icon name={i===0?'arrow-right':'arrow-left'}/></span>
      <div><Label>{author}</Label><SketchOutline className="entry-text chalk-ink" data-ink-delay={i*100+50} shape="rounded" tone="muted"><SketchText variant="body" as="p">{text}</SketchText></SketchOutline></div>
    </article>)}
  </div> : <div className="blank" key={room.key}><Label>Fig. 01 <span aria-hidden="true">/</span> Blank slate</Label><SketchText as="h2" variant="display">The board is clear.</SketchText><SketchText variant="body" as="p">Select a room to see how agent exchanges are laid out.</SketchText><div className="understroke"><SketchDivider className="chalk-ink"/></div><Character position="board"/></div>}
</div>}

function Composer({room,draft,onDraft}){const [status,setStatus]=useState('');const copyTimer=useRef(0);
  useEffect(()=>()=>clearTimeout(copyTimer.current),[]);
  async function copy(event){event.preventDefault();if(!draft.trim())return;
    try{await navigator.clipboard.writeText(`${room.session ? `Session: ${room.session}\n` : ''}${draft.trim()}`);setStatus('Copied for preview. Nothing sent.');}
    catch{setStatus('Could not copy. Select the text and copy it manually.');}
    clearTimeout(copyTimer.current);copyTimer.current=setTimeout(()=>setStatus(''),4500);
  }
  return <form className="composer" onSubmit={copy}>
    <SketchTextarea className="chalk-ink" data-ink-delay="90" onFocus={event=>drawInk(event.currentTarget.parentElement)} rows={2} maxLength={4000} value={draft} onValueChange={onDraft} placeholder="Write a preview draft…" aria-label="Preview message" spellCheck="true"/>
    <SketchButton size="sm" type="submit" disabled={!draft.trim()} aria-label="Copy draft"><Icon name="copy"/></SketchButton>
    <Label role="status" className="composer-status">{status || 'Preview only / no delivery'}</Label>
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
function Settings({reduced,onChange,scale,onScale}){return <SketchDrawer title="Settings" side="right" size={320} className="chalk-settings" trigger={<SketchButton variant="secondary" size="sm" aria-label="Settings"><Icon name="settings"/></SketchButton>}>
  <SketchDrawerDescription><SketchText variant="body" as="span" className="drawer-description">Preferences apply on this device.</SketchText></SketchDrawerDescription>
  <div className="settings-item"><SketchDivider className="chalk-ink"/><div className="scale-row"><span id="scale-label">Workspace size</span><output aria-live="polite">{scale}%</output></div><SketchSlider aria-labelledby="scale-label" aria-valuetext={`${scale}%`} min={85} max={125} step={5} value={scale} onValueChange={onScale}/><SketchButton variant="tertiary" size="sm" disabled={scale===100} onClick={()=>onScale(100)}>Reset to 100%</SketchButton></div>
  <div className="settings-item"><SketchDivider className="chalk-ink"/><SketchToggle checked={reduced} onCheckedChange={onChange} label="Reduce motion" aria-describedby="motion-hint"/><SketchText id="motion-hint" variant="body" as="p">Chalk always respects your system’s reduced-motion setting.</SketchText></div>
</SketchDrawer>}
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
function App(){const [active,setActive]=useState(rooms[0].key);const [mobile,setMobile]=useState(false);const [drafts,setDrafts]=useState({});const [reduced,setReduced]=useMotionChoice();const [scale,setScale]=useWorkspaceSize();
  useChalkDraw(active,reduced);
  const room=rooms.find(r=>r.key===active); const selectRoom=key=>{setActive(key);setMobile(false)};
  return <MotionConfig reducedMotion={reduced?'always':'user'}><SketchPaper className="chalk" data-build={build}>
  <SketchAppShell className="workspace" sidebarWidth={248} header={<header className="masthead">
    <div className="wordmark"><SketchText variant="title" as="span">Chalk</SketchText><span className="mast-slash">/</span><Label className="brand-descriptor">Workspace</Label></div>
    <div className="mast-actions"><Label>Build <span aria-hidden="true">/</span> {build}</Label><Settings reduced={reduced} onChange={setReduced} scale={scale} onScale={setScale}/></div>
  </header>} sidebar={<ProjectIndex active={active} onSelect={selectRoom}/>}>
    <SketchSplitLayout className="desk" ratio={[4,1.35]} gap={0} left={<section className="conversation" aria-labelledby="thread-title">
      <header className="thread-top">
        <SketchDrawer title="Projects" side="left" size={288} open={mobile} onOpenChange={setMobile} className="chalk-project-drawer" trigger={<SketchButton className="project-toggle" variant="secondary" size="sm" aria-label="Show projects"><Icon name="menu"/></SketchButton>}><SketchDrawerDescription><SketchText variant="body" as="span" className="drawer-description">Choose a conversation.</SketchText></SketchDrawerDescription><ProjectIndex active={active} onSelect={selectRoom}/></SketchDrawer>
        <div className="thread-name"><Label>Chalk / Conversation</Label><SketchText id="thread-title" as="h1" variant="heading">{room.title}</SketchText></div>
        <SketchBadge size="sm">{room.session || 'Preview'}</SketchBadge>
      </header>
      <SketchDivider className="chalk-ink"/>
      <Thread room={room}/>
      <Composer key={room.key} room={room} draft={drafts[active] || ''} onDraft={(value)=>setDrafts(prev=>({...prev,[active]:value}))}/>
    </section>} right={<aside className="margin-note" aria-label="Thread details">
      <Label>In the margin</Label><SketchDivider className="chalk-ink"/>
      {room.messages.length>0&&<Character position="margin" key={room.key}/>}
      <SketchText variant="heading" as="h2">Instinct</SketchText>
      <SketchText variant="body" as="p">{room.note}</SketchText>
      <SketchOutline className="margin-note-status" shape="rounded" tone="muted"><Label>Not connected</Label></SketchOutline>
    </aside>}/>
  </SketchAppShell>
  </SketchPaper></MotionConfig>}
createRoot(document.getElementById('root')).render(<App/>);
