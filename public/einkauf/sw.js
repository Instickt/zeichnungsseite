const cacheName='einkauf-v1';
const files=['./','app.js','tasche.svg','korb.svg','app.webmanifest'].map(p=>new URL(p,self.registration.scope).href);
self.oninstall=e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(files)));
self.onfetch=e=>{
 if(files.includes(e.request.url)) e.respondWith(fetch(e.request).catch(()=>caches.open(cacheName).then(c=>c.match(e.request))));
};
