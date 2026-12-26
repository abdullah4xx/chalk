const rooms = [{key:'board',title:'The board'},{key:'design',title:'Design notes'},{key:'build',title:'Build notes'}];
const safeHeaders = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
const encode = new TextEncoder();
const cookieName = '__Host-chalk';
const attachmentLimit = 262144;
const emptyAttachmentText = '\u2063';
const messageColumns = 'id,room,role,client_id,text,created_at,file_name,file_size,file_digest';
const emulatorHome = 'https://live-app.abdullah684u.workers.dev/';
const lifetime = 60 * 60 * 8;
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
async function credentialMatches(expected,presented){return validSecret(presented)&&verify(expected,await mac(expected,`credential/${expected}`),`credential/${presented}`);}
async function actor(request,env){
  const bearer=request.headers.get('authorization');
  if(bearer)return (bearer.startsWith('Bearer ')&&await credentialMatches(env.REPLY_KEY,bearer.slice(7)))?'assistant':null;
  const value=request.headers.get('cookie')?.split(/;\s*/).find(s=>s.startsWith(`${cookieName}=`))?.slice(cookieName.length+1);
  const match=value?.match(/^(owner|assistant)\.(\d{10})\.([0-9a-f-]{36})\.([a-f0-9]{64})$/);
  if(!match)return null;
  const [,role,expires,nonce,sig]=match; const now=Math.floor(Date.now()/1000);
  if(Number(expires)<=now||Number(expires)>now+lifetime)return null;
  return await verify(role==='owner'?env.OWNER_PASSWORD:env.REPLY_KEY,sig,`session/${role}.${expires}.${nonce}`)?role:null;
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
function loginForm(role,error=''){
  const isOwner=role==='owner'; const route=isOwner?'/login':'/relay';
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Chalk / Sign in</title><style>:root{color-scheme:dark}body{margin:0;display:grid;place-items:center;min-height:100dvh;background:#181818;color:#eee;font:1rem system-ui}main{width:min(calc(100% - 3rem),24rem)}h1{font-size:2.5rem;margin:0 0 .8rem}label,button,input{display:block;font:inherit}input{margin:.5rem 0 1rem;box-sizing:border-box;width:100%;padding:.8rem;border:1px solid #bbb;background:#212121;color:#eee}button{padding:.7rem 1rem;background:#eee;color:#202020;border:0}p{color:#e6e6e6}</style><main><h1>Chalk</h1><form action="${route}" method="post"><label for="secret">${isOwner?'Workspace password':'Reply key'}</label><input id="secret" type="password" name="secret" autofocus required autocomplete="current-password" maxlength="128">${error?`<p role="alert">${error}</p>`:''}<button type="submit">Sign in</button></form></main></html>`;
}
async function rateLimit(request,env){
  const now=Date.now();const slot=Math.floor(now/600000);
  const ip=request.headers.get('cf-connecting-ip')||'unknown';
  const id=await mac(env.OWNER_PASSWORD,`rate/${ip}/${slot}`);
  const existing=await env.DB.prepare('SELECT attempts FROM login_limits WHERE id=?').bind(id).first();
  if(existing?.attempts>=8)return false;
  await env.DB.prepare('INSERT INTO login_limits(id,attempts,expires_at) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET attempts=attempts+1 WHERE attempts<8').bind(id,(slot+1)*600000).run();
  if(!existing)await env.DB.prepare('DELETE FROM login_limits WHERE expires_at<?').bind(now).run();
  return true;
}
async function login(request,url,env,role){
  if(request.method==='GET')return html(loginForm(role));
  if(request.method!=='POST')throw new HttpError(405,'Method not allowed');
  checkOrigin(request,url);
  if(!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))throw new HttpError(415,'Unsupported format');
  if(!await rateLimit(request,env))return html(loginForm(role,'Try again in a few minutes.'),429,{'Retry-After':'600'});
  const candidate=new URLSearchParams(await body(request,1024)).get('secret');
  const secret=role==='owner'?env.OWNER_PASSWORD:env.REPLY_KEY;
  if(!await credentialMatches(secret,candidate))return html(loginForm(role,'Sign-in failed.'),401);
  const value=`${role}.${Math.floor(Date.now()/1000)+lifetime}.${crypto.randomUUID()}`;
  return redirect('/app',{'Set-Cookie':cookie(`${value}.${await mac(secret,`session/${value}`)}`,lifetime)});
}
const toMessage = ({id,room,role,client_id,text,created_at,file_name,file_size})=>({id,room,role,clientId:client_id,text:text===emptyAttachmentText&&file_name?'':text,createdAt:new Date(created_at).toISOString(),file:file_name?{name:file_name,size:file_size,url:`/api/rooms/${room}/files/${id}`}:null});
function decodeAttachment(data){
  if(data===undefined||data===null)return null;
  if(typeof data?.name!=='string'||data.name.length<1||data.name.length>160||/[\x00-\x1F\x7F/\\]/.test(data.name))throw new HttpError(400,'Invalid filename');
  if(typeof data.base64!=='string'||data.base64.length>Math.ceil(attachmentLimit/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(data.base64)||data.base64.length%4)throw new HttpError(413,'File limit: 256 KiB');
  let fileBytes;try{fileBytes=Uint8Array.from(atob(data.base64),c=>c.charCodeAt(0));}catch{throw new HttpError(400,'Invalid file');}
  if(!fileBytes.byteLength||fileBytes.byteLength>attachmentLimit)throw new HttpError(413,'File limit: 256 KiB');
  return {name:data.name,b64:data.base64,fileBytes};
}
async function liveEmulator(){
  try{const response=await fetch(new URL('state',emulatorHome), {redirect:'error',cache:'no-store',signal:AbortSignal.timeout(2500)});if(!response.ok)return null;
    const state=await response.json();const expiry=Date.parse(state.expires_at);const heartbeat=Date.parse(state.heartbeat);
    if(state.status!=='live'||typeof state.started_at!=='string'||!state.started_at||!Number.isFinite(expiry)||expiry<=Date.now()||!Number.isFinite(heartbeat)||heartbeat<Date.now()-120000)return null;
    return {url:emulatorHome,expiresAt:new Date(expiry).toISOString(),sessionStamp:state.started_at};
  }catch{return null;}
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
    if(!validSecret(env.OWNER_PASSWORD)||!validSecret(env.REPLY_KEY)||!env.DB)return json({error:'Not configured'},503);
    if(url.pathname==='/')return redirect('/app');
    if(url.pathname==='/login')return await login(request,url,env,'owner');
    if(url.pathname==='/relay')return await login(request,url,env,'assistant');
    if(url.pathname==='/logout'&&request.method==='POST'){checkOrigin(request,url);return redirect('/login',{'Set-Cookie':cookie('',0)});}
    const role=await actor(request,env);
    if(url.pathname==='/app'&&request.method==='GET')return role?await app(env,url.origin):redirect('/login');
    if(url.pathname.startsWith('/api/')){if(!role)throw new HttpError(401,'Sign-in required');return await api(request,url,env,role);}
    throw new HttpError(404,'Not found');
  }catch(error){if(error instanceof HttpError)return json({error:error.message},error.status);return json({error:'Workspace unavailable'},503);}
}};
