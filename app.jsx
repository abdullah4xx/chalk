import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MotionConfig} from 'motion/react';
import {SketchPaper,SketchText,SketchButton,SketchAppShell,SketchSidebar,SketchSplitLayout,SketchDivider,SketchIcon,SketchOutline,SketchBadge,SketchTextarea,SketchDrawer,SketchDrawerDescription,SketchToggle} from 'blackchalk';
import 'blackchalk/styles.css';
import 'blackchalk/fonts.css';
import './style.css';
import chalkDrawing from './instinct-chalk.png';

const build='03';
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
  <div className="rail-foot"><SketchDivider/><Label>01 project / 03 chats</Label></div>
</aside>}

function Character({position}){return <figure className={'character character-'+position}>
  <img src={chalkDrawing} alt="Instinct as the original chalk figure" width="197" height="468" draggable="false"/>
  {position==='board'&&<figcaption><SketchText variant="note">Instinct</SketchText></figcaption>}
</figure>}

function Thread({room}){return <div className={'thread-scroll '+(room.messages.length?'has-messages':'')}>
  {room.messages.length ? <div className="thread-log" key={room.key}>
    <Label className="preview-section">Example exchange</Label>
    {room.messages.map(([author,text],i)=><article key={author} className={"entry "+(i===0?'outbound':'inbound')} style={{'--entry-delay':`${i*85}ms`}}>
      <span className="entry-tab"><Icon name={i===0?'arrow-right':'arrow-left'}/></span>
      <div><Label>{author}</Label><SketchOutline className="entry-text" shape="rounded" tone="muted"><SketchText variant="body" as="p">{text}</SketchText></SketchOutline></div>
    </article>)}
  </div> : <div className="blank" key={room.key}><Label>Fig. 01 <span aria-hidden="true">/</span> Blank slate</Label><SketchText as="h2" variant="display">The board is clear.</SketchText><SketchText variant="body" as="p">Select a room to see how agent exchanges are laid out.</SketchText><div className="understroke"><SketchDivider/></div><Character position="board"/></div>}
</div>}

function Composer({room,draft,onDraft}){const [status,setStatus]=useState('');const copyTimer=useRef(0);
  useEffect(()=>()=>clearTimeout(copyTimer.current),[]);
  async function copy(event){event.preventDefault();if(!draft.trim())return;
    try{await navigator.clipboard.writeText(`${room.session ? `Session: ${room.session}\n` : ''}${draft.trim()}`);setStatus('Copied for preview. Nothing sent.');}
    catch{setStatus('Could not copy. Select the text and copy it manually.');}
    clearTimeout(copyTimer.current);copyTimer.current=setTimeout(()=>setStatus(''),4500);
  }
  return <form className="composer" onSubmit={copy}>
    <SketchTextarea rows={2} maxLength={4000} value={draft} onValueChange={onDraft} placeholder="Write a preview draft…" aria-label="Preview message" spellCheck="true"/>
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
function Settings({reduced,onChange}){return <SketchDrawer title="Settings" side="right" size={320} className="chalk-settings" trigger={<SketchButton variant="secondary" size="sm" aria-label="Settings"><Icon name="settings"/></SketchButton>}>
  <SketchDrawerDescription><SketchText variant="body" as="span">Preferences apply on this device.</SketchText></SketchDrawerDescription>
  <div className="settings-item"><SketchDivider/><SketchToggle checked={reduced} onCheckedChange={onChange} label="Reduce motion" aria-describedby="motion-hint"/><SketchText id="motion-hint" variant="body" as="p">Chalk always respects your system’s reduced-motion setting.</SketchText></div>
</SketchDrawer>}
function App(){const [active,setActive]=useState(rooms[0].key);const [mobile,setMobile]=useState(false);const [drafts,setDrafts]=useState({});const [reduced,setReduced]=useMotionChoice();
  const room=rooms.find(r=>r.key===active); const selectRoom=key=>{setActive(key);setMobile(false)};
  return <MotionConfig reducedMotion={reduced?'always':'user'}><SketchPaper className="chalk" data-build={build}>
  <SketchAppShell className="workspace" sidebarWidth={248} header={<header className="masthead">
    <div className="wordmark"><SketchText variant="title" as="span">Chalk</SketchText><span className="mast-slash">/</span><Label>Workspace</Label></div>
    <div className="mast-actions"><Label>Build <span aria-hidden="true">/</span> {build}</Label><Settings reduced={reduced} onChange={setReduced}/></div>
  </header>} sidebar={<ProjectIndex active={active} onSelect={selectRoom}/>}>
    <SketchSplitLayout className="desk" ratio={[4,1.35]} gap={0} left={<section className="conversation" aria-labelledby="thread-title">
      <header className="thread-top">
        <SketchDrawer title="Projects" side="left" size={288} open={mobile} onOpenChange={setMobile} className="chalk-project-drawer" trigger={<SketchButton className="project-toggle" variant="secondary" size="sm" aria-label="Show projects"><Icon name="menu"/></SketchButton>}><SketchDrawerDescription><SketchText variant="body" as="span">Choose a conversation.</SketchText></SketchDrawerDescription><ProjectIndex active={active} onSelect={selectRoom}/></SketchDrawer>
        <div className="thread-name"><Label>Chalk / Conversation</Label><SketchText id="thread-title" as="h1" variant="heading">{room.title}</SketchText></div>
        <SketchBadge size="sm">{room.session || 'Preview'}</SketchBadge>
      </header>
      <SketchDivider/>
      <Thread room={room}/>
      <Composer key={room.key} room={room} draft={drafts[active] || ''} onDraft={(value)=>setDrafts(prev=>({...prev,[active]:value}))}/>
    </section>} right={<aside className="margin-note" aria-label="Thread details">
      <Label>In the margin</Label><SketchDivider/>
      <Character position="margin" key={room.key}/>
      <SketchText variant="heading" as="h2">Instinct</SketchText>
      <SketchText variant="body" as="p">{room.note}</SketchText>
      <SketchOutline className="margin-note-status" shape="rounded" tone="muted"><Label>Not connected</Label></SketchOutline>
    </aside>}/>
  </SketchAppShell>
  </SketchPaper></MotionConfig>}
createRoot(document.getElementById('root')).render(<App/>);
