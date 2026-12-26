import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {SketchPaper,SketchText,SketchButton,SketchAppShell,SketchSidebar,SketchSplitLayout,SketchDivider,SketchIcon,SketchOutline,SketchBadge,SketchTextarea} from 'blackchalk';
import 'blackchalk/styles.css';
import 'blackchalk/fonts.css';
import './style.css';
const build='01';
const Icon=({name,size=16})=><SketchIcon name={name} size={size}/>;
function Label({children,...props}){return <SketchText variant="caption" {...props} className={'meta '+(props.className||'')}>{children}</SketchText>}
function App(){const [mobile,setMobile]=useState(false);return <SketchPaper className="chalk" data-build={build}>
  <SketchAppShell className={'workspace '+(mobile?'show-projects':'')} sidebarWidth={248} header={<header className="masthead">
    <div className="wordmark"><SketchText variant="title" as="span">Chalk</SketchText><span className="mast-slash">/</span><Label>Workspace</Label></div>
    <Label>Live build <span aria-hidden="true">/</span> {build}</Label>
  </header>} sidebar={<aside className="rail">
    <Label className="rail-label">Project index</Label>
    <SketchSidebar className="project-index" aria-label="Projects and chats" width={216} value="the-board" onValueChange={(v)=>{if(v==='the-board')setMobile(false)}} items={[{label:'Chalk',icon:'folder-open',defaultOpen:true,children:[{label:'The board',icon:'hash',value:'the-board'}]}]}/>
    <div className="rail-foot"><SketchDivider/><Label>01 project / 01 chat</Label></div>
  </aside>}>
    <SketchSplitLayout className="desk" ratio={[4,1.35]} gap={0} left={<section className="conversation" aria-labelledby="thread-title">
      <header className="thread-top">
        <SketchButton className="project-toggle" variant="secondary" size="sm" aria-label={mobile?'Show chat':'Show projects'} aria-expanded={mobile} onClick={()=>setMobile(!mobile)}><Icon name={mobile?'close':'menu'}/></SketchButton>
        <div className="thread-name"><Label>Chalk / Conversation</Label><SketchText id="thread-title" as="h1" variant="heading">The board</SketchText></div>
        <SketchBadge size="sm">Preview</SketchBadge>
      </header>
      <SketchDivider/>
      <div className="thread-scroll"><div className="blank" key="chalk-board"><Label>Fig. 01 <span aria-hidden="true">/</span> Blank slate</Label><SketchText as="h2" variant="display">The board is clear.</SketchText><SketchText variant="body" as="p">Chats with Instinct and your agents start here.</SketchText><div className="understroke"><SketchDivider/></div></div></div>
      <footer className="composer"><SketchTextarea rows={2} placeholder="Write a message…" aria-label="Message" disabled/><SketchButton size="sm" disabled aria-label="Send message"><Icon name="send"/></SketchButton><Label>Composer not connected</Label></footer>
    </section>} right={<aside className="margin-note" aria-label="Thread details">
      <Label>In the margin</Label><SketchDivider/>
      <div className="character-slot" aria-hidden="true"/>
      <SketchText variant="heading" as="h2">Instinct</SketchText>
      <SketchText variant="body" as="p">Agent replies will appear in the conversation.</SketchText>
      <SketchOutline className="margin-note-status" shape="rounded" tone="muted"><Label>Not connected</Label></SketchOutline>
    </aside>}/>
  </SketchAppShell>
  </SketchPaper>}
createRoot(document.getElementById('root')).render(<App/>);
