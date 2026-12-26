const CACHE = 'chalk-shell-08';
const ROOT = new URL('./',self.registration.scope).href;
const shell = ['','manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable.png','favicon.ico','favicon-32.png','apple-touch-icon.png','fonts/caveat-latin.woff2','fonts/shantell-latin.woff2','fonts/marhey-arabic.woff2','fonts/caveat-latin-ext.woff2','fonts/shantell-latin-ext.woff2','fonts/marhey-latin.woff2'];
self.addEventListener('install', event => event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);await cache.addAll(shell.map(path=>new URL(path,ROOT).href));await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async()=>{
  for(const key of await caches.keys()){if(key.startsWith('chalk-shell-')&&key!==CACHE)await caches.delete(key);}await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url),root=new URL(ROOT);
  if(request.method!=='GET'||url.origin!==root.origin||!url.pathname.startsWith(root.pathname))return;
  if(request.mode==='navigate'&&url.pathname===root.pathname){
    event.respondWith((async()=>{try{const response=await fetch(request,{cache:'no-store'});if(response.ok){const cache=await caches.open(CACHE);await cache.put(ROOT,response.clone());}return response;}catch{return (await caches.match(ROOT))||Response.error();}})());return;
  }
  if(!shell.slice(1).some(path=>new URL(path,ROOT).pathname===url.pathname))return;
  event.respondWith((async()=>{const previous=await caches.match(request);return previous||fetch(request);})());
});
