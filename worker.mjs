const rooms = [{key:'board',title:'The board'},{key:'design',title:'Design notes'},{key:'build',title:'Build notes'}];
const safeHeaders = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
const encode = new TextEncoder();
const cookieName = '__Host-chalk';
const attachmentLimit = 262144;
const emptyAttachmentText = '\u2063';
const messageColumns = 'id,room,role,client_id,text,created_at,file_name,file_size,file_digest';
const emulatorHome = 'https://live-app.abdullah684u.workers.dev/';
const sessionMs = 30 * 24 * 60 * 60 * 1000;
const lifetime = sessionMs / 1000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validSecret = (value) => typeof value === 'string' && value.length >= 32 && value.length <= 128;
class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
function json(value,status=200){return new Response(JSON.stringify(value),{status,headers:{...safeHeaders,'Content-Type':'application/json; charset=utf-8'}});}
function html(value,status=200,extra={},app=false){return new Response(value,{status,headers:{...safeHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':`default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; style-src 'unsafe-inline'; img-src data:; font-src data:; ${app?"script-src 'unsafe-inline'; connect-src 'self';":""}`,...extra}});}
function redirect(location,extra={}){return new Response(null,{status:303,headers:{...safeHeaders,location,...extra}});}
const cookie = (value,duration) => `${cookieName}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${duration}`;
const hex = (buf) => Array.from(new Uint8Array(buf), n=>n.toString(16).padStart(2,'0')).join('');
const bytes = (value) => Uint8Array.from(value.match(/.{2}/g)||[],s=>parseInt(s,16));
async function key(secret,usage){return crypto.subtle.importKey('raw',encode.encode(`chalk/v1/${secret}`),{name:'HMAC',hash:'SHA-256'},false,usage);}
async function mac(secret,text){return hex(await crypto.subtle.sign('HMAC',await key(secret,['sign']),encode.encode(text)));}
async function verify(secret,signature,text){return /^[a-f0-9]{64}$/.test(signature)&&crypto.subtle.verify('HMAC',await key(secret,['verify']),bytes(signature),encode.encode(text));}
const iterations=210000;
const b64=(buffer)=>btoa(String.fromCharCode(...new Uint8Array(buffer)));
async function slowHash(secret,saltBytes){
  const material=await crypto.subtle.importKey('raw',encode.encode(secret),'PBKDF2',false,['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:saltBytes,iterations},material,256));
}
function parseHash(value){
  const match=/^pbkdf2\$(\d{5,7})\$([A-Za-z0-9+/=]{8,})\$([A-Za-z0-9+/=]{40,})$/.exec(value||'');
  if(!match)return null;
  return {iterations:Number(match[1]),salt:Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0)),hash:Uint8Array.from(atob(match[3]),c=>c.charCodeAt(0))};
}
async function passwordMatches(env,presented){
  if(typeof presented!=='string'||presented.length<8||presented.length>200)return false;
  const stored=parseHash(env.OWNER_PASSWORD_HASH);
  if(stored){
    const derived=await slowHash(presented,stored.salt);
    if(derived.length!==stored.hash.length)return false;
    let diff=0;for(let i=0;i<derived.length;i++)diff|=derived[i]^stored.hash[i];
    return diff===0;
  }
  return validSecret(env.OWNER_PASSWORD)&&verify(env.OWNER_PASSWORD,await mac(env.OWNER_PASSWORD,`credential/${env.OWNER_PASSWORD}`),`credential/${presented}`);
}
async function credentialMatches(expected,presented){return validSecret(presented)&&verify(expected,await mac(expected,`credential/${expected}`),`credential/${presented}`);}
async function newSession(env,role){
  const token=b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[^A-Za-z0-9]/g,'');
  const now=Date.now();
  await env.DB.prepare('INSERT INTO sessions(id,role,created_at,expires_at,revoked) VALUES(?,?,?,?,0)').bind(await mac(env.REPLY_KEY,token),role,now,now+sessionMs).run();
  return token;
}
async function actor(request,env){
  const bearer=request.headers.get('authorization');
  if(bearer)return (bearer.startsWith('Bearer ')&&await credentialMatches(env.REPLY_KEY,bearer.slice(7)))?'assistant':null;
  const token=request.headers.get('cookie')?.split(/;\s*/).find(s=>s.startsWith(`${cookieName}=`))?.slice(cookieName.length+1);
  if(!token||!/^[A-Za-z0-9]{40,60}$/.test(token))return null;
  const row=await env.DB.prepare('SELECT role,expires_at,revoked FROM sessions WHERE id=?').bind(await mac(env.REPLY_KEY,token)).first();
  if(!row||row.revoked||row.expires_at<=Date.now())return null;
  return row.role==='owner'||row.role==='assistant'?row.role:null;
}
async function body(request,limit){
  const reader=request.body?.getReader();
  if(!reader)return '';
  const chunks=[];let total=0;
  while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();throw new HttpError(413,'Too large');}chunks.push(value);}
  const joined=new Uint8Array(total);let offset=0;for(const item of chunks){joined.set(item,offset);offset+=item.byteLength;}
  return new TextDecoder('utf-8',{fatal:true}).decode(joined);
}
function checkOrigin(request,url,allowBearer=false){const origin=request.headers.get('origin');if(origin===url.origin)return;if(!origin&&allowBearer&&request.headers.has('authorization')&&!request.headers.has('sec-fetch-site'))return;throw new HttpError(403,'Origin not allowed');}
async function rateLimit(request,env,scope,id,limit,windowMs){
  const now=Date.now();
  const key=await mac(env.REPLY_KEY,`limit/${scope}/${id}/${Math.floor(now/windowMs)}`);
  const row=await env.DB.prepare('SELECT attempts FROM login_limits WHERE id=?').bind(key).first();
  if(row?.attempts>=limit)return false;
  await env.DB.prepare('INSERT INTO login_limits(id,attempts,expires_at) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET attempts=attempts+1 WHERE attempts<?').bind(key,now+windowMs*2,limit).run();
  if(!row)await env.DB.prepare('DELETE FROM login_limits WHERE expires_at<?').bind(now).run();
  return true;
}
function loginForm(role,error=''){
  const isOwner=role==='owner';const route=isOwner?'/login':'/relay';
  return `<!doctype html><html lang="en" data-theme="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Chalk</title><style>
  :root{color-scheme:dark;--paper:#181818;--ink:#efefef;--muted:#9a9a9a;--line:rgba(239,239,239,.35)}
  html,body{margin:0;height:100%}
  body{background:var(--paper);background-image:radial-gradient(rgba(255,255,255,.07) 1px,transparent 1px);background-size:16px 16px;color:var(--ink);font-family:system-ui,sans-serif;display:grid;place-items:center;padding:24px}
  main{width:min(100%,22rem);display:grid;gap:20px}
  h1{margin:0;font-family:"Segoe Script","Bradley Hand",cursive;font-size:3rem;line-height:1;letter-spacing:-.02em}
  .label{font-size:.68rem;letter-spacing:.16em;text-transform:uppercase;color:var(--muted);font-weight:650}
  form{display:grid;gap:12px}
  .field{position:relative;padding:2px}
  .field svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
  input{position:relative;width:100%;box-sizing:border-box;background:transparent;border:0;outline:none;color:var(--ink);font:1rem system-ui;padding:14px 14px;caret-color:var(--ink)}
  input:focus-visible+.focus{opacity:1}
  button{position:relative;background:transparent;border:0;color:var(--ink);font:600 .8rem system-ui;letter-spacing:.14em;text-transform:uppercase;padding:12px 18px;cursor:pointer}
  .box{position:relative}
  .box svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
  .box span{position:relative;display:block;text-align:center;padding:12px 18px}
  .error{color:#ffd7d7;font-size:.85rem;margin:0}
  </style><main>
  <h1>Chalk</h1>
  <form action="${route}" method="post">
    <span class="label" id="field-label">${isOwner?'Workspace password':'Reply key'}</span>
    <div class="field"><svg viewBox="0 0 320 56" preserveAspectRatio="none" aria-hidden="true"><path d="M3 6 C60 2 120 9 180 5 C240 2 300 8 317 5 C319 20 316 38 318 51 C250 54 180 49 110 53 C60 55 20 50 3 52 C1 36 4 20 3 6 Z" fill="none" stroke="var(--line)" stroke-width="1.4"/></svg><input id="secret" name="secret" type="password" autofocus required autocomplete="current-password" maxlength="200" aria-labelledby="field-label"></div>
    <div class="box"><svg viewBox="0 0 320 46" preserveAspectRatio="none" aria-hidden="true"><path d="M4 5 C90 1 210 8 316 4 C318 16 315 30 317 41 C220 45 100 40 4 43 C2 30 5 16 4 5 Z" fill="none" stroke="var(--line)" stroke-width="1.4"/></svg><button type="submit"><span>Sign in</span></button></div>
    ${error?`<p class="error" role="alert">${error}</p>`:''}
  </form>
  </main></html>`;
}
async function login(request,url,env,role){
  if(request.method==='GET')return html(loginForm(role));
  if(request.method!=='POST')throw new HttpError(405,'Method not allowed');
  checkOrigin(request,url);
  if(!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))throw new HttpError(415,'Unsupported format');
  const ip=request.headers.get('cf-connecting-ip')||'unknown';
  if(!await rateLimit(request,env,'ip',ip,8,600000)||!await rateLimit(request,env,'account',role,10,900000))
    return html(loginForm(role,'Too many attempts. Try again later.'),429,{'Retry-After':'900'});
  const candidate=new URLSearchParams(await body(request,1024)).get('secret');
  const ok=role==='owner'?await passwordMatches(env,candidate):await credentialMatches(env.REPLY_KEY,candidate);
  if(!ok)return html(loginForm(role,'That did not match.'),401);
  const token=await newSession(env,role);
  return redirect('/app',{'Set-Cookie':cookie(token,lifetime)});
}
async function api(request,url,env,role){
  if(url.pathname==='/api/rooms'&&request.method==='GET')return json({rooms,role,attachmentLimit});
  const fileMatch=url.pathname.match(/^\/api\/rooms\/(board|design|build)\/files\/(\d{1,12})$/);
  if(fileMatch&&request.method==='GET'){
    const file=await env.DB.prepare('SELECT file_name,file_size,file_data FROM messages WHERE room=? AND id=?').bind(fileMatch[1],Number(fileMatch[2])).first();
    if(!file?.file_data)throw new HttpError(404,'File not found');
    const data=Uint8Array.from(atob(file.file_data),c=>c.charCodeAt(0));
    const name=encodeURIComponent(file.file_name).replace(/['()*]/g,c=>`%${c.charCodeAt(0).toString(16)}`);
    return new Response(data,{headers:{...safeHeaders,'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename*=UTF-8''${name}`,'Content-Security-Policy':"default-src 'none'; sandbox"}});
  }
  const match=url.pathname.match(/^\/api\/rooms\/(board|design|build)\/(messages|emulator)$/);
  if(!match)throw new HttpError(404,'Not found');
  const [,room,resource]=match;
  if(resource==='emulator'){
    if(request.method==='GET'){
      const binding=await env.DB.prepare('SELECT session_stamp FROM emulator_rooms WHERE room=?').bind(room).first();
      const live=binding&&await liveEmulator();
      return json({emulator:live?.sessionStamp===binding?.session_stamp?live:null});
    }
    if(request.method!=='POST'||role!=='assistant')throw new HttpError(403,'Not allowed');
    checkOrigin(request,url,true);
    let bodyValue;try{bodyValue=JSON.parse(await body(request,1024));}catch{throw new HttpError(400,'Invalid session');}
    if(bodyValue?.sessionStamp===null){await env.DB.prepare('DELETE FROM emulator_rooms WHERE room=?').bind(room).run();return json({emulator:null});}
    const live=await liveEmulator();if(!live||bodyValue?.sessionStamp!==live.sessionStamp)throw new HttpError(409,'Session not live');
    await env.DB.prepare('INSERT INTO emulator_rooms(room,session_stamp) VALUES(?,?) ON CONFLICT(room) DO UPDATE SET session_stamp=excluded.session_stamp').bind(room,live.sessionStamp).run();
    return json({emulator:live});
  }
  if(request.method==='GET'){
    const after=url.searchParams.get('after'),before=url.searchParams.get('before');
    if((after!==null&&before!==null)||[after,before].some(v=>v!==null&&!/^\d{1,12}$/.test(v)))throw new HttpError(400,'Invalid cursor');
    const result=after!==null
      ? await env.DB.prepare(`SELECT ${messageColumns} FROM messages WHERE room=? AND id>? ORDER BY id ASC LIMIT 81`).bind(room,Number(after)).all()
      : before!==null
      ? await env.DB.prepare(`SELECT ${messageColumns} FROM messages WHERE room=? AND id<? ORDER BY id DESC LIMIT 81`).bind(room,Number(before)).all()
      : await env.DB.prepare(`SELECT ${messageColumns} FROM messages WHERE room=? ORDER BY id DESC LIMIT 81`).bind(room).all();
    const more=result.results.length>80;const entries=result.results.slice(0,80);if(after===null)entries.reverse();
    return json({room,messages:entries.map(toMessage),more,checkedAt:new Date().toISOString()});
  }
  if(request.method!=='POST')throw new HttpError(405,'Method not allowed');
  checkOrigin(request,url,role==='assistant');
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json')throw new HttpError(415,'Unsupported format');
  let parsed;try{parsed=JSON.parse(await body(request,386000));}catch(error){if(error instanceof HttpError)throw error;throw new HttpError(400,'Invalid message');}
  const {clientId,text,attachment}=parsed||{};
  const file=decodeAttachment(attachment);
  if(typeof clientId!=='string'||!uuid.test(clientId)||typeof text!=='string'||(!text.trim()&&!file)||text.length>4000||text.trim()===emptyAttachmentText)throw new HttpError(400,'Invalid message');
  const storedText=text.trim()||emptyAttachmentText;
  const digest=file?hex(await crypto.subtle.digest('SHA-256',file.fileBytes)):null;
  const write=await env.DB.prepare('INSERT INTO messages(room,role,client_id,text,created_at,file_name,file_size,file_digest,file_data) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(room,role,client_id) DO NOTHING').bind(room,role,clientId,storedText,Date.now(),file?.name??null,file?.fileBytes.byteLength??null,digest,file?.b64??null).run();
  const stored=await env.DB.prepare(`SELECT ${messageColumns} FROM messages WHERE room=? AND role=? AND client_id=?`).bind(room,role,clientId).first();
  if(stored.text!==storedText||stored.file_name!==(file?.name??null)||stored.file_digest!==digest)throw new HttpError(409,'Already used');
  return json({message:toMessage(stored)},write.meta.changes?201:200);
}
async function app(env,origin){
  if(!env.ASSETS)throw new HttpError(503,'Workspace unavailable');
  const response=await env.ASSETS.fetch(new URL('/index.html',origin));
  if(!response.ok)throw new HttpError(503,'Workspace unavailable');
  return html(response.body,200,{},true);
}
export default {async fetch(request,env){
  const url=new URL(request.url);
  try{
    if((!parseHash(env.OWNER_PASSWORD_HASH)&&!validSecret(env.OWNER_PASSWORD))||!validSecret(env.REPLY_KEY)||!env.DB)return json({error:'Not configured'},503);
    if(url.pathname==='/')return redirect('/app');
    if(url.pathname==='/login')return await login(request,url,env,'owner');
    if(url.pathname==='/relay')return await login(request,url,env,'assistant');
    if(url.pathname==='/logout'&&request.method==='POST'){checkOrigin(request,url);const token=request.headers.get('cookie')?.split(/;\s*/).find(s=>s.startsWith(`${cookieName}=`))?.slice(cookieName.length+1);if(token)await env.DB.prepare('UPDATE sessions SET revoked=1 WHERE id=?').bind(await mac(env.REPLY_KEY,token)).run();return redirect('/login',{'Set-Cookie':cookie('',0)});}
    const role=await actor(request,env);
    if(url.pathname==='/app'&&request.method==='GET')return role?await app(env,url.origin):redirect('/login');
    if(url.pathname.startsWith('/api/')){if(!role)throw new HttpError(401,'Sign-in required');return await api(request,url,env,role);}
    throw new HttpError(404,'Not found');
  }catch(error){if(error instanceof HttpError)return json({error:error.message},error.status);return json({error:'Workspace unavailable'},503);}
}};
