const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const img=(u,t)=>`<span class="pic">${esc((t||'?').trim()[0]?.toUpperCase()||'?')}${/^https:\/\//.test(u||'')?`<img loading="lazy" alt="" src="${esc(u)}" onload="this.parentNode.classList.add('has')" onerror="this.remove()">`:''}</span>`;
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem('scf.'+k))??d}catch{return d}};
const store=(k,v)=>{try{localStorage.setItem('scf.'+k,JSON.stringify(v))}catch{}};
let kind=load('kind','food'),avoid=load('avoid',[]),recent=load('recent',[]),saved=load('saved',[]),country=load('country',''),run=0;
const HOST={food:'https://world.openfoodfacts.org',beauty:'https://world.openbeautyfacts.org'};
const FIELDS='code,product_name,product_name_en,brands,image_front_small_url,quantity,nutriscore_grade,nova_group,additives_tags,nutrient_levels,nutriments,ingredients_text,ingredients_text_en,allergens_tags,categories_tags,labels_tags';

// The newer search uses other field names; turn its results into the usual shape.
const SFIELDS=FIELDS+',categories,labels,additives';
const fromSearch=h=>({...h,kind:'food',categories_tags:h.categories||[],labels_tags:h.labels||[],additives_tags:h.additives||[]});
// The database can list E322 and its subtype E322i for one ingredient; count it once.
const additives=p=>{const a=p.additives_tags||[];return a.filter(x=>!a.some(y=>y!==x&&x.startsWith(y)&&/^[ivx]+$/.test(x.slice(y.length))))};
// ---------- scoring (our own, explained on every product) ----------
function score(p){
  const g={a:60,b:48,c:32,d:16,e:4}[p.nutriscore_grade];
  const n={1:25,2:20,3:12,4:0}[p.nova_group];
  // Without both, the score would mostly be a guess.
  if(g===undefined||n===undefined)return null;
  const parts=[['Nutrition grade '+p.nutriscore_grade.toUpperCase(),g,60]];
  parts.push(['Processing level '+p.nova_group+' of 4',n,25]);
  if(ingredients(p)){const c=additives(p).length;parts.push([c+(c===1?' additive':' additives'),c===0?15:c<3?10:c<6?5:0,15])}
  const got=parts.reduce((a,x)=>a+x[1],0),max=parts.reduce((a,x)=>a+x[2],0),raw=Math.round(got/max*100),capped=raw>49&&group1(p),v=capped?49:raw;
  return {v,parts,capped,word:v>=75?'Great':v>=50?'Good':v>=25?'Fair':'Low',cls:v>=75?'great':v>=50?'good':v>=25?'fair':'low'};
}
const ingredients=p=>p.ingredients_text_en||p.ingredients_text||'';
const title=p=>p.product_name_en||p.product_name||'Unnamed product';
const brand=p=>(Array.isArray(p.brands)?p.brands:[p.brands||'']).map(b=>b.replace(/^\w\w:/,'')).join(', ');
const tag=t=>t.replace(/^\w\w:/,'').replaceAll('-',' ');

// IARC groups say how strong the evidence is, not how big the risk is.
const group1=p=>notes(p).some(x=>x.includes('IARC Group 1:'));
function notes(p){
  const out=[],cats=(p.categories_tags||[]).join(' '),adds=(p.additives_tags||[]).map(t=>t.replace(/^en:/,''));
  const has=(...e)=>adds.some(a=>e.some(x=>a===x||new RegExp('^'+x+'(i+|iv|v)$').test(a)));
  const alcohol=+(p.nutriments?.alcohol_100g??0);
  if(/en:(alcoholic-beverages|beers|wines|spirits)\b/.test(cats)&&!/non-alcoholic|alcohol-free/.test(cats)||alcohol>1.2)out.push('Alcoholic drinks are in IARC Group 1: they can cause cancer in people. Drinking less lowers the risk.');
  const MEAT=/(?:^|[ :-])(sausages?|hams?|bacons?|salamis?|hot-dogs?|cured-meats?|prepared-meats|jerkys?|chorizos?|pepperonis?|prosciuttos?)(?=[ -]|$)/i,name=title(p);
  const veg=/meat-analogues|meat-alternatives|meat-substitutes|vegetarian-|vegan-|plant-based-meat/.test(cats)||(p.labels_tags||[]).some(t=>/^en:(vegan|vegetarian)$/.test(t))||/vegan|vegetarian|plant.based|veggie|meatless/i.test(name);
  // Use the name only when the database has no category at all.
  if(!veg&&MEAT.test(cats||name))out.push('Processed meat is in IARC Group 1: eating it is linked to bowel cancer. Risk rises with how much and how often.');
  if(has('e249','e250','e251','e252'))out.push('Contains nitrite or nitrate preservatives. IARC lists these as Group 2A (probably can cause cancer) when eaten in conditions that form certain compounds.');
  if(has('e951'))out.push('Contains aspartame, IARC Group 2B (possibly, limited evidence). A WHO expert group kept its daily limit at 40 mg per kg of body weight.');
  if(has('e320'))out.push('Contains BHA, IARC Group 2B (possibly), based mainly on animal studies.');
  if(has('e924'))out.push('Contains potassium bromate, IARC Group 2B (possibly). It is banned in food in the EU and UK.');
  return out;
}
const ALLERGENS='limonene,linalool,citral,citronellol,geraniol,eugenol,isoeugenol,coumarin,farnesol,cinnamal,cinnamyl alcohol,benzyl alcohol,benzyl salicylate,benzyl benzoate,benzyl cinnamate,hexyl cinnamal,hydroxycitronellal,anise alcohol,amyl cinnamal,amylcinnamyl alcohol'.split(',');
const word=(text,w)=>new RegExp('(^|[^\\p{L}])'+w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\p{L}])','iu').test(text);
const avoided=p=>{const t=ingredients(p)+' , '+(p.allergens_tags||[]).map(tag).join(' , ');return avoid.filter(w=>word(t,w)||word(t,w+'s')||word(t,w+'es'))};

// ---------- data ----------
const cache=new Map();
// Opened as a file: the live camera and the newer food search are not available.
const FILE=location.protocol==='file:';
// SCF.html carries a list of common products, so name search works when the database is busy.
const PACK=(window.SCF_PACK||[]).map(p=>({...p,kind:'food'}));
const stem=t=>t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g,'').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w=>w.length>3?w.replace(/s$/,''):w);
function inPack(q){
  const want=stem(q);if(!want.length)return [];
  return PACK.map(p=>{const n=stem(title(p)),all=[...n,...stem(brand(p))];if(!want.every(w=>all.some(x=>x.startsWith(w))))return null;return {p,s:want.filter(w=>n.includes(w)).length*10-n.length}}).filter(Boolean).sort((a,b)=>b.s-a.s).slice(0,30).map(x=>x.p);
}
async function get(url){
  // The database is often busy for a moment, so try up to three times.
  for(let i=0;;i++)try{return await once(url)}catch(e){if(i>1||!/busy/.test(e.message))throw e;await new Promise(r=>setTimeout(r,1500*(i+1)))}
}
async function once(url){
  if(cache.has(url))return cache.get(url);
  let r;try{r=await fetch(url)}catch{throw Error("Can't reach the product database. Check your connection and try again.")}
  if(r.status===404)return {};
  if(r.status===429)throw Error('Too many searches at once. Wait a minute, then try again.');
  if(!r.ok)throw Error('The product database is busy. Try again in a minute.');
  const j=await r.json().catch(()=>{throw Error('The product database is busy. Try again in a minute.')});
  cache.set(url,j);return j;
}
async function byCode(code,k){
  const j=await get(`${HOST[k]}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`);
  return j.product&&(j.product.product_name||j.product.product_name_en||j.product.ingredients_text)?{...j.product,code:j.product.code||code,kind:k}:null;
}
async function find(q,k){
  const local=FILE&&k==='food'?inPack(q):[];
  if(local.length>=6)return local;
  try{const a=await online(q,k),seen=new Set(local.map(p=>p.code));return [...local,...a.filter(p=>!seen.has(p.code))]}
  catch(e){if(local.length)return local;throw e}
}
async function online(q,k){
  // The newer food search matches names better. Fall back to the older one if it is down.
  if(k==='food'&&!FILE)try{
    const j=await get(`https://search.openfoodfacts.org/search?${new URLSearchParams({q,page_size:30,fields:SFIELDS})}`);
    if(j.hits)return j.hits.filter(p=>p.code&&title(p)!=='Unnamed product').map(fromSearch);
  }catch(e){if(/Too many/.test(e.message))throw e}
  const j=await get(`${HOST[k]}/cgi/search.pl?${new URLSearchParams({search_terms:q,search_simple:1,action:'process',json:1,page_size:30,fields:FIELDS})}`);
  return (j.products||[]).filter(p=>p.code&&title(p)!=='Unnamed product').map(p=>({...p,kind:k}));
}
const rank=p=>{const g='abcde'.indexOf(p.nutriscore_grade||'?');return g<0||!p.nova_group?null:g*10+p.nova_group};
async function better(p){
  const mine=rank(p),cats=(p.categories_tags||[]).filter(c=>/^en:[\w-]+$/.test(c)),grades='abcde'.slice(0,'abcde'.indexOf(p.nutriscore_grade)+1).split('').join(' OR ');
  if(mine===null||!cats.length)return [];
  let hits;
  if(FILE)hits=PACK;else{
  const near=cats.slice(-4).map(c=>`"${c}"`).join(' OR ');
  const q=`categories:(${near}) AND nutriscore_grade:(${grades})`+(country?` AND countries:"${country}"`:'');
  const j=await get(`https://search.openfoodfacts.org/search?${new URLSearchParams({q,sort_by:'-unique_scans_n',page_size:100,fields:SFIELDS})}`);
  hits=(j.hits||[]).map(fromSearch);}
  // Keep only products that share most categories, closest match first.
  const shared=x=>x.categories_tags.filter(c=>cats.includes(c)).length;
  const seen=new Set();
  return hits.filter(x=>x.code!==p.code&&title(x)!=='Unnamed product'&&rank(x)!==null&&rank(x)<mine&&shared(x)>=cats.length*.6&&!group1(x)&&!avoided(x).length)
    .sort((a,b)=>rank(a)-rank(b)||shared(b)-shared(a)).filter(x=>{const t=title(x).toLowerCase();return !seen.has(t)&&seen.add(t)}).slice(0,5);
}

// ---------- screens ----------
const say=t=>$('#status').textContent=t;
const slim=p=>({code:p.code,kind:p.kind,product_name:title(p),brands:brand(p),image_front_small_url:p.image_front_small_url,nutriscore_grade:p.nutriscore_grade});
// Lists show only the nutrition grade: search results lack the additives the full score needs.
const item=p=>{const g=/^[a-e]$/.test(p.nutriscore_grade||'')?p.nutriscore_grade:'';return `<button class="item" data-code="${esc(p.code)}" data-k="${esc(p.kind)}">${img(p.image_front_small_url,title(p))}<span class="lip"><span class="tag"><span class="t"><b>${esc(title(p))}</b><span class="meta">${esc(brand(p)||(p.kind==='food'&&!g?'No grade':''))}</span></span>${g?`<span class="g ${{a:'great',b:'good',c:'fair',d:'low',e:'low'}[g]}" aria-label="Nutrition grade ${g.toUpperCase()}">${g.toUpperCase()}</span>`:''}</span></span></button>`};
const shelf=a=>`<div class="shelves">${a.map(item).join('')}</div>`;
// Our own drawings for the home shelf. Tapping one searches for it.
const lab=(x,y,t,c='#fff',z=13)=>t.split('|').map((l,i)=>`<text x="${x}" y="${y+i*z}" text-anchor="middle" font-family="Barlow Condensed,sans-serif" font-weight="900" font-size="${z}" fill="${c}">${l}</text>`).join('');
const DRAW={
 food:[['Granola',`<path d="M16 18h60v132H16z" fill="#e4572e"/><path d="M76 18l12-8v132l-12 8z" fill="#a93a19"/><path d="M16 18l12-8h60l-12 8z" fill="#f58a63"/><path d="M16 30h60v34H16z" fill="#fff1cf"/>${lab(46,53,'OATY','#a93a19',22)}<path d="M20 104h52q-3 32-26 32t-26-32z" fill="#2d5da8"/><path d="M22 104q6-14 14-8 8-12 16-2 12-6 18 10z" fill="#d79b45"/><circle cx="36" cy="99" r="4" fill="#5a2a72"/><circle cx="55" cy="98" r="4" fill="#c92b3a"/><path d="M58 92l16-22" stroke="#d8dde0" stroke-width="4" stroke-linecap="round"/>`],
 ['Milk',`<path d="M22 52h40v98H22z" fill="#f8fbff"/><path d="M62 52l18-8v98l-18 8z" fill="#c4d4e6"/><path d="M22 52l8-30h40l-8 30z" fill="#3f8fd2"/><path d="M62 52l8-30 10 22z" fill="#2a6ca6"/><path d="M30 10h40v13H30z" fill="#2a6ca6"/><path d="M22 96q10-9 20 0t20 0v54H22z" fill="#3f8fd2"/>${lab(42,82,'MOO','#1f5688',22)}<path d="M62 96l18-10v56l-18 8z" fill="#2a6ca6"/>`],
 ['Peanut butter',`<path d="M20 50q-6 6-6 16v72q0 12 12 12h48q12 0 12-12V66q0-10-6-16z" fill="#c07a33"/><path d="M22 58q-4 4-4 12v20" stroke="#e8b271" stroke-width="4" fill="none" stroke-linecap="round"/><rect x="18" y="26" width="64" height="24" rx="4" fill="#d9281e"/><path d="M26 28v20M34 28v20M42 28v20M50 28v20M58 28v20M66 28v20M74 28v20" stroke="#a81a12" stroke-width="2"/><path d="M14 78h72v46H14z" fill="#fff1cf"/>${lab(50,100,'NUTTY|SPREAD','#7a4315',17)}`],
 ['Orange juice',`<path d="M40 24h20v16q0 8 9 16 9 9 9 20v62q0 12-12 12H34q-12 0-12-12V76q0-11 9-20 9-8 9-16z" fill="#ff9a1f"/><rect x="37" y="8" width="26" height="17" rx="3" fill="#17713f"/><path d="M22 84h56v44H22z" fill="#fff8e2"/><circle cx="50" cy="106" r="17" fill="#f47a1f"/><circle cx="50" cy="106" r="13" fill="#ffe7bd"/><path d="M50 106V94M50 106l10-6M50 106l10 6M50 106v12M50 106l-10 6M50 106l-10-6" stroke="#f47a1f" stroke-width="3"/><path d="M30 70q2-8 8-13" stroke="#ffd08a" stroke-width="4" fill="none" stroke-linecap="round"/>`],
 ['Baked beans',`<path d="M16 48v92q0 10 34 10t34-10V48z" fill="#1f7f86"/><ellipse cx="50" cy="48" rx="34" ry="10" fill="#d9dfe0"/><ellipse cx="50" cy="48" rx="27" ry="7" fill="#aeb8ba"/><path d="M50 46q12-6 16 1" stroke="#7d888a" stroke-width="3" fill="none"/><path d="M16 74q34 12 68 0v46q-34 12-68 0z" fill="#ffd42e"/>${lab(50,104,'BEANS','#a81a12',23)}<path d="M23 60v10M23 128v12" stroke="#7cc5ca" stroke-width="4" stroke-linecap="round"/>`],
 ['Yogurt',`<path d="M16 76h68l-9 66q-1 8-9 8H34q-8 0-9-8z" fill="#fdf4f7"/><rect x="11" y="66" width="78" height="11" rx="3" fill="#e79ab4"/><path d="M80 66q14-4 10-14-8 0-16 14z" fill="#c96a8b"/><path d="M19 98h62l-5 36H24z" fill="#e79ab4"/>${lab(50,121,'BERRY','#7d1f43',20)}<circle cx="31" cy="90" r="5" fill="#b3204c"/><circle cx="42" cy="88" r="5" fill="#5a2a72"/>`]],
 beauty:[['Shampoo',`<path d="M26 54q0-12 12-12h24q12 0 12 12v84q0 12-12 12H38q-12 0-12-12z" fill="#2f86a8"/><path d="M42 24h16v18H42z" fill="#e9f3f6"/><path d="M34 12h30q8 0 8 8v4H34z" fill="#e9f3f6"/><path d="M26 74h48v46H26z" fill="#e9f3f6"/>${lab(50,95,'SUDS|DAILY','#1c5f7a',18)}`],
 ['Face cream',`<path d="M14 98h72v40q0 12-12 12H26q-12 0-12-12z" fill="#f2c4b3"/><rect x="11" y="78" width="78" height="22" rx="4" fill="#9b4f3c"/>${lab(50,130,'CREAM','#7a3524',22)}`],
 ['Sunscreen',`<path d="M24 20h52l-8 104H32z" fill="#ff9a1f"/><path d="M24 14h52v8H24z" fill="#d97a08"/><rect x="33" y="124" width="34" height="26" rx="3" fill="#fff8e2"/><circle cx="50" cy="54" r="13" fill="#fff1a8"/><path d="M50 34v-6M50 80v-6M30 54h-3M73 54h-3M36 40l-3-3M64 40l3-3M36 68l-3 3M64 68l3 3" stroke="#fff1a8" stroke-width="4" stroke-linecap="round"/>${lab(50,106,'SUN','#7a3d00',20)}`],
 ['Soap',`<path d="M10 104h80v46H10z" fill="#7aa65a"/><path d="M10 104l10-12h80l-10 12z" fill="#a5cb86"/><path d="M90 104l10-12v46l-10 12z" fill="#557a3a"/><ellipse cx="50" cy="127" rx="32" ry="16" fill="#f5f9ec"/>${lab(50,134,'SOAP','#47692e',20)}`],
 ['Toothpaste',`<path d="M8 100h78v50H8z" fill="#fff"/><path d="M86 100l12-8v50l-12 8z" fill="#c3cbd1"/><path d="M8 100l12-8h78l-12 8z" fill="#e6ebee"/><path d="M8 122q20-14 40 0t38 0v28H8z" fill="#d9281e"/>${lab(47,119,'MINTY','#17713f',18)}`],
 ['Body lotion',`<path d="M24 66q0-10 10-10h32q10 0 10 10v72q0 12-12 12H36q-12 0-12-12z" fill="#c9b3e0"/><path d="M44 38h12v18H44z" fill="#7b5aa3"/><path d="M28 26h34q6 0 6 6v8H40q-2-6-12-6z" fill="#7b5aa3"/><path d="M24 86h52v36H24z" fill="#f7f1fc"/>${lab(50,110,'LOTION','#573a7c',18)}`]]};
const tryShelf=()=>`<div class="shelves try">${DRAW[kind].map(([t,d])=>`<button class="goods" data-try="${t}"><svg viewBox="0 0 100 150" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${d}</svg><span class="lip"><span class="tag">${t}</span></span></button>`).join('')}</div>`;
// A real barcode for the bottom of the receipt.
function bars(code){
  const c=/^\d{12}$/.test(code)?'0'+code:code;if(!/^\d{13}$/.test(c))return '';
  const L=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'],P=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'][c[0]],inv=x=>[...x].map(b=>1-b).join('');
  let b='101';for(let i=1;i<7;i++)b+=P[i-1]==='L'?L[c[i]]:[...inv(L[c[i]])].reverse().join('');b+='01010';for(let i=7;i<13;i++)b+=inv(L[c[i]]);b+='101';
  return `<svg class="code" viewBox="0 0 95 30" preserveAspectRatio="none" aria-hidden="true">${[...b].map((x,i)=>x==='1'?`<rect x="${i}" width="1.03" height="30"/>`:'').join('')}</svg>`;
}
const inside=v=>document.body.classList.toggle('inside',v);
function kinds(){document.querySelectorAll('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.kind===kind))}
function home(){run++;inside(false);say('');$('#view').innerHTML=tryShelf()+(recent.length?`<h2 class="aisle">Checked before</h2>${shelf(recent.slice(0,8))}`:'')}
async function search(q){
  q=q.trim();if(!q)return home();
  if(/^\d[\d\s-]{6,}$/.test(q))return open_(q.replace(/\D/g,''),kind);
  inside(true);const n=++run;say('Searching…');$('#view').innerHTML='';
  try{const a=await find(q,kind);if(n!==run)return;if(kind==='food')a.sort((x,y)=>(rank(y)!==null)-(rank(x)!==null));say(a.length?`${a.length} results for “${q}”`:`Nothing found for “${q}”. Try fewer words, or switch between Food and Beauty.`);$('#view').innerHTML=shelf(a)}
  catch(e){if(n===run)say(e.message)}
}
async function open_(code,k){
  inside(true);const n=++run;say('Loading…');$('#view').innerHTML='';
  try{
    const p=await byCode(code,k)||await byCode(code,k==='food'?'beauty':'food');
    if(n!==run)return;
    if(!p)return say(`Barcode ${code} is not in the database yet. Try searching by name.`);
    say('');product(p,n);
    recent=[slim(p),...recent.filter(x=>x.code!==p.code)].slice(0,30);store('recent',recent);
  }catch(e){if(n===run)say(e.message)}
}
function product(p,n){
  const s=score(p),bad=avoided(p),ing=ingredients(p),food=p.kind==='food',nn=food?notes(p):[],nu=p.nutriments||{};
  const level={low:'low',moderate:'medium',high:'high'},cls={low:'great',moderate:'fair',high:'low'};
  const facts=[['fat','Fat'],['saturated-fat','Saturated fat'],['sugars','Sugars'],['salt','Salt'],['fiber','Fiber'],['proteins','Protein']].filter(([k])=>nu[k+'_100g']!==undefined&&nu[k+'_100g']!=='');
  const frag=ALLERGENS.filter(a=>word(ing,a));
  $('#view').innerHTML=`<div class="receipt"><p class="shop">SCF</p><div class="head">${img(p.image_front_small_url,title(p))}<div><h2>${esc(title(p))}</h2><p class="meta">${esc([brand(p),p.quantity].filter(Boolean).join(', '))}</p><button class="btn" id="save"></button></div></div>
  ${bad.length?`<p class="note warn"><b>On your avoid list:</b> ${esc(bad.join(', '))}</p>`:''}
  ${food?s?`<div class="score ${s.cls}"><strong>${s.v}</strong><span>${s.word}</span></div><dl class="facts">${s.parts.map(x=>`<div><dt>${esc(x[0])}</dt><span class="dots"></span><dd>${x[1]} of ${x[2]}</dd></div>`).join('')}</dl><p class="total"><span>Score</span><span>${s.v} of 100</span></p><p class="meta">Points added up and shown out of 100. This rates general nutrition, not cancer risk.${s.capped?' Processed meat and alcoholic drinks never score above 49.':''}${s.parts.length<3?' The ingredient list is missing, so this score is less certain.':''}</p>`:'<p class="note">There is not enough information to give a fair score.</p>':'<p class="note">Beauty products get no score, because there is no trusted rating like the nutrition grade for food. Check the ingredients below.</p>'}
  ${nn.length?`<h3>Cancer research notes</h3><ul>${nn.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><p class="meta">IARC is the World Health Organization's cancer agency. Its groups show how strong the evidence is, not how likely one product is to harm you.</p>`:food?'<h3>Cancer research notes</h3><p>Nothing on our short list was found. That does not mean a product is proven safe.</p>':''}
  ${food&&facts.length?`<h3>In 100 g or 100 ml</h3><dl class="facts">${facts.map(([k,l])=>{const v=p.nutrient_levels?.[k];return `<div><dt>${l}</dt><span class="dots"></span><dd>${esc(+(+nu[k+'_100g']).toFixed(2))} g${level[v]?` <b class="${cls[v]}">${level[v]}</b>`:''}</dd></div>`}).join('')}</dl>`:''}
  ${food&&additives(p).length?`<h3>Additives</h3><p>${esc(additives(p).map(t=>tag(t).toUpperCase()).join(', '))}</p><p class="meta">An additive is not automatically harmful.</p>`:''}
  ${food&&p.allergens_tags?.length?`<h3>Allergens listed</h3><p>${esc(p.allergens_tags.map(tag).join(', '))}</p>`:''}
  ${!food&&ing?`<h3>Fragrance allergens</h3><p>${frag.length?esc(frag.join(', '))+'. These can bother some people with sensitive skin.':'None of the common ones we check were found.'}${!frag.length&&/parfum|fragrance/i.test(ing)?' It does list fragrance, which can hide other ingredients.':''}</p>`:''}
  <h3>Ingredients</h3><p class="ing">${esc(ing||'Not listed yet. Check the package.')}</p>
  ${bars(p.code)}<p class="meta num">${esc(p.code)}</p></div>
  ${food?'<div id="better"></div>':''}`;
  const b=$('#save'),has=()=>saved.some(x=>x.code===p.code),label=()=>b.textContent=has()?'Remove from saved':'Save product';label();
  b.onclick=()=>{saved=has()?saved.filter(x=>x.code!==p.code):[slim(p),...saved];store('saved',saved);label()};
  if(food&&rank(p)!==null&&rank(p)>1)better(p).then(a=>{if(n===run)$('#better').innerHTML=`<h2 class="aisle">Better options</h2>${a.length?'<p class="lead">Same type of product, with a better nutrition grade or less processing.</p>'+shelf(a):'<p class="lead">None found in this category.</p>'}`}).catch(()=>{if(n===run)$('#better').innerHTML='<h2 class="aisle">Better options</h2><p class="lead">These could not load. Try again in a minute.</p>'});
}
function showSaved(){run++;inside(true);say('');$('#view').innerHTML=`<h2 class="aisle">Saved products</h2>${saved.length?shelf(saved):'<p class="lead">Nothing saved yet. Open a product and tap Save product.</p>'}`}
function showSettings(){
  run++;inside(true);say('');
  const C=[['','Any country'],['en:united-states','United States'],['en:canada','Canada'],['en:united-kingdom','United Kingdom'],['en:france','France'],['en:germany','Germany'],['en:spain','Spain'],['en:italy','Italy'],['en:australia','Australia'],['en:saudi-arabia','Saudi Arabia'],['en:united-arab-emirates','United Arab Emirates'],['en:morocco','Morocco']];
  $('#view').innerHTML=`<div class="receipt"><h3>Ingredients I avoid</h3><form id="af"><input type="text" id="aw" placeholder="For example, peanut" aria-label="Ingredient to avoid"><button class="btn">Add</button></form><div class="row">${avoid.map((w,i)=>`<button class="btn" data-rm="${i}">Remove ${esc(w)}</button>`).join('')}</div><p class="meta">This looks for the exact word in the listed ingredients, so it can miss things. For allergies, always read the package.</p><h3>Country for better options</h3><select id="country" aria-label="Country">${C.map(([v,l])=>`<option value="${v}"${v===country?' selected':''}>${l}</option>`).join('')}</select><h3>History</h3><button class="btn" id="clear">Clear recent products</button><p class="meta">Everything is saved only in this browser.</p></div>`;
  $('#af').onsubmit=e=>{e.preventDefault();const w=$('#aw').value.trim().toLowerCase();if(w&&!avoid.includes(w)){avoid.push(w);store('avoid',avoid)}showSettings()};
  $('#country').onchange=e=>{country=e.target.value;store('country',country)};
  $('#clear').onclick=()=>{recent=[];store('recent',recent);say('Recent products cleared.')};
}

// ---------- barcode reader, loaded only when needed ----------
let reader,busy=false;
const lib=()=>window.Html5Qrcode?Promise.resolve():new Promise((ok,no)=>{const s=document.createElement('script');s.src='html5-qrcode.min.js';s.onload=ok;s.onerror=()=>no(Error());document.head.append(s)});
async function make(){await lib();const F=Html5QrcodeSupportedFormats;return new Html5Qrcode('reader',{formatsToSupport:[F.EAN_13,F.EAN_8,F.UPC_A,F.UPC_E],verbose:false})}
async function stop(){const r=reader;reader=null;$('#stop').hidden=true;if(r){try{await r.stop()}catch{}try{r.clear()}catch{}}}
async function scan(){
  if(busy)return;busy=true;inside(true);scrollTo(0,0);await stop();say('Starting camera…');
  try{
    reader=await make();let done=false;
    await reader.start({facingMode:'environment'},{fps:10,qrbox:(w,h)=>({width:Math.floor(w*.85),height:Math.floor(Math.min(h*.5,180))})},async t=>{if(done)return;done=true;await stop();open_(t,kind)},()=>{});
    $('#stop').hidden=false;say('Point the camera at the barcode.');
  }catch{await stop();say(window.isSecureContext&&location.protocol!=='file:'?"The camera didn't start. Allow camera access, or type the barcode number.":'The camera only works on the online version. Type the barcode number, or use Barcode photo.')}
  busy=false;
}
$('#file').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f||busy)return;busy=true;await stop();say('Reading barcode…');
  try{const r=await make();let t;try{t=await r.scanFile(f,false)}finally{try{r.clear()}catch{}}open_(t,kind)}
  catch{say("Couldn't read that barcode. Try a closer, sharper photo, or type the number.")}
  busy=false;
};
$('#form').onsubmit=e=>{e.preventDefault();stop();search($('#q').value)};
$('#home').onclick=$('#homeNav').onclick=()=>{stop();$('#q').value='';home()};
$('#scan').onclick=()=>FILE?$('#file').click():scan();$('#stop').onclick=()=>{stop();say('')};$('#photo').onclick=()=>$('#file').click();
$('#saved').onclick=()=>{stop();showSaved()};$('#settings').onclick=()=>{stop();showSettings()};
document.querySelectorAll('[data-kind]').forEach(b=>b.onclick=()=>{kind=b.dataset.kind;store('kind',kind);kinds();if($('#q').value.trim())search($('#q').value);else if(!document.body.classList.contains('inside'))home()});
$('#view').addEventListener('click',e=>{const t=e.target.closest('[data-try]');if(t){$('#q').value=t.dataset.try;search(t.dataset.try)}
  const c=e.target.closest('[data-code]'),r=e.target.closest('[data-rm]');if(c){open_(c.dataset.code,c.dataset.k);scrollTo(0,0)}if(r){avoid.splice(+r.dataset.rm,1);store('avoid',avoid);showSettings()}});
kinds();home();
