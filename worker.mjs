const rooms = [{key:'board',title:'The board'},{key:'design',title:'Design notes'},{key:'build',title:'Build notes'}];
const safeHeaders = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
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
function html(value,status=200,extra={},app=false){return new Response(value,{status,headers:{...safeHeaders,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':`default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; ${app?"script-src 'unsafe-inline'; connect-src 'self';":""}`,...extra}});}
function redirect(location,extra={}){return new Response(null,{status:303,headers:{...safeHeaders,location,...extra}});}
const cookie = (value,duration) => `${cookieName}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${duration}`;
const hex = (buf) => Array.from(new Uint8Array(buf), n=>n.toString(16).padStart(2,'0')).join('');
const bytes = (value) => Uint8Array.from(value.match(/.{2}/g)||[],s=>parseInt(s,16));
async function key(secret,usage){return crypto.subtle.importKey('raw',encode.encode(`chalk/v1/${secret}`),{name:'HMAC',hash:'SHA-256'},false,usage);}
async function mac(secret,text){return hex(await crypto.subtle.sign('HMAC',await key(secret,['sign']),encode.encode(text)));}
async function verify(secret,signature,text){return /^[a-f0-9]{64}$/.test(signature)&&crypto.subtle.verify('HMAC',await key(secret,['verify']),bytes(signature),encode.encode(text));}
const iterations=100000;
const b64=(buffer)=>btoa(String.fromCharCode(...new Uint8Array(buffer)));
async function slowHash(secret,saltBytes,rounds=iterations){
  const material=await crypto.subtle.importKey('raw',encode.encode(secret),'PBKDF2',false,['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:saltBytes,iterations:rounds},material,256));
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
    const derived=await slowHash(presented,stored.salt,stored.iterations);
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
async function keyHash(env,token){return mac(env.REPLY_KEY,`key/${token}`);}
async function bootstrapKeys(env){
  const row=await env.DB.prepare('SELECT COUNT(*) AS n FROM api_keys').first();
  if(row?.n>0)return;
  await env.DB.prepare('INSERT INTO api_keys(id,label,key_hash,role,created_at,revoked) VALUES(?,?,?,?,?,0)').bind(crypto.randomUUID(),'reply key',await keyHash(env,env.REPLY_KEY),'assistant',Date.now()).run();
}
async function actor(request,env){
  const bearer=request.headers.get('authorization');
  if(bearer){
    const token=bearer.startsWith('Bearer ')?bearer.slice(7):'';
    if(!validSecret(token))return null;
    const row=await env.DB.prepare('SELECT role FROM api_keys WHERE key_hash=? AND revoked=0').bind(await keyHash(env,token)).first();
    return row?.role==='assistant'||row?.role==='owner'?row.role:null;
  }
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
const publicOrigins = ['https://abdullah4xx.github.io','https://chalk.cc.cd','https://www.chalk.cc.cd'];
const privateHost = 'https://chalk.cc.cd';
function allowedOrigins(env,url){
  const list = new Set([url.origin, ...publicOrigins]);
  for (const extra of String(env?.ALLOWED_ORIGINS || '').split(',')) { const value = extra.trim().replace(/\/$/, ''); if (value) list.add(value); }
  return list;
}
function checkOrigin(request,url,env,{allowBearer=false,allowPublic=false}={}){
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  const allowed = allowPublic ? allowedOrigins(env,url) : new Set([url.origin]);
  if (origin && origin !== 'null' && allowed.has(origin)) return;
  if ((!origin || origin === 'null') && site === 'same-origin') return;
  if (!origin && allowBearer && request.headers.has('authorization') && !site) return;
  throw new HttpError(403,'Origin not allowed');
}
async function rateLimit(request,env,scope,id,limit,windowMs){
  const now=Date.now();
  const key=await mac(env.REPLY_KEY,`limit/${scope}/${id}/${Math.floor(now/windowMs)}`);
  const row=await env.DB.prepare('SELECT attempts FROM login_limits WHERE id=?').bind(key).first();
  if(row?.attempts>=limit)return false;
  await env.DB.prepare('INSERT INTO login_limits(id,attempts,expires_at) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET attempts=attempts+1 WHERE attempts<?').bind(key,now+windowMs*2,limit).run();
  if(!row)await env.DB.prepare('DELETE FROM login_limits WHERE expires_at<?').bind(now).run();
  return true;
}
const rpId='chalk.cc.cd';
const rpName='Chalk';
const passkeyOrigins=new Set(['https://chalk.cc.cd','https://www.chalk.cc.cd']);
const b64url=(value)=>btoa(String.fromCharCode(...new Uint8Array(value))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
function fromB64url(value){
  if(typeof value!=='string'||!value||value.length>4096||!/^[A-Za-z0-9_-]+$/.test(value))throw new HttpError(400,'Invalid passkey data');
  try{return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));}catch{throw new HttpError(400,'Invalid passkey data');}
}
async function readJSON(request,limit){
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json')throw new HttpError(415,'Unsupported format');
  const text=await body(request,limit);
  try{return JSON.parse(text);}catch{throw new HttpError(400,'Invalid request');}
}
function cborValue(buf,state){
  const length=(info)=>{
    if(info<24)return info;
    if(info===24)return buf[state.pos++];
    if(info===25){const value=(buf[state.pos]<<8)|buf[state.pos+1];state.pos+=2;return value;}
    if(info===26){const value=((buf[state.pos]<<24)|(buf[state.pos+1]<<16)|(buf[state.pos+2]<<8)|buf[state.pos+3])>>>0;state.pos+=4;return value;}
    if(info===27){let value=0;for(let i=0;i<8;i++)value=value*256+buf[state.pos++];return value;}
    throw new HttpError(400,'Invalid attestation');
  };
  const read=()=>{
    if(state.pos>=buf.length)throw new HttpError(400,'Invalid attestation');
    const head=buf[state.pos++],major=head>>5,info=head&31;
    if(major===0)return length(info);
    if(major===1)return -1-length(info);
    if(major===2||major===3){const size=length(info);if(state.pos+size>buf.length)throw new HttpError(400,'Invalid attestation');const slice=buf.subarray(state.pos,state.pos+size);state.pos+=size;return major===2?slice:new TextDecoder().decode(slice);}
    if(major===4){const size=length(info);const out=[];for(let i=0;i<size;i++)out.push(read());return out;}
    if(major===5){const size=length(info);const out=new Map();for(let i=0;i<size;i++){const item=read();out.set(item,read());}return out;}
    if(major===6){length(info);return read();}
    if(info===20)return false;
    if(info===21)return true;
    return null;
  };
  return read();
}
function coseKey(cose){
  const kty=cose.get(1);
  if(kty===2&&cose.get(-1)===1)return {alg:'ES256',jwk:{kty:'EC',crv:'P-256',x:b64url(cose.get(-2)),y:b64url(cose.get(-3)),ext:true}};
  if(kty===3)return {alg:'RS256',jwk:{kty:'RSA',n:b64url(cose.get(-1)),e:b64url(cose.get(-2)),ext:true}};
  throw new HttpError(400,'That key type is not supported');
}
function importPasskey(jwk,alg){
  return alg==='ES256'
    ? crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
    : crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
}
function checkSignature(alg,key,signature,signed){
  return alg==='ES256'
    ? crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,signature,signed)
    : crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,signature,signed);
}
let passkeyReady=false;
async function ensurePasskeys(env){
  if(passkeyReady)return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS passkeys(id TEXT PRIMARY KEY, role TEXT NOT NULL, credential_id TEXT NOT NULL UNIQUE, public_key TEXT NOT NULL, alg TEXT NOT NULL, sign_count INTEGER NOT NULL DEFAULT 0, transports TEXT, created_at INTEGER NOT NULL, last_used_at INTEGER)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS passkey_challenges(id TEXT PRIMARY KEY, kind TEXT NOT NULL, role TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)').run();
  passkeyReady=true;
}
async function newChallenge(env,kind){
  const id=b64url(crypto.getRandomValues(new Uint8Array(32)));
  const now=Date.now();
  await env.DB.prepare('DELETE FROM passkey_challenges WHERE expires_at<?').bind(now).run();
  await env.DB.prepare('INSERT INTO passkey_challenges(id,kind,role,created_at,expires_at) VALUES(?,?,?,?,?)').bind(id,kind,'owner',now,now+300000).run();
  return id;
}
async function takeChallenge(env,id,kind){
  if(typeof id!=='string'||!id||id.length>200)throw new HttpError(400,'Challenge required');
  const row=await env.DB.prepare('SELECT kind,expires_at FROM passkey_challenges WHERE id=?').bind(id).first();
  if(!row)throw new HttpError(400,'That challenge has expired. Try again.');
  await env.DB.prepare('DELETE FROM passkey_challenges WHERE id=?').bind(id).run();
  if(row.kind!==kind||row.expires_at<=Date.now())throw new HttpError(400,'That challenge has expired. Try again.');
}
function readClientData(bytesIn,type){
  let data;
  try{data=JSON.parse(new TextDecoder().decode(bytesIn));}catch{throw new HttpError(400,'Invalid client data');}
  if(data?.type!==type)throw new HttpError(400,'Wrong ceremony');
  if(typeof data.challenge!=='string')throw new HttpError(400,'Missing challenge');
  if(data.crossOrigin)throw new HttpError(400,'Cross-origin sign-in is not allowed');
  if(!passkeyOrigins.has(data.origin))throw new HttpError(400,'Passkeys work on chalk.cc.cd');
  return data;
}
async function checkRpId(rpIdHash){
  const expected=new Uint8Array(await crypto.subtle.digest('SHA-256',encode.encode(rpId)));
  if(rpIdHash.length!==32)throw new HttpError(400,'Wrong relying party');
  let diff=0;for(let i=0;i<32;i++)diff|=rpIdHash[i]^expected[i];
  if(diff)throw new HttpError(400,'Wrong relying party');
}
function authDataParts(authData){
  if(!(authData instanceof Uint8Array)||authData.length<37)throw new HttpError(400,'Invalid authenticator data');
  const flags=authData[32];
  const signCount=((authData[33]<<24)|(authData[34]<<16)|(authData[35]<<8)|authData[36])>>>0;
  return {rpIdHash:authData.subarray(0,32),flags,signCount,rest:authData.subarray(37)};
}
async function ownerUserHandle(env){return b64url(bytes(await mac(env.REPLY_KEY,'passkey-user/owner')).slice(0,16));}
async function passkeyLogin(request,url,env){
  if(request.method!=='POST')throw new HttpError(405,'Method not allowed');
  checkOrigin(request,url,env);
  await ensurePasskeys(env);
  const ip=request.headers.get('cf-connecting-ip')||'unknown';
  if(!await rateLimit(request,env,'passkey',ip,30,600000))throw new HttpError(429,'Too many attempts. Try again later.');
  if(url.pathname==='/api/passkey/login/options'){
    const rows=await env.DB.prepare('SELECT credential_id,transports FROM passkeys WHERE role=?').bind('owner').all();
    if(!rows.results.length)throw new HttpError(409,'No passkey yet. Sign in with the password, then add one in Settings.');
    return json({publicKey:{challenge:await newChallenge(env,'login'),rpId,timeout:120000,userVerification:'preferred',allowCredentials:rows.results.map(row=>({type:'public-key',id:row.credential_id,transports:String(row.transports||'').split(',').filter(Boolean)}))}});
  }
  const payload=await readJSON(request,64000);
  const rawId=fromB64url(payload?.rawId);
  const clientDataJSON=fromB64url(payload?.response?.clientDataJSON);
  const authData=fromB64url(payload?.response?.authenticatorData);
  const signature=fromB64url(payload?.response?.signature);
  const data=readClientData(clientDataJSON,'webauthn.get');
  await takeChallenge(env,data.challenge,'login');
  const row=await env.DB.prepare('SELECT id,public_key,alg,sign_count FROM passkeys WHERE credential_id=?').bind(b64url(rawId)).first();
  if(!row)throw new HttpError(401,'That passkey is not registered');
  const {rpIdHash,flags,signCount}=authDataParts(authData);
  await checkRpId(rpIdHash);
  if(!(flags&1))throw new HttpError(400,'The authenticator did not verify the user');
  const clientHash=new Uint8Array(await crypto.subtle.digest('SHA-256',clientDataJSON));
  const signed=new Uint8Array(authData.length+clientHash.length);
  signed.set(authData);signed.set(clientHash,authData.length);
  const key=await importPasskey(JSON.parse(row.public_key),row.alg);
  if(!await checkSignature(row.alg,key,signature,signed))throw new HttpError(401,'That passkey did not verify');
  if(row.sign_count>0&&signCount>0&&signCount<=row.sign_count)throw new HttpError(401,'That passkey looks copied');
  await env.DB.prepare('UPDATE passkeys SET sign_count=?,last_used_at=? WHERE id=?').bind(signCount,Date.now(),row.id).run();
  const token=await newSession(env,'owner');
  return new Response(JSON.stringify({ok:true}),{status:200,headers:{...safeHeaders,'Content-Type':'application/json; charset=utf-8','Set-Cookie':cookie(token,lifetime)}});
}
function loginForm(role,error='',nonce=''){
  const isOwner=role==='owner';const route=isOwner?'/login':'/relay';
  return `<!doctype html><html lang="en" data-theme="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Chalk</title><link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"><style>
    @font-face{font-family:"Chalk Drawn";font-style:normal;font-weight:400 700;font-display:swap;src:url(/fonts/caveat-latin.woff2) format("woff2")}
  @font-face{font-family:"Chalk Drawn";font-style:normal;font-weight:400 700;font-display:swap;src:url(/fonts/caveat-latin-ext.woff2) format("woff2");unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF}
  @font-face{font-family:"Chalk Run";font-style:normal;font-weight:300 800;font-display:swap;src:url(/fonts/shantell-latin.woff2) format("woff2")}
  @font-face{font-family:"Chalk Run";font-style:normal;font-weight:300 800;font-display:swap;src:url(/fonts/shantell-latin-ext.woff2) format("woff2");unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF}
  @font-face{font-family:"Chalk Arabic";font-style:normal;font-weight:300 700;font-display:swap;src:url(/fonts/marhey-arabic.woff2) format("woff2");unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC}
  @font-face{font-family:"Chalk Arabic";font-style:normal;font-weight:300 700;font-display:swap;src:url(/fonts/marhey-latin.woff2) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
  :root{color-scheme:dark;--paper:#181818;--ink:#efefef;--muted:#9a9a9a;--line:rgba(239,239,239,.35)}
  html,body{margin:0;height:100%}
  body{background:var(--paper);background-image:radial-gradient(rgba(255,255,255,.07) 1px,transparent 1px);background-size:16px 16px;color:var(--ink);font-family:"Chalk Run","Chalk Arabic",sans-serif;display:grid;place-items:center;padding:24px}
  main{width:min(100%,22rem);display:grid;gap:20px;min-width:0}
  main>*{min-width:0}
  .field,.field-row,.box{min-width:0}
  h1{margin:0;font-family:"Chalk Drawn","Chalk Arabic",cursive;font-size:3rem;line-height:1;letter-spacing:-.02em}
  .label{display:block;font-family:"Chalk Run","Chalk Arabic",sans-serif;font-size:.68rem;letter-spacing:.16em;text-transform:uppercase;color:var(--muted);font-weight:650}
  form{display:grid;gap:12px}
  .field{position:relative;padding:0}
  .field-row{position:relative;display:flex;align-items:center;gap:8px;padding:0 10px 0 14px}
  .field svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
  input{position:relative;flex:1;min-width:0;box-sizing:border-box;background:transparent;border:0;outline:none;color:var(--ink);font:1.05rem/1.35 "Chalk Run","Chalk Arabic",sans-serif;padding:14px 0;caret-color:var(--ink)}
  input:focus-visible+.focus{opacity:1}
  button{position:relative;background:transparent;border:0;color:var(--ink);font:600 .8rem "Chalk Run","Chalk Arabic",sans-serif;letter-spacing:.14em;text-transform:uppercase;padding:12px 18px;cursor:pointer}
  .box{position:relative}
  .box svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
  .box span{position:relative;display:block;text-align:center;padding:12px 18px}
  .reveal{position:relative;flex:none;width:30px;height:30px;padding:0;display:block;color:var(--muted);background:transparent;border:0;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.reveal:hover,.reveal:focus-visible{color:var(--ink)}
.reveal svg{position:absolute;left:50%;top:50%;width:20px;height:13px;transform:translate(-50%,-50%);overflow:visible}
  .reveal path{fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}
.reveal .slash{opacity:1;transition:opacity .12s}
.reveal[aria-pressed="true"] .slash{opacity:0}
.error{color:#ffd7d7;font-family:"Chalk Run","Chalk Arabic",sans-serif;font-size:.85rem;margin:0}
  </style><main>
  <h1>Chalk</h1>
  <form action="${route}" method="post">
    <label class="label" id="field-label" for="secret">${isOwner?'Workspace password':'Reply key'}</label>
    <div class="field"><svg class="frame" viewBox="0 0 320 56" preserveAspectRatio="none" aria-hidden="true"><path d="M3 6 C60 2 120 9 180 5 C240 2 300 8 317 5 C319 20 316 38 318 51 C250 54 180 49 110 53 C60 55 20 50 3 52 C1 36 4 20 3 6 Z" fill="none" stroke="var(--line)" stroke-width="1.4"/></svg><div class="field-row"><input id="secret" name="secret" type="password" autofocus required autocomplete="current-password" maxlength="200" aria-labelledby="field-label"/><button type="button" class="reveal" id="reveal" aria-controls="secret" aria-pressed="false" aria-label="Show password"><svg viewBox="0 0 22 14" aria-hidden="true" focusable="false"><path d="M1.3 7.5c2.2-3.6 4.7-5.4 7.4-5.5 2.8-.1 5.5 1.7 8 5.3"/><path d="M16.6 7.3c-2.3 3.6-4.8 5.4-7.6 5.5-2.7.1-5.4-1.6-7.8-5.2"/><path d="M8.7 4.8c1.4 0 2.6 1.1 2.6 2.5s-1.2 2.5-2.6 2.5S6.1 8.7 6.1 7.3s1.2-2.5 2.6-2.5Z"/><path class="slash" d="M1.7 12.8 15.7 1.6"/></svg></button></div></div>
    <div class="box"><svg viewBox="0 0 320 46" preserveAspectRatio="none" aria-hidden="true"><path d="M4 5 C90 1 210 8 316 4 C318 16 315 30 317 41 C220 45 100 40 4 43 C2 30 5 16 4 5 Z" fill="none" stroke="var(--line)" stroke-width="1.4"/></svg><button type="submit"><span>Sign in</span></button></div>
    ${error?`<p class="error" role="alert">${error}</p>`:''}
  </form>
  ${isOwner?`<div class="box passkey-box"><svg viewBox="0 0 320 46" preserveAspectRatio="none" aria-hidden="true"><path d="M4 5 C90 1 210 8 316 4 C318 16 315 30 317 41 C220 45 100 40 4 43 C2 30 5 16 4 5 Z" fill="none" stroke="var(--line)" stroke-width="1.4"/></svg><button type="button" id="passkey"><span>Sign in with a passkey</span></button></div>
  <p class="error passkey-note" id="passkey-note" role="status" hidden></p>`:''}
      <script nonce="${nonce}">
  (() => {
    const field = document.getElementById('secret');
    const toggle = document.getElementById('reveal');
    const form = field && field.form;
    if (!field || !toggle || !form) return;
    toggle.addEventListener('click', (event) => {
      event.preventDefault();
      const shown = field.type === 'text';
      const start = field.selectionStart;
      const end = field.selectionEnd;
      field.type = shown ? 'password' : 'text';
      toggle.setAttribute('aria-pressed', String(!shown));
      toggle.setAttribute('aria-label', shown ? 'Show password' : 'Hide password');
      field.focus({ preventScroll: true });
      if (start !== null) { try { field.setSelectionRange(start, end); } catch (error) {} }
    });
    form.addEventListener('submit', () => {
      const submit = form.querySelector('button[type="submit"]');
      if (submit) { submit.disabled = true; submit.setAttribute('aria-disabled', 'true'); }
    });
  })();
  (() => {
    const passkey = document.getElementById('passkey');
    const note = document.getElementById('passkey-note');
    if (!passkey || !note) return;
    const say = (message) => { note.textContent = message || ''; note.hidden = !message; };
    const b64u = (buffer) => { let text = ''; for (const byte of new Uint8Array(buffer)) text += String.fromCharCode(byte); return btoa(text).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, ''); };
    const unb64u = (value) => Uint8Array.from(atob(String(value).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const supported = !!(window.PublicKeyCredential && navigator.credentials && typeof navigator.credentials.get === 'function');
    if (!supported) {
      passkey.disabled = true;
      passkey.setAttribute('aria-disabled', 'true');
      say('This browser cannot use passkeys.');
      return;
    }
    passkey.addEventListener('click', async () => {
      say('');
      passkey.disabled = true;
      try {
        const optionsResponse = await fetch('/api/passkey/login/options', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
        const options = await optionsResponse.json();
        if (!optionsResponse.ok) { say(options.error || 'Passkeys are not available.'); return; }
        const publicKey = Object.assign({}, options.publicKey, { challenge: unb64u(options.publicKey.challenge) });
        publicKey.allowCredentials = (options.publicKey.allowCredentials || []).map((entry) => Object.assign({}, entry, { id: unb64u(entry.id) }));
        const assertion = await navigator.credentials.get({ publicKey });
        const response = assertion.response;
        const verify = await fetch('/api/passkey/login/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: assertion.id, rawId: b64u(assertion.rawId), type: assertion.type, response: { clientDataJSON: b64u(response.clientDataJSON), authenticatorData: b64u(response.authenticatorData), signature: b64u(response.signature), userHandle: response.userHandle ? b64u(response.userHandle) : null } }) });
        const result = await verify.json();
        if (verify.ok && result.ok) { location.assign('/app'); return; }
        say(result.error || 'That passkey did not sign in.');
      } catch (error) {
        const name = error && error.name;
        say(name === 'NotAllowedError' ? 'No passkey answered. Try again, or use the password.' : name === 'SecurityError' ? 'Passkeys need chalk.cc.cd.' : 'Passkeys are not available in this browser.');
      } finally {
        passkey.disabled = false;
      }
    });
  })();
  </script>
  </main></html>`;
}
const loginCsp=nonce=>`default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; script-src 'nonce-${nonce}'`;
async function login(request,url,env,role){
  if(request.method==='GET'){const nonce=b64(crypto.getRandomValues(new Uint8Array(12)));return html(loginForm(role,'',nonce),200,{'Content-Security-Policy':loginCsp(nonce)});}
  if(request.method!=='POST')throw new HttpError(405,'Method not allowed');
  checkOrigin(request,url,env,{allowPublic:true});
  if(!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'))throw new HttpError(415,'Unsupported format');
  const ip=request.headers.get('cf-connecting-ip')||'unknown';
  if(!await rateLimit(request,env,'ip',ip,8,600000)||!await rateLimit(request,env,'account',role,10,900000))
    {const nonce=b64(crypto.getRandomValues(new Uint8Array(12)));return html(loginForm(role,'Too many attempts. Try again later.',nonce),429,{'Retry-After':'900','Content-Security-Policy':loginCsp(nonce)});}
  const candidate=new URLSearchParams(await body(request,1024)).get('secret');
  const ok=role==='owner'?await passwordMatches(env,candidate):await credentialMatches(env.REPLY_KEY,candidate);
  if(!ok){const nonce=b64(crypto.getRandomValues(new Uint8Array(12)));return html(loginForm(role,'That did not match.',nonce),401,{'Content-Security-Policy':loginCsp(nonce)});}
  const token=await newSession(env,role);
  return redirect('/app',{'Set-Cookie':cookie(token,lifetime)});
}
let subagentsReady=false;
async function ensureSubagents(env){
  if(subagentsReady)return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS subagents(id TEXT PRIMARY KEY, name TEXT NOT NULL, project TEXT NOT NULL, task TEXT NOT NULL, state TEXT NOT NULL, updated_at INTEGER NOT NULL, room TEXT)').run();
  try{await env.DB.prepare('ALTER TABLE subagents ADD COLUMN room TEXT').run();}catch{}
  try{await env.DB.prepare('ALTER TABLE subagents ADD COLUMN note TEXT').run();}catch{}
  try{await env.DB.prepare('ALTER TABLE subagents ADD COLUMN url TEXT').run();}catch{}
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS subagent_updates(id TEXT PRIMARY KEY, subagent_id TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL)').run();
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS subagent_outputs(id TEXT PRIMARY KEY, subagent_id TEXT NOT NULL, kind TEXT NOT NULL, label TEXT NOT NULL, url TEXT NOT NULL, created_at INTEGER NOT NULL)').run();
  subagentsReady=true;
}
const cleanText=(value,max)=>{if(typeof value!=='string')return '';return value.replace(/[\x00-\x1F\x7F]+/g,' ').trim().slice(0,max);};
const toSubagent=({id,name,project,task,state,updated_at,room,note,url})=>({id,name,project,task:note||task,note:note||null,url:url||null,state,room:room||null,updatedAt:new Date(updated_at).toISOString()});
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
async function notifyAgent(env,room,messageId,text){
  try{
    const payload=JSON.stringify({room,messageId,text,at:new Date().toISOString()});
    await fetch(env.AGENT_WEBHOOK,{method:'POST',headers:{'content-type':'application/json','x-chalk-signature':await mac(env.REPLY_KEY,payload)},body:payload,signal:AbortSignal.timeout(8000)});
  }catch{/* the room simply stays unanswered */}
}
const roomNames={board:'The board',design:'Design notes',build:'Build notes'};
const replyPrompt=(room)=>`You are the agent inside Chalk, a private chalk-drawn workspace, answering in the room called "${roomNames[room]||room}". Reply in the same language the person wrote in, usually Egyptian Arabic or English. Keep it short: one to three sentences, plain text, no headings, no lists, no emoji. You cannot browse and you have no tools here; if you do not know something, say so in one line instead of inventing it.`;
async function answerInRoom(env,room){
  if(!env.AI)return;
  const rows=await env.DB.prepare('SELECT role,text FROM messages WHERE room=? ORDER BY id DESC LIMIT 20').bind(room).all();
  const history=rows.results.slice().reverse();
  const messages=[{role:'system',content:replyPrompt(room)}];
  for(const item of history){
    const role=item.role==='owner'?'user':'assistant';
    const text=(item.text||'').trim();
    if(!text)continue;
    if(messages.length>1&&messages[messages.length-1].role===role)messages[messages.length-1].content+='\n'+text;
    else messages.push({role,content:text});
  }
  if(messages.length<2)return;
  const result=await env.AI.run(env.MODEL||'@cf/meta/llama-3.3-70b-instruct-fp8-fast',{messages,max_tokens:400});
  const text=String((result&&(result.response||result.result))||'').trim();
  if(!text)return;
  await env.DB.prepare('INSERT INTO messages(room,role,client_id,text,created_at,file_name,file_size,file_digest,file_data) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(room,role,client_id) DO NOTHING').bind(room,'assistant',crypto.randomUUID(),text.slice(0,4000),Date.now(),null,null,null,null).run();
}
async function api(request,url,env,role,ctx){
  if(url.pathname==='/api/passkeys'&&request.method==='GET'){
    if(role!=='owner')throw new HttpError(403,'Owner only');
    await ensurePasskeys(env);
    const rows=await env.DB.prepare('SELECT id,created_at,last_used_at FROM passkeys WHERE role=? ORDER BY created_at').bind('owner').all();
    return json({passkeys:rows.results.map((row,index)=>({id:row.id,label:`Passkey ${index+1}`,createdAt:new Date(row.created_at).toISOString(),lastUsedAt:row.last_used_at?new Date(row.last_used_at).toISOString():null}))});
  }
  const passkeyMatch=url.pathname.match(/^\/api\/passkeys\/([0-9a-f-]{36})$/);
  if(passkeyMatch&&request.method==='DELETE'){
    if(role!=='owner')throw new HttpError(403,'Owner only');
    checkOrigin(request,url,env);
    await ensurePasskeys(env);
    await env.DB.prepare('DELETE FROM passkeys WHERE id=?').bind(passkeyMatch[1]).run();
    return json({removed:true});
  }
  if(url.pathname==='/api/passkey/register/options'&&request.method==='POST'){
    if(role!=='owner')throw new HttpError(403,'Owner only');
    checkOrigin(request,url,env);
    await ensurePasskeys(env);
    const rows=await env.DB.prepare('SELECT credential_id,transports FROM passkeys WHERE role=?').bind('owner').all();
    return json({publicKey:{
      challenge:await newChallenge(env,'register'),
      rp:{id:rpId,name:rpName},
      user:{id:await ownerUserHandle(env),name:'abdullah',displayName:'Abdullah'},
      pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
      timeout:120000,
      attestation:'none',
      authenticatorSelection:{residentKey:'preferred',requireResidentKey:false,userVerification:'preferred'},
      excludeCredentials:rows.results.map(row=>({type:'public-key',id:row.credential_id,transports:String(row.transports||'').split(',').filter(Boolean)}))
    }});
  }
  if(url.pathname==='/api/passkey/register/verify'&&request.method==='POST'){
    if(role!=='owner')throw new HttpError(403,'Owner only');
    checkOrigin(request,url,env);
    await ensurePasskeys(env);
    const payload=await readJSON(request,64000);
    const clientDataJSON=fromB64url(payload?.response?.clientDataJSON);
    const attestation=fromB64url(payload?.response?.attestationObject);
    const data=readClientData(clientDataJSON,'webauthn.create');
    await takeChallenge(env,data.challenge,'register');
    const parsed=cborValue(attestation,{pos:0});
    const authData=parsed instanceof Map?parsed.get('authData'):null;
    if(!(authData instanceof Uint8Array))throw new HttpError(400,'Invalid attestation');
    const {rpIdHash,flags,signCount,rest}=authDataParts(authData);
    await checkRpId(rpIdHash);
    if(!(flags&1))throw new HttpError(400,'The authenticator did not verify the user');
    if(!(flags&0x40))throw new HttpError(400,'The authenticator sent no credential');
    if(rest.length<19)throw new HttpError(400,'Invalid credential');
    const idLength=(rest[16]<<8)|rest[17];
    if(idLength<16||idLength>1023||rest.length<18+idLength+1)throw new HttpError(400,'Invalid credential');
    const credentialId=rest.subarray(18,18+idLength);
    const cose=cborValue(rest.subarray(18+idLength),{pos:0});
    if(!(cose instanceof Map))throw new HttpError(400,'Invalid key');
    const {alg,jwk}=coseKey(cose);
    const transports=Array.isArray(payload?.response?.transports)?payload.response.transports.filter(item=>typeof item==='string'&&/^[a-z]{2,12}$/.test(item)).join(','):'';
    await env.DB.prepare('INSERT INTO passkeys(id,role,credential_id,public_key,alg,sign_count,transports,created_at,last_used_at) VALUES(?,?,?,?,?,?,?,?,NULL) ON CONFLICT(credential_id) DO UPDATE SET public_key=excluded.public_key,alg=excluded.alg,transports=excluded.transports,created_at=excluded.created_at').bind(crypto.randomUUID(),'owner',b64url(credentialId),JSON.stringify(jwk),alg,signCount,transports,Date.now()).run();
    const row=await env.DB.prepare('SELECT id,created_at FROM passkeys WHERE credential_id=?').bind(b64url(credentialId)).first();
    return json({passkey:{id:row.id,createdAt:new Date(row.created_at).toISOString()}},201);
  }
  if(url.pathname==='/api/keys'){
    if(role!=='owner')throw new HttpError(403,'Owner only');
    if(request.method==='GET'){const rows=await env.DB.prepare('SELECT id,label,role,created_at,revoked FROM api_keys ORDER BY created_at').all();return json({keys:rows.results.map(({id,label,role,created_at,revoked})=>({id,label,role,createdAt:new Date(created_at).toISOString(),revoked:!!revoked}))});}
    if(request.method==='POST'){
      checkOrigin(request,url,env);
      let bodyValue;try{bodyValue=JSON.parse(await body(request,512));}catch{throw new HttpError(400,'Invalid key');}
      const label=typeof bodyValue?.label==='string'?bodyValue.label.slice(0,60):'';
      if(!label)throw new HttpError(400,'Label required');
      const token=b64(crypto.getRandomValues(new Uint8Array(36))).replace(/[^A-Za-z0-9]/g,'').slice(0,48);
      const id=crypto.randomUUID();
      await env.DB.prepare('INSERT INTO api_keys(id,label,key_hash,role,created_at,revoked) VALUES(?,?,?,?,?,0)').bind(id,label,await keyHash(env,token),'assistant',Date.now()).run();
      return json({id,label,key:token},201);
    }
    throw new HttpError(405,'Method not allowed');
  }
  const keyMatch=url.pathname.match(/^\/api\/keys\/([0-9a-f-]{36})$/);
  if(keyMatch&&request.method==='DELETE'){
    if(role!=='owner')throw new HttpError(403,'Owner only');
    checkOrigin(request,url,env);
    await env.DB.prepare('UPDATE api_keys SET revoked=1 WHERE id=?').bind(keyMatch[1]).run();
    return json({revoked:true});
  }
  if(url.pathname==='/api/subagents'){
    await ensureSubagents(env);
    if(request.method==='GET'){
      const scope=url.searchParams.get('room');
      const base="SELECT id,name,project,task,state,updated_at,room,note,url FROM subagents WHERE (state IS NULL OR state<>'done')";
      const rows=scope
        ? await env.DB.prepare(`${base} AND (room IS NULL OR room='' OR room=?) ORDER BY updated_at DESC LIMIT 50`).bind(cleanText(scope,16)).all()
        : await env.DB.prepare(`${base} ORDER BY updated_at DESC LIMIT 50`).all();
      return json({subagents:rows.results.map(toSubagent),checkedAt:new Date().toISOString()});
    }
    if(request.method==='POST'){
      checkOrigin(request,url,env,{allowBearer:true});
      if(request.headers.get('content-type')?.split(';')[0]!=='application/json')throw new HttpError(415,'Unsupported format');
      let bodyValue;try{bodyValue=JSON.parse(await body(request,2048));}catch{throw new HttpError(400,'Invalid report');}
      const name=cleanText(bodyValue?.name,60),project=cleanText(bodyValue?.project,40),task=cleanText(bodyValue?.task,160);
      const state=bodyValue?.state==='idle'?'idle':'working';
      const reported=cleanText(bodyValue?.room,16).toLowerCase();
      const room=rooms.some(r=>r.key===reported)?reported:null;
      if(!name||!project)throw new HttpError(400,'Name and project required');
      const id=(`${project}-${name}`).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,64)||crypto.randomUUID();
      await env.DB.prepare('INSERT INTO subagents(id,name,project,task,state,updated_at,room) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,project=excluded.project,task=excluded.task,state=excluded.state,updated_at=excluded.updated_at,room=excluded.room').bind(id,name,project,task,state,Date.now(),room).run();
      const progress=cleanText(bodyValue?.progress,200);
      if(progress)await env.DB.prepare('INSERT INTO subagent_updates(id,subagent_id,text,created_at) VALUES(?,?,?,?)').bind(crypto.randomUUID(),id,progress,Date.now()).run();
      const output=bodyValue?.output;
      if(output&&typeof output.url==='string'&&/^https?:\/\/[^\s]+$/.test(output.url)&&output.url.length<=500){
        const label=cleanText(output.label,80);
        const kind=['page','repo','release','file','screenshot','other'].includes(output.kind)?output.kind:'other';
        if(label)await env.DB.prepare('INSERT INTO subagent_outputs(id,subagent_id,kind,label,url,created_at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),id,kind,label,output.url,Date.now()).run();
      }
      const row=await env.DB.prepare('SELECT id,name,project,task,state,updated_at,room FROM subagents WHERE id=?').bind(id).first();
      return json({subagent:toSubagent(row)},201);
    }
    throw new HttpError(405,'Method not allowed');
  }
  if(url.pathname==='/api/agents/beat'&&request.method==='POST'){
    await ensureSubagents(env);
    checkOrigin(request,url,env,{allowBearer:true});
    if(request.headers.get('content-type')?.split(';')[0]!=='application/json')throw new HttpError(415,'Unsupported format');
    let value;try{value=JSON.parse(await body(request,4096));}catch{throw new HttpError(400,'Invalid beat');}
    const name=cleanText(value?.name,60),project=cleanText(value?.project,40),rawId=cleanText(value?.id,64);
    if(!rawId||!name||!project)throw new HttpError(400,'id, name and project are required');
    const state=['working','idle','done'].includes(value?.state)?value.state:'working';
    const note=cleanText(value?.note,200);
    const link=typeof value?.url==='string'&&/^https?:\/\/[^\s]+$/.test(value.url)&&value.url.length<=500?value.url:null;
    const id=rawId.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,64)||'agent';
    const now=Date.now();
    await env.DB.prepare('INSERT INTO subagents(id,name,project,task,state,updated_at,note,url) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,project=excluded.project,state=excluded.state,updated_at=excluded.updated_at,note=excluded.note,url=excluded.url').bind(id,name,project,note,state,now,note,link).run();
    return json({agent:{id,name,project,state,note,url:link,lastSeen:new Date(now).toISOString()}});
  }
  if(url.pathname==='/api/agents'&&request.method==='GET'){
    await ensureSubagents(env);
    const dayAgo=Date.now()-24*60*60*1000;
    const list=(await env.DB.prepare("SELECT id,name,project,task,state,updated_at,room,note,url FROM subagents WHERE (state IS NULL OR state<>'done' OR updated_at>?) ORDER BY updated_at DESC LIMIT 100").bind(dayAgo).all()).results;
    let updates=[],outputs=[];
    if(list.length){
      const marks=list.map(()=>'?').join(',');
      const ids=list.map(row=>row.id);
      updates=(await env.DB.prepare(`SELECT subagent_id,text,created_at FROM subagent_updates WHERE subagent_id IN (${marks}) ORDER BY created_at DESC LIMIT 500`).bind(...ids).all()).results;
      outputs=(await env.DB.prepare(`SELECT subagent_id,kind,label,url,created_at FROM subagent_outputs WHERE subagent_id IN (${marks}) ORDER BY created_at DESC LIMIT 500`).bind(...ids).all()).results;
    }
    const now=Date.now();
    const byId=new Map();
    for(const row of list){
      const age=Math.max(0,now-row.updated_at);
      const running=row.state==='working'&&age<10*60000;
      byId.set(row.id,{id:row.id,name:row.name,project:row.project,room:row.room||null,task:row.note||row.task,note:row.note||null,url:row.url||null,state:row.state,updatedAt:new Date(row.updated_at).toISOString(),lastSeen:new Date(row.updated_at).toISOString(),secondsAgo:Math.round(age/1000),running,finished:row.state==='done'&&!running,quietMinutes:Math.round(age/60000),updates:[],outputs:[]});
    }
    for(const item of updates){const agent=byId.get(item.subagent_id);if(agent&&agent.updates.length<5)agent.updates.push({text:item.text,at:new Date(item.created_at).toISOString()});}
    for(const item of outputs){const agent=byId.get(item.subagent_id);if(agent&&agent.outputs.length<8)agent.outputs.push({kind:item.kind,label:item.label,url:item.url,at:new Date(item.created_at).toISOString()});}
    const projects=new Map();
    for(const agent of byId.values()){
      if(!projects.has(agent.project))projects.set(agent.project,{project:agent.project,agents:[],running:0,quiet:0,finished:0});
      const group=projects.get(agent.project);
      group.agents.push(agent);
      if(agent.running)group.running++;
      else if(agent.finished){group.quiet++;group.finished++;}
      else group.quiet++;
    }
    const grouped=[...projects.values()].map(group=>({...group,agents:group.agents.sort((a,b)=>(b.running?1:0)-(a.running?1:0)||Date.parse(b.updatedAt)-Date.parse(a.updatedAt))}));
    grouped.sort((a,b)=>b.running-a.running||Date.parse(b.agents[0]?.updatedAt||0)-Date.parse(a.agents[0]?.updatedAt||0));
    const all=[...byId.values()];
    return json({projects:grouped,totals:{agents:all.length,running:all.filter(agent=>agent.running).length,finished:all.filter(agent=>agent.finished).length},checkedAt:new Date().toISOString()});
  }
  const subMatch=url.pathname.match(/^\/api\/subagents\/([a-z0-9-]{1,64})$/);
  if(subMatch&&request.method==='DELETE'){
    await ensureSubagents(env);
    checkOrigin(request,url,env,{allowBearer:true});
    await env.DB.prepare('DELETE FROM subagents WHERE id=?').bind(subMatch[1]).run();
    return json({removed:true});
  }
  if(url.pathname==='/api/rooms'&&request.method==='GET'){
    const rows=await env.DB.prepare('SELECT room, COUNT(*) AS count, MAX(created_at) AS last FROM messages GROUP BY room').all();
    const meta=new Map(rows.results.map(r=>[r.room,{count:r.count,lastMessageAt:r.last?new Date(r.last).toISOString():null}]));
    return json({rooms:rooms.map(r=>({...r,...(meta.get(r.key)||{count:0,lastMessageAt:null})})),role,attachmentLimit});
  }
  const fileMatch=url.pathname.match(/^\/api\/rooms\/(board|design|build)\/files\/(\d{1,12})$/);
  if(fileMatch&&request.method==='GET'){
    const file=await env.DB.prepare('SELECT file_name,file_size,file_data FROM messages WHERE room=? AND id=?').bind(fileMatch[1],Number(fileMatch[2])).first();
    if(!file?.file_data)throw new HttpError(404,'File not found');
    const data=Uint8Array.from(atob(file.file_data),c=>c.charCodeAt(0));
    const name=encodeURIComponent(file.file_name).replace(/['()*]/g,c=>`%${c.charCodeAt(0).toString(16)}`);
    return new Response(data,{headers:{...safeHeaders,'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename*=UTF-8''${name}`,'Content-Security-Policy':"default-src 'none'; sandbox"}});
  }
  const messageMatch=url.pathname.match(/^\/api\/rooms\/(board|design|build)\/messages\/(\d{1,12})$/);
  if(messageMatch&&request.method==='DELETE'){
    if(role!=='owner')throw new HttpError(403,'Owner only');
    checkOrigin(request,url,env);
    const removed=await env.DB.prepare('DELETE FROM messages WHERE room=? AND id=?').bind(messageMatch[1],Number(messageMatch[2])).run();
    if(!removed.meta.changes)throw new HttpError(404,'Message not found');
    return json({removed:true});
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
    checkOrigin(request,url,env,{allowBearer:true});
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
  checkOrigin(request,url,env,{allowBearer:role==='assistant'});
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json')throw new HttpError(415,'Unsupported format');
  let parsed;try{parsed=JSON.parse(await body(request,386000));}catch(error){if(error instanceof HttpError)throw error;throw new HttpError(400,'Invalid message');}
  const {clientId,text,attachment}=parsed||{};
  const file=decodeAttachment(attachment);
  if(typeof clientId!=='string'||!uuid.test(clientId)||typeof text!=='string'||(!text.trim()&&!file)||text.length>4000||text.trim()===emptyAttachmentText)throw new HttpError(400,'Invalid message');
  const storedText=text.trim()||emptyAttachmentText;
  const digest=file?hex(await crypto.subtle.digest('SHA-256',file.fileBytes)):null;
  const write=await env.DB.prepare('INSERT INTO messages(room,role,client_id,text,created_at,file_name,file_size,file_digest,file_data) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(room,role,client_id) DO NOTHING').bind(room,role,clientId,storedText,Date.now(),file?.name??null,file?.fileBytes.byteLength??null,digest,file?.b64??null).run();
  const stored=await env.DB.prepare(`SELECT ${messageColumns} FROM messages WHERE room=? AND role=? AND client_id=?`).bind(room,role,clientId).first();
  if(!stored)throw new HttpError(503,'Could not store message');
  if(stored.text!==storedText||stored.file_name!==(file?.name??null)||stored.file_digest!==digest)throw new HttpError(409,'Already used');
  if(role==='owner'&&write.meta.changes&&ctx){
    if(env.AI)ctx.waitUntil(answerInRoom(env,room));
    else if(env.AGENT_WEBHOOK)ctx.waitUntil(notifyAgent(env,room,stored.id,storedText));
  }
  return json({message:toMessage(stored)},write.meta.changes?201:200);
}
async function app(env,origin){
  if(!env.ASSETS)throw new HttpError(503,'Workspace unavailable');
  const response=await env.ASSETS.fetch(new URL('/index.html',origin));
  if(!response.ok)throw new HttpError(503,'Workspace unavailable');
  return html(response.body,200,{},true);
}
export default {async fetch(request,env,ctx){
  const url=new URL(request.url);
  try{
    if((!parseHash(env.OWNER_PASSWORD_HASH)&&!validSecret(env.OWNER_PASSWORD))||!validSecret(env.REPLY_KEY)||!env.DB)return json({error:'Not configured'},503);
    await bootstrapKeys(env);
    const asset=/^\/(fonts\/[a-z0-9-]+\.woff2|favicon\.ico|favicon-(?:16|32)\.png|apple-touch-icon\.png|icon-(?:192|512|maskable)\.png|manifest\.webmanifest|sw\.js|assets\/[A-Za-z0-9._-]+)$/.exec(url.pathname);
    if(asset&&request.method==='GET'&&env.ASSETS){const served=await env.ASSETS.fetch(new URL(url.pathname,url.origin));if(served.ok)return served;}
    if(url.hostname.startsWith('www.')){
      if(url.pathname==='/app'||url.pathname==='/login'||url.pathname==='/relay')return redirect(privateHost+url.pathname);
      if(request.method==='GET')return await app(env,url);
    }
    if(url.pathname==='/')return redirect('/app');
    if(url.pathname==='/login')return await login(request,url,env,'owner');
    if(url.pathname==='/relay')return await login(request,url,env,'assistant');
    if(url.pathname==='/logout'&&request.method==='POST'){checkOrigin(request,url,env);const token=request.headers.get('cookie')?.split(/;\s*/).find(s=>s.startsWith(`${cookieName}=`))?.slice(cookieName.length+1);if(token)await env.DB.prepare('UPDATE sessions SET revoked=1 WHERE id=?').bind(await mac(env.REPLY_KEY,token)).run();return redirect('/login',{'Set-Cookie':cookie('',0)});}
    if(url.pathname==='/api/passkey/login/options'||url.pathname==='/api/passkey/login/verify')return await passkeyLogin(request,url,env);
    const role=await actor(request,env);
    if(url.pathname==='/app'&&request.method==='GET')return role?await app(env,url.origin):redirect('/login');
    if(url.pathname.startsWith('/api/')){if(!role)throw new HttpError(401,'Sign-in required');return await api(request,url,env,role,ctx);}
    throw new HttpError(404,'Not found');
  }catch(error){if(error instanceof HttpError)return json({error:error.message},error.status);return json({error:'Workspace unavailable'},503);}
}};
