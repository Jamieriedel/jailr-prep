/* WAVR offline: always the newest version when online, the last one when not. Only this app's own files. */
const C='wavr-2',F=['./','manifest.webmanifest','icon-192.png?v=2','icon-512.png?v=2']; // neues Logo: Nummer bei C und ?v= erhöhen (src/icons.mjs)
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>(x.startsWith('jailr-prep')||x.startsWith('wavr'))&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
/* Die App fragt nach einer neueren Version: Seite frisch holen, Kennung vergleichen, neue Seite merken, Bescheid geben. */
self.addEventListener('message',e=>{if(!e.data||e.data.q!=='neu')return;e.waitUntil((async()=>{try{const u=self.registration.scope,r=await fetch(u,{cache:'no-store',redirect:'error'});if(!r.ok)return;
  const m=(await r.clone().text()).match(/name="wavr-build" content="([^"]+)"/);if(!m||m[1]===e.data.build)return;await(await caches.open(C)).put(u,r);e.source.postMessage({neu:m[1]})}catch(x){}})())});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url),s=new URL(self.registration.scope);if(e.request.method!=='GET'||u.origin!==s.origin||!u.pathname.startsWith(s.pathname))return;
  const rel=u.pathname.slice(s.pathname.length)+(u.pathname.endsWith('.png')?u.search:''),page=rel===''||rel==='index.html';if(!page&&!F.includes(rel))return;const key=page?s.href:s.href+rel;
  e.respondWith((async()=>{const c=await caches.open(C);const net=fetch(e.request).then(r=>{if(r.ok&&r.type==='basic')c.put(key,r.clone());return r});
    if(!page)return(await c.match(key))||net;
    try{return await Promise.race([net,new Promise((_,n)=>setTimeout(()=>n(new Error('langsam')),4000))])}catch(x){const m=await c.match(key);if(m){net.catch(()=>{});return m}return net}})())});
