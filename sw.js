// Keeps a copy of SCF on the phone so it opens with no internet. The newest version always wins when online.
const APP='scf-app',DATA='scf-products',FONT='scf-fonts',KEEP=80;
const own=u=>u.origin===location.origin;
const SHELL=['./','engine.js','app.js','lists.js','swaps.js','logic.js','extras.js','screens.js','nav.js','data/ingredients.json','icon.png','manifest.json'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(APP).then(c=>Promise.all(SHELL.map(f=>fetch(f,{cache:'no-cache'}).then(r=>r.ok&&c.put(new URL(f,location).href,r)).catch(()=>{})))))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
const late=ms=>new Promise((_,no)=>setTimeout(()=>no(Error('slow')),ms));
async function fresh(req,key,name,wait){
  const c=await caches.open(name),net=fetch(req).then(async r=>{if(r.ok){await c.put(key,r.clone());if(name===DATA){const k=await c.keys();for(const x of k.slice(0,Math.max(0,k.length-KEEP)))await c.delete(x)}}return r});
  try{return await(wait?Promise.race([net,late(wait)]):net)}catch(err){net.catch(()=>{});return await c.match(key)||net}
}
self.addEventListener('fetch',e=>{
  const q=e.request,u=new URL(q.url);if(q.method!=='GET')return;
  if(q.mode==='navigate'&&own(u)){const home=new URL('./',location).href;if(u.origin+u.pathname===home||u.pathname.endsWith('/index.html'))e.respondWith(fresh(new Request(home,{cache:'no-cache'}),home,APP,6000))}
  // A new version number means a new file, so an old copy is only used when there is no internet.
  else if(own(u))e.respondWith(fresh(q,u.origin+u.pathname,APP));
  else if(/^world\.open\w+facts\.org$/.test(u.hostname)&&u.pathname.startsWith('/api/v2/product/'))e.respondWith(fresh(q,q.url,DATA));
  else if(/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname))e.respondWith(caches.open(FONT).then(async c=>await c.match(q.url)||fetch(q).then(r=>{if(r.ok||r.type==='opaque')c.put(q.url,r.clone());return r})));
});
