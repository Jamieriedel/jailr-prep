/* JAILR Prep offline. Jede Version hat ihren eigenen Cache (Name enthält die Build-Version aus build.py).
   Neue Version: wird im Hintergrund geladen und wartet, bis die Seite „Neu laden“ sagt (oder kein Tab mehr offen ist). Alte Caches werden beim Aktivieren gelöscht.
   Nur die eigenen Dateien der App, nichts von außen. */
const V='__BUILD__',C='jailr-prep-'+V,F=['./','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(u=>new Request(u,{cache:'reload'})))))});
self.addEventListener('message',e=>{const d=e.data||{};if(d.type==='skip')self.skipWaiting();else if(d.type==='version'&&e.ports[0])e.ports[0].postMessage(V)});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('jailr-prep')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url),s=new URL(self.registration.scope);if(e.request.method!=='GET'||u.origin!==s.origin||!u.pathname.startsWith(s.pathname))return;
  const rel=u.pathname.slice(s.pathname.length),page=rel===''||rel==='index.html';if(!page&&!F.includes(rel))return;const key=page?s.href:u.origin+u.pathname;
  e.respondWith((async()=>{const c=await caches.open(C);
    if(!page)return(await c.match(key))||fetch(e.request);
    // Seite: immer frisch vom Server (am HTTP-Cache vorbei), offline oder nach 4 s die Version aus diesem Cache
    const net=fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok&&r.type==='basic')c.put(key,r.clone());return r});
    try{return await Promise.race([net,new Promise((_,n)=>setTimeout(()=>n(new Error('langsam')),4000))])}catch(x){const m=await c.match(key);if(m){net.catch(()=>{});return m}return net}})())});
