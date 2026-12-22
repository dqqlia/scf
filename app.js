const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const img=(u,t)=>`<span class="pic">${esc((t||'?').trim()[0]?.toUpperCase()||'?')}${/^https:\/\//.test(u||'')?`<img loading="lazy" alt="" src="${esc(u)}" onload="this.parentNode.classList.add('has')" onerror="this.remove()">`:''}</span>`;
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem('scf.'+k))??d}catch{return d}};
const store=(k,v)=>{try{localStorage.setItem('scf.'+k,JSON.stringify(v))}catch{}};
let kind=load('kind','food'),avoid=load('avoid',[]),recent=load('recent',[]),saved=load('saved',[]),country=load('country',''),run=0;
const HOST={food:'https://world.openfoodfacts.org',beauty:'https://world.openbeautyfacts.org',house:'https://world.openproductsfacts.org'};
// Six shelves, three databases.
const base=k=>k==='house'?'house':['skin','beauty','makeup'].includes(k)?'beauty':'food';
const isSupp=p=>!!p.supp||(p.categories_tags||[]).includes('en:dietary-supplements');
const FIELDS='code,product_name,product_name_en,brands,image_front_small_url,quantity,nutriscore_grade,nova_group,additives_tags,nutrient_levels,nutriments,ingredients_text,ingredients_text_en,allergens_tags,categories_tags,labels_tags,last_modified_t,data_sources_tags';
const ready=fetch('data/ingredients.json?v15').then(r=>{if(!r.ok)throw 0;return r.json()}).then(Engine.use).catch(()=>{});

// The newer search uses other field names; turn its results into the usual shape.
const SFIELDS=FIELDS+',categories,labels,additives';
const fromSearch=h=>({...h,kind:'food',categories_tags:h.categories||[],labels_tags:h.labels||[],additives_tags:h.additives||[]});
// The database can list E322 and its subtype E322i for one ingredient; count it once.
const additives=p=>{const a=p.additives_tags||[];return a.filter(x=>!a.some(y=>y!==x&&x.startsWith(y)&&/^[ivx]+$/.test(x.slice(y.length))))};
// ---------- scoring (our own, explained on every product) ----------
// Is it eaten, washed off, or left on the skin? The same ingredient can matter more or less.
const RINSE=/shampoo|conditioner|apr[eè]s-shampo|cleanser|cleansing|wash\b|soap|savon|scrub|exfoliant|shower|gel-douche|bath|tooth|dentifrice|mouthwash|shaving-(cream|foam|gel)|hair-dye|hair-colou?r/i;
const ctxOf=p=>p.useCtx||(p.kind==='food'?'eat':p.kind==='house'?'rinse':/leave.?(in|on)|dry shampoo/i.test(title(p))?'leave':RINSE.test(title(p)+' '+(p.categories_tags||[]).join(' '))?'rinse':'leave');
const done=new WeakMap();
// Every ingredient, looked up and rated. Null until the ingredient guide has loaded.
function analyze(p){
  if(done.has(p))return done.get(p);
  if(!Engine.all().length)return null;
  let list=p.kind==='food'&&p.ingredients?.length?Engine.fromTree(p.ingredients):Engine.parse(ingredients(p));
  // The database also finds additives by itself; add any the list above missed.
  if(p.kind==='food'){const have=new Set(list.map(x=>(x.entry||Engine.match(x.text))?.id));for(const t of additives(p)){const n=tag(t),e=Engine.match(n);if(e?!have.has(e.id):!list.some(x=>x.text.toLowerCase().includes(n))){have.add(e?.id);list.push({text:n.toUpperCase(),pct:null,low:true})}}}
  const r=Engine.rate(list,ctxOf(p));done.set(p,r);return r;
}
function score(p){
  const r=analyze(p),supp=isSupp(p),cuts=r?.cuts||[],lines=a=>a.map(c=>({id:c.r.entry.id,name:c.r.entry.n,why:c.r.amount,pts:c.pts}));
  const end=(v,o)=>{const[word,cls]=Engine.band(v);return {v,word,cls,parts:[],cuts:[],notes:[],...o}};
  if(p.kind==='food'&&!supp){
    const g={a:60,b:48,c:32,d:16,e:4}[p.nutriscore_grade],n={1:25,2:20,3:12,4:0}[p.nova_group];
    if(g!==undefined&&n!==undefined){
      const parts=[['Nutrition grade '+p.nutriscore_grade.toUpperCase(),g,60],['Processing level '+p.nova_group+' of 4',n,25]],notes=[],mine=cuts.filter(c=>!Engine.NUTRI.has(c.r.entry.id));
      if(r?.enough)parts.push(['Ingredients',Math.round(15*Math.max(0,1-mine.reduce((a,c)=>a+c.pts,0)/40)),15]);
      else notes.push('The ingredient list is missing or mostly not rated, so this score is less certain.');
      const got=parts.reduce((a,x)=>a+x[1],0),max=parts.reduce((a,x)=>a+x[2],0);let v=Math.round(got/max*100);
      if(v>49&&group1(p)){v=49;notes.push('Processed meat and alcoholic drinks never score above 49.')}
      notes.push('Sugar, salt and fat are counted in the nutrition grade.');
      return end(v,{parts,notes,cuts:r?.enough?lines(mine):[],food:true});
    }
  }
  if(!r?.enough)return null;
  let v=r.v;const notes=[];if(r.capped)notes.push(r.capped);
  const top=p.kind!=='food'?100:group1(p)?49:74;
  if(v>top){v=top;notes.push(supp?"Supplements stop at 74, because we can't check the dose or your medicines.":top===49?'Processed meat and alcoholic drinks never score above 49.':'Held at 74 because the nutrition grade is missing.')}
  if(r.early)notes.push(`Early estimate: ${r.total-r.known} of ${r.total} ingredients are not rated yet.`);
  return end(v,{cuts:lines(cuts),notes});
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
// Short, well-established cautions. Matched against the name and the ingredient list.
const SUPP=[
 [["st john's wort",'st johns wort','st. john\'s wort','hypericum'],"St John's wort can make many medicines weaker, including some cancer drugs, birth control and blood thinners."],
 [['beta-carotene','beta carotene','betacarotene'],'High-dose beta-carotene raised lung cancer risk in people who smoke.'],
 [['vitamin e','tocopherol','tocopheryl acetate'],'In a large trial, 400 IU of vitamin E a day raised prostate cancer risk in healthy men. Check the dose.'],
 [['turmeric','curcumin'],'Turmeric supplements have rarely been linked to liver injury, and may interact with blood thinners.'],
 [['green tea extract','egcg'],'Green tea extract has rarely been linked to liver injury.'],
 [['ashwagandha','withania somnifera'],'Ashwagandha has rarely been linked to liver injury and can affect the thyroid. It is not advised in pregnancy.'],
 [['kava'],'Kava has been linked to serious liver injury. Its extract is in IARC Group 2B (possibly can cause cancer).'],
 [['ginkgo','ginkgo biloba'],'Ginkgo may raise bleeding risk with blood thinners. Its extract is in IARC Group 2B (possibly can cause cancer).'],
 [['biotin'],'High-dose biotin can make some blood tests wrong, including heart and thyroid tests. Tell whoever orders your tests.'],
 [['vitamin k','vitamin k1','vitamin k2','menaquinone','phytonadione'],'Vitamin K can change how the blood thinner warfarin works.'],
 [['vitamin a','retinyl palmitate','retinyl acetate'],'Too much vitamin A can harm the liver, and can harm a baby during pregnancy.'],
 [['iron','ferrous','ferrous sulfate','ferrous fumarate'],'Iron pills can poison small children. Keep them locked away.'],
 [['magnesium','calcium','zinc'],'Minerals like magnesium, calcium and zinc can block some antibiotics and thyroid medicine. Ask a pharmacist how to space them.']];
const SKIN=[
 [['retinol','retinal','retinyl palmitate','retinyl propionate','retinaldehyde','adapalene','tretinoin','hydroxypinacolone retinoate'],'Contains a retinoid. It can irritate skin and make it burn more easily, so use sunscreen. Usually avoided in pregnancy.'],
 [['glycolic acid','lactic acid','mandelic acid'],'Contains an exfoliating acid, which can make skin burn more easily. Use sunscreen.'],
 [['salicylic acid'],'Salicylic acid can dry or sting sensitive skin.'],
 [['benzoyl peroxide'],'Benzoyl peroxide can dry skin and bleach towels and clothes.'],
 [['hydroquinone'],'Hydroquinone should only be used with advice from a doctor.'],
 [['dmdm hydantoin','quaternium-15','imidazolidinyl urea','diazolidinyl urea','2-bromo-2-nitropropane-1,3-diol','sodium hydroxymethylglycinate'],'Contains a preservative that slowly releases a little formaldehyde. It can cause skin allergy. Formaldehyde is in IARC Group 1, mainly from breathing it in at work.'],
 [['methylisothiazolinone','methylchloroisothiazolinone'],'Contains a preservative that is a common cause of skin allergy.'],
 [['talc'],'Talc is in IARC Group 2A (probably can cause cancer).']];
const DOES=[
 [['glycerin','glycerol'],'Glycerin pulls in water'],[['hyaluronic acid','sodium hyaluronate'],'Hyaluronic acid holds water on the skin'],
 [['ceramide np','ceramide ap','ceramide eop','ceramide ng','ceramide'],'Ceramides help the skin barrier'],[['niacinamide'],'Niacinamide may help with oil and uneven tone'],
 [['petrolatum'],'Petrolatum seals moisture in'],[['panthenol'],'Panthenol softens and soothes'],
 [['zinc oxide','titanium dioxide'],'Zinc oxide and titanium dioxide are used as sun filters or white color'],[['ascorbic acid'],'Vitamin C is an antioxidant']];
const hits=(list,text)=>list.filter(([w])=>w.some(x=>word(text,x))).map(x=>x[1]);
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
  if(/^(fda|nih)-/.test(code))return official.open(code);
  if(/^label-/.test(code))return labels.find(p=>p.code===code)||null;
  const j=await get(`${HOST[k]}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS},ingredients`);
  return j.product&&(j.product.product_name||j.product.product_name_en||j.product.ingredients_text)?{...j.product,code:j.product.code||code,kind:k}:null;
}
async function find(q,k){
  const tab=k;k=base(tab);
  const local=FILE&&tab==='food'?inPack(q):[];
  if(local.length>=6)return local;
  // Official labels join the shelf. Products with an ingredient list come first.
  if(tab!=='food'&&tab!=='house'){
    const [a,b]=await Promise.allSettled([online(q,k,tab),official.search(q,tab)]);
    if(a.status==='rejected'&&!b.value?.length)throw a.reason;
    const all=a.value||[];return [...all.filter(p=>ingredients(p)),...(b.value||[]),...all.filter(p=>!ingredients(p))];
  }
  try{const a=await online(q,k,tab),seen=new Set(local.map(p=>p.code));return [...local,...a.filter(p=>!seen.has(p.code))]}
  catch(e){if(local.length)return local;throw e}
}
async function online(q,k,tab){
  if(tab==='supps'){
    // Drop search symbols so the words can be combined with the supplement filter.
    const words=q.replace(/[^\p{L}\p{N}\s'-]/gu,' ').replace(/\b(AND|OR|NOT)\b/g,' ').replace(/(^|\s)-+/g,' ').trim();if(!words)return [];
    const j=await get(`https://search.openfoodfacts.org/search?${new URLSearchParams({q:words+' AND categories:"en:dietary-supplements"',page_size:40,fields:SFIELDS})}`);
    return (j.hits||[]).filter(p=>p.code&&title(p)!=='Unnamed product').map(p=>({...fromSearch(p),supp:true}));
  }
  // The newer food search matches names better. Fall back to the older one if it is down.
  if(k==='food'&&!FILE)try{
    const j=await get(`https://search.openfoodfacts.org/search?${new URLSearchParams({q,page_size:30,fields:SFIELDS})}`);
    if(j.hits)return j.hits.filter(p=>p.code&&title(p)!=='Unnamed product').map(fromSearch);
  }catch(e){if(/Too many/.test(e.message))throw e}
  const j=await get(`${HOST[k]}/cgi/search.pl?${new URLSearchParams({search_terms:q,search_simple:1,action:'process',json:1,page_size:30,fields:FIELDS})}`);
  const other=/hair|shampoo|tooth|oral|dental|make-?up|mascara|lipstick|perfume|deodorant/;
  return (j.products||[]).filter(p=>p.code&&title(p)!=='Unnamed product'&&(tab!=='skin'||!other.test((p.categories_tags||[]).join(' ')))).map(p=>({...p,kind:k}));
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
const slim=p=>({code:p.code,kind:p.kind,product_name:title(p),brands:brand(p),image_front_small_url:p.image_front_small_url,nutriscore_grade:p.nutriscore_grade,supp:isSupp(p),sc:p.kind!=='food'||isSupp(p)?score(p)?.v??p.sc:undefined});
// Lists show only the nutrition grade: search results lack the additives the full score needs.
const item=(p,s,why)=>{if(!s&&(p.kind!=='food'||isSupp(p)))s=score(p)||(p.sc!=null?{v:p.sc}:null);const g=/^[a-e]$/.test(p.nutriscore_grade||'')?p.nutriscore_grade:'';return `<button class="item" data-code="${esc(p.code)}" data-k="${esc(p.kind)}">${img(p.image_front_small_url,title(p))}<span class="lip"><span class="tag"><span class="t"><b>${esc(title(p))}</b><span class="meta">${esc(brand(p)||(p.kind==='food'&&!g&&!isSupp(p)?'No grade':''))}</span></span>${s?.v!=null?total(s.v):g?`<span class="g ${{a:'great',b:'good',c:'fair',d:'poor',e:'low'}[g]}" aria-label="Nutrition grade ${g.toUpperCase()}">${g.toUpperCase()}</span>`:''}</span>${p.changed?'<span class="why"><b>Ingredients changed</b></span>':''}${why?`<span class="why">${esc(why)}</span>`:''}</span></button>`};
// Empty shelf spots while a search is running.
const EMPTY=`<div class="shelves" aria-hidden="true">${'<span class="ghost"><i></i><span class="lip"><span class="tag"></span></span></span>'.repeat(4)}</div>`;
const shelf=a=>`<div class="shelves">${a.map(p=>item(p)).join('')}</div>`;
// Our own drawings for the home shelf. Tapping one searches for it.
const lab=(x,y,t,c='#fff',z=13)=>t.split('|').map((l,i)=>`<text x="${x}" y="${y+i*z}" text-anchor="middle" font-family="Barlow Condensed,sans-serif" font-weight="900" font-size="${z}" fill="${c}">${l}</text>`).join('');
const pill=(c,cap,t,ink)=>`<path d="M22 56q0-10 10-10h36q10 0 10 10v82q0 12-12 12H34q-12 0-12-12z" fill="${c}"/><rect x="26" y="22" width="48" height="24" rx="4" fill="${cap}"/><path d="M34 25v18M42 25v18M50 25v18M58 25v18M66 25v18" stroke="#0003" stroke-width="2"/><path d="M22 74h56v48H22z" fill="#fffdf6"/>${lab(50,105,t,ink,20)}`;
const DRAW={
 food:[['Granola',`<path d="M16 18h60v152H16z" fill="#e4572e"/><path d="M76 18l12-8v152l-12 8z" fill="#a93a19"/><path d="M16 18l12-8h60l-12 8z" fill="#f58a63"/><path d="M16 30h60v34H16z" fill="#fff1cf"/>${lab(46,53,'OATY','#a93a19',22)}<path d="M20 104h52q-3 32-26 32t-26-32z" fill="#2d5da8"/><path d="M22 104q6-14 14-8 8-12 16-2 12-6 18 10z" fill="#d79b45"/><circle cx="36" cy="99" r="4" fill="#5a2a72"/><circle cx="55" cy="98" r="4" fill="#c92b3a"/><path d="M58 92l16-22" stroke="#d8dde0" stroke-width="4" stroke-linecap="round"/>`],
 ['Milk',`<path d="M22 52h40v98H22z" fill="#f8fbff"/><path d="M62 52l18-8v98l-18 8z" fill="#c4d4e6"/><path d="M22 52l8-30h40l-8 30z" fill="#3f8fd2"/><path d="M62 52l8-30 10 22z" fill="#2a6ca6"/><path d="M30 10h40v15H30z" fill="#2a6ca6"/><path d="M22 96q10-9 20 0t20 0v54H22z" fill="#3f8fd2"/>${lab(42,82,'MOO','#1f5688',22)}<path d="M62 96l18-10v56l-18 8z" fill="#2a6ca6"/>`],
 ['Peanut butter',`<path d="M20 50q-6 6-6 16v72q0 12 12 12h48q12 0 12-12V66q0-10-6-16z" fill="#c07a33"/><path d="M22 58q-4 4-4 12v20" stroke="#e8b271" stroke-width="4" fill="none" stroke-linecap="round"/><rect x="18" y="26" width="64" height="24" rx="4" fill="#d9281e"/><path d="M26 28v20M34 28v20M42 28v20M50 28v20M58 28v20M66 28v20M74 28v20" stroke="#a81a12" stroke-width="2"/><path d="M14 78h72v46H14z" fill="#fff1cf"/>${lab(50,100,'NUTTY|SPREAD','#7a4315',17)}`],
 ['Orange juice',`<path d="M40 24h20v16q0 8 9 16 9 9 9 20v62q0 12-12 12H34q-12 0-12-12V76q0-11 9-20 9-8 9-16z" fill="#ff9a1f"/><rect x="37" y="8" width="26" height="17" rx="3" fill="#17713f"/><path d="M22 84h56v44H22z" fill="#fff8e2"/><circle cx="50" cy="106" r="17" fill="#f47a1f"/><circle cx="50" cy="106" r="13" fill="#ffe7bd"/><path d="M50 106V94M50 106l10-6M50 106l10 6M50 106v12M50 106l-10 6M50 106l-10-6" stroke="#f47a1f" stroke-width="3"/><path d="M30 70q2-8 8-13" stroke="#ffd08a" stroke-width="4" fill="none" stroke-linecap="round"/>`],
 ['Baked beans',`<path d="M16 48v92q0 10 34 10t34-10V48z" fill="#1f7f86"/><ellipse cx="50" cy="48" rx="34" ry="10" fill="#d9dfe0"/><ellipse cx="50" cy="48" rx="27" ry="7" fill="#aeb8ba"/><path d="M50 46q12-6 16 1" stroke="#7d888a" stroke-width="3" fill="none"/><path d="M16 74q34 12 68 0v46q-34 12-68 0z" fill="#ffd42e"/>${lab(50,104,'BEANS','#a81a12',23)}<path d="M23 60v10M23 128v12" stroke="#7cc5ca" stroke-width="4" stroke-linecap="round"/>`],
 ['Yogurt',`<path d="M16 76h68l-9 66q-1 8-9 8H34q-8 0-9-8z" fill="#fdf4f7"/><rect x="11" y="66" width="78" height="11" rx="3" fill="#e79ab4"/><path d="M80 66q14-4 10-14-8 0-16 14z" fill="#c96a8b"/><path d="M19 98h62l-5 36H24z" fill="#e79ab4"/>${lab(50,121,'BERRY','#7d1f43',20)}<circle cx="31" cy="90" r="5" fill="#b3204c"/><circle cx="42" cy="88" r="5" fill="#5a2a72"/>`]],
 supps:[['Vitamin D',pill('#f2a516','#fff8e2','VIT D','#8a5200')],['Magnesium',pill('#3a6ea5','#dfe8ef','MAG','#234a75')],
 ['Omega 3',`<g fill="#ffb726"><ellipse cx="24" cy="141" rx="13" ry="7"/><ellipse cx="80" cy="142" rx="13" ry="7"/></g>${pill('#157a7e','#ffd42e','OMEGA','#0f5558')}`],
 ['Protein powder',`<path d="M12 40h76v98q0 12-12 12H24q-12 0-12-12z" fill="#26221e"/><rect x="9" y="20" width="82" height="22" rx="4" fill="#d9281e"/><path d="M12 62h76v56H12z" fill="#fff1cf"/>${lab(50,88,'WHEY|POWER','#26221e',24)}`],
 ['Multivitamin',pill('#7a3f94','#f7f1fc','MULTI','#54266b')],['Turmeric',pill('#c96a12','#17713f','ROOT','#7a3d00')]],
 skin:[['Cleanser',`<path d="M30 48q0-8 8-8h24q8 0 8 8v90q0 12-12 12H42q-12 0-12-12z" fill="#9fd0c7"/><path d="M44 22h12v18H44z" fill="#fff8e2"/><path d="M30 10h28q7 0 7 7v6H40q-2-5-10-5z" fill="#fff8e2"/><path d="M30 74h40v44H30z" fill="#fff8e2"/>${lab(50,101,'WASH','#23655a',19)}`],
 ['Moisturizer',`<path d="M14 98h72v40q0 12-12 12H26q-12 0-12-12z" fill="#f2c4b3"/><rect x="11" y="78" width="78" height="22" rx="4" fill="#9b4f3c"/>${lab(50,130,'CREAM','#7a3524',22)}`],
 ['Serum',`<path d="M28 80q0-10 10-10h24q10 0 10 10v60q0 10-10 10H38q-10 0-10-10z" fill="#b5651d"/><rect x="38" y="42" width="24" height="28" rx="3" fill="#26221e"/><path d="M42 42V24q0-12 8-12t8 12v18z" fill="#d9281e"/><path d="M28 94h44v36H28z" fill="#fff1cf"/>${lab(50,117,'GLOW','#7a3d00',18)}<path d="M34 78q1-4 5-4" stroke="#e8a566" stroke-width="3" fill="none" stroke-linecap="round"/>`],
 ['Sunscreen',`<path d="M24 20h52l-8 104H32z" fill="#ff9a1f"/><path d="M24 14h52v8H24z" fill="#d97a08"/><rect x="33" y="124" width="34" height="26" rx="3" fill="#fff8e2"/><circle cx="50" cy="54" r="13" fill="#fff1a8"/><path d="M50 34v-6M50 80v-6M30 54h-3M73 54h-3M36 40l-3-3M64 40l3-3M36 68l-3 3M64 68l3 3" stroke="#fff1a8" stroke-width="4" stroke-linecap="round"/>${lab(50,106,'SUN','#7a3d00',20)}`],
 ['Face mask',`<path d="M14 30h72v120H14z" fill="#e79ab4"/><path d="M14 30h72v9H14z" fill="#c96a8b"/><path d="M28 74q22-20 44 0 4 46-22 56-26-10-22-56z" fill="#fff"/><path d="M36 88q5-5 10 0-5 5-10 0zM54 88q5-5 10 0-5 5-10 0zM42 112q8 6 16 0-8 9-16 0z" fill="#c96a8b"/>${lab(50,60,'MASK','#7d1f43',18)}`],
 ['Lip balm',`<rect x="36" y="78" width="28" height="72" rx="3" fill="#17713f"/><rect x="38" y="60" width="24" height="18" fill="#d8dde0"/><path d="M40 60V38q12-12 20-2v24z" fill="#ff8f8a"/><path d="M36 100h28v26H36z" fill="#fff8e2"/>${lab(50,119,'BALM','#17713f',15)}`]],
 beauty:[['Shampoo',`<path d="M26 54q0-12 12-12h24q12 0 12 12v84q0 12-12 12H38q-12 0-12-12z" fill="#2f86a8"/><path d="M42 24h16v18H42z" fill="#e9f3f6"/><path d="M34 12h30q8 0 8 8v4H34z" fill="#e9f3f6"/><path d="M26 74h48v46H26z" fill="#e9f3f6"/>${lab(50,95,'SUDS|DAILY','#1c5f7a',18)}`],
 ['Conditioner',`<path d="M28 34h44l-4 104q0 12-10 12H42q-10 0-10-12z" fill="#e4572e"/><path d="M26 18h48v18H26z" fill="#fff1cf"/><path d="M30 72h40l-2 44H32z" fill="#fff1cf"/>${lab(50,92,'SOFT|HAIR','#a93a19',18)}`],
 ['Soap',`<path d="M10 104h80v46H10z" fill="#7aa65a"/><path d="M10 104l10-12h80l-10 12z" fill="#a5cb86"/><path d="M90 104l10-12v46l-10 12z" fill="#557a3a"/><ellipse cx="50" cy="127" rx="32" ry="16" fill="#f5f9ec"/>${lab(50,134,'SOAP','#47692e',20)}`],
 ['Toothpaste',`<path d="M8 100h78v50H8z" fill="#fff"/><path d="M86 100l12-8v50l-12 8z" fill="#c3cbd1"/><path d="M8 100l12-8h78l-12 8z" fill="#e6ebee"/><path d="M8 122q20-14 40 0t38 0v28H8z" fill="#d9281e"/>${lab(47,119,'MINTY','#17713f',18)}`],
 ['Body lotion',`<path d="M24 66q0-10 10-10h32q10 0 10 10v72q0 12-12 12H36q-12 0-12-12z" fill="#c9b3e0"/><path d="M44 38h12v18H44z" fill="#7b5aa3"/><path d="M28 26h34q6 0 6 6v8H40q-2-6-12-6z" fill="#7b5aa3"/><path d="M24 86h52v36H24z" fill="#f7f1fc"/>${lab(50,110,'LOTION','#573a7c',18)}`],
 ['Deodorant',`<path d="M26 74h48v64q0 12-12 12H38q-12 0-12-12z" fill="#3f8fd2"/><path d="M28 74V48q0-18 22-18t22 18v26z" fill="#f8fbff"/><path d="M26 90h48v32H26z" fill="#f8fbff"/>${lab(50,112,'FRESH','#1f5688',18)}`]],
 makeup:[['Mascara',`<rect x="36" y="74" width="28" height="76" rx="5" fill="#26221e"/><rect x="36" y="20" width="28" height="52" rx="5" fill="#d9281e"/><path d="M36 92h28v34H36z" fill="#fff1cf"/>${lab(50,115,'LASH','#26221e',15)}<path d="M42 28v36" stroke="#ff8f8a" stroke-width="4" stroke-linecap="round"/>`],
 ['Lipstick',`<path d="M30 92h40v58H30z" fill="#26221e"/><path d="M34 70h32v22H34z" fill="#d79b45"/><path d="M38 70V40q12-18 24-10v40z" fill="#c92b3a"/><path d="M30 106h40v26H30z" fill="#fff1cf"/>${lab(50,125,'RUBY','#a81a12',18)}`],
 ['Foundation',`<path d="M26 66q0-8 8-8h32q8 0 8 8v76q0 8-8 8H34q-8 0-8-8z" fill="#dba47a"/><rect x="36" y="22" width="28" height="36" rx="3" fill="#26221e"/><path d="M26 86h48v36H26z" fill="#fffdf6"/>${lab(50,110,'BASE','#7a4315',20)}`],
 ['Blush',`<circle cx="50" cy="108" r="42" fill="#26221e"/><circle cx="50" cy="108" r="34" fill="#e88a94"/><path d="M28 100q20-14 44 0M28 114q20-14 44 0" stroke="#c96a77" stroke-width="3" fill="none"/>${lab(50,115,'BLUSH','#7d1f43',20)}`],
 ['Eyeliner',`<path d="M41 44h18v106H41z" fill="#5a2a72"/><path d="M41 44l9-32 9 32z" fill="#e3bd84"/><path d="M47 22l3-10 3 10z" fill="#26221e"/><path d="M41 96h18v34H41z" fill="#fff1cf"/>${lab(50,117,'LINE','#54266b',11)}`],
 ['Nail polish',`<path d="M24 92q0-10 10-10h32q10 0 10 10v48q0 10-10 10H34q-10 0-10-10z" fill="#c92b3a"/><path d="M38 82l3-60h18l3 60z" fill="#26221e"/><path d="M24 102h52v28H24z" fill="#fff1cf"/>${lab(50,122,'SHINE','#a81a12',18)}`]],
 house:[['Laundry detergent',`<path d="M14 60h50q22 0 22 24v54q0 12-12 12H26q-12 0-12-12z" fill="#e4572e"/><path d="M62 74q12 0 12 14v22q0 8-6 8t-6-8z" fill="#0d4a3d"/><rect x="20" y="34" width="34" height="26" rx="4" fill="#2d5da8"/><path d="M14 84h42v42H14z" fill="#fff1cf"/>${lab(35,111,'WASH','#a93a19',19)}`],
 ['Dish soap',`<path d="M30 62q0-10 8-14h24q8 4 8 14v76q0 12-12 12H42q-12 0-12-12z" fill="#7aa65a"/><path d="M42 24h16v24H42z" fill="#fff8e2"/><path d="M46 12h8v12h-8z" fill="#d9281e"/><path d="M30 80h40v40H30z" fill="#fff8e2"/>${lab(50,96,'LIME|DISH','#47692e',17)}`],
 ['Bleach',`<path d="M20 62q0-14 14-14h32q14 0 14 14v76q0 12-12 12H32q-12 0-12-12z" fill="#f8fbff"/><rect x="38" y="24" width="24" height="24" rx="3" fill="#2a6ca6"/><path d="M20 78h60v44H20z" fill="#2a6ca6"/>${lab(50,107,'BLEACH','#fff',20)}`],
 ['Spray cleaner',`<path d="M32 76q0-10 8-14V48h20v15q8 4 8 14v62q0 12-12 12H44q-12 0-12-12z" fill="#3f8fd2"/><path d="M38 48V26h34v10H60v12z" fill="#d9281e"/><path d="M38 30H24v7h14z" fill="#26221e"/><path d="M62 38l8 16" stroke="#26221e" stroke-width="5" stroke-linecap="round"/><path d="M32 88h36v36H32z" fill="#fffdf6"/>${lab(50,111,'SHINE','#1f5688',15)}`],
 ['Dishwasher tablets',`<path d="M14 56h72v94H14z" fill="#5a2a72"/><path d="M14 56h72v15H14z" fill="#7b5aa3"/><path d="M14 82h72v32H14z" fill="#ffd42e"/>${lab(50,105,'TABS','#54266b',24)}<rect x="24" y="122" width="22" height="18" rx="3" fill="#fff"/><rect x="24" y="122" width="22" height="7" fill="#3f8fd2"/><rect x="54" y="122" width="22" height="18" rx="3" fill="#fff"/><rect x="54" y="122" width="22" height="7" fill="#3f8fd2"/>`],
 ['Fabric softener',`<path d="M26 56q0-10 12-10h24q12 0 12 10v82q0 12-12 12H38q-12 0-12-12z" fill="#e79ab4"/><rect x="34" y="20" width="32" height="26" rx="4" fill="#fff8e2"/><path d="M26 78h48v42H26z" fill="#fdf4f7"/>${lab(50,95,'SOFT|WASH','#7d1f43',18)}`]]};
// The welcome basket is filled with the shop's own drawings: [shelf, which one, x, y, size]. Back row first.
const BASKET=[['beauty',4,34,26,1.04],['food',1,86,14,1.08],['food',3,156,18,1.06],['house',3,218,28,1.04],['supps',0,28,92,.72],['skin',3,80,104,.78],['makeup',1,130,88,.86],['skin',1,190,60,.78]];
if($('#goods'))$('#goods').innerHTML=BASKET.map(([k,n,x,y,z],i)=>`<g transform="translate(${x} ${y}) scale(${z})"><g class="in1" style="--i:${i}">${DRAW[k][n][1]}</g></g>`).join('');
const tryShelf=()=>`<div class="shelves try">${DRAW[kind].map(([t,d])=>`<button class="goods" data-try="${t}"><svg viewBox="0 0 100 150" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${d}</svg><span class="lip"><span class="tag">${t}</span></span></button>`).join('')}</div>`;
// A real barcode for the bottom of the receipt.
function bars(code){
  const c=/^\d{12}$/.test(code)?'0'+code:code;if(!/^\d{13}$/.test(c))return '';
  const L=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'],P=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'][c[0]],inv=x=>[...x].map(b=>1-b).join('');
  let b='101';for(let i=1;i<7;i++)b+=P[i-1]==='L'?L[c[i]]:[...inv(L[c[i]])].reverse().join('');b+='01010';for(let i=7;i<13;i++)b+=inv(L[c[i]]);b+='101';
  return `<svg class="code" viewBox="0 0 95 30" preserveAspectRatio="none" aria-hidden="true">${[...b].map((x,i)=>x==='1'?`<rect x="${i}" width="1.03" height="30"/>`:'').join('')}</svg>`;
}
const TOOL={guide:'Ingredient guide',label:'Check a label',routine:'My routine',compare:'Compare',how:'How scoring works',data:'My data'};
const TIP={guide:'Look up any ingredient',label:'Photo or paste a list',routine:'Do they work together?',compare:'Up to 3 side by side',how:'What the numbers mean',data:'Back up or delete'};
const ICON={guide:'M5 4h10a4 4 0 014 4v12H9a4 4 0 01-4-4zM9 9h6M9 13h6',label:'M8 3h8v4l2 3v11H6V10l2-3zM9 13h6M9 17h6',routine:'M5 6l1.5 1.5L9 5M5 12l1.5 1.5L9 11M5 18l1.5 1.5L9 17M12 6h7M12 12h7M12 18h7',compare:'M12 4v16M8 20h8M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z',how:'M4 16a8 8 0 0116 0M12 16l4-5M4 20h16',data:'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4'};
const TOOLS=a=>`<div class="row tools">${a.map(k=>`<button class="btn" data-tool="${k}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg><span><b>${TOOL[k]}${k==='compare'&&cmp.length?` (${cmp.length})`:k==='routine'&&routine.length?` (${routine.length})`:''}</b><small>${TIP[k]}</small></span></button>`).join('')}</div>`;
const inside=v=>{document.body.classList.toggle('inside',v);here('')};
function kinds(){document.querySelectorAll('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.kind===kind));
  // Keep the chosen tab in view, without moving the page.
  const t=$('[data-kind][aria-pressed=true]'),bar=t?.parentElement;if(bar)bar.scrollLeft=t.offsetLeft-(bar.clientWidth-t.offsetWidth)/2;
}
// Lights up the page you are on in the bottom bar.
const here=id=>document.querySelectorAll('nav button').forEach(b=>b.id===id?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
function home(){run++;inside(false);here('homeNav');say('');$('#view').innerHTML=alertBar()+tryShelf()+'<section class="counter"><h2 class="aisle">Look closer</h2>'+TOOLS(Object.keys(TOOL))+'</section>'+(recent.length?`<h2 class="aisle">Checked before</h2>${shelf(recent.slice(0,8))}`:'')}
async function search(q){
  q=q.trim();if(!q)return home();
  if(/^\d[\d\s-]{6,}$/.test(q))return open_(q.replace(/\D/g,''),base(kind));
  inside(true);backTo={label:'Back to results',go:()=>search(q)};const n=++run;say('Searching…');$('#view').innerHTML=EMPTY;
  try{const a=await find(q,kind);if(n!==run)return;if(kind==='food')a.sort((x,y)=>(rank(y)!==null)-(rank(x)!==null));say(a.length?`${a.length} results for “${q}”`:`Nothing found for “${q}”. Try fewer words, or try another shelf.`);const e=Engine.find(q,3);$('#view').innerHTML=(e.length?`<div class="receipt slim"><h3>In the ingredient guide</h3>${e.map(x=>row(x.n,x.cls,x.l??x.f,`data-ing="${x.id}"`)).join('')}</div>`:'')+shelf(a)+(a.length?'':TOOLS(['label','guide']))}
  catch(e){if(n===run){$('#view').innerHTML='';say(e.message)}}
}
async function open_(code,k){
  inside(true);const n=++run;say('Loading…');$('#view').innerHTML='';
  try{
    let p=null;for(const x of [k,...Object.keys(HOST).filter(x=>x!==k)])if((p=await byCode(code,x))||/^(fda|nih|label)-/.test(code))break;
    if(!p)p=await official.barcode(code).catch(()=>null);
    await ready;
    if(n!==run)return;
    if(!p){say(`Barcode ${code} is not in the database yet. Try searching by name, or check its label.`);$('#view').innerHTML=TOOLS(['label']);return}
    say('');backTo={label:'Back to product',go:()=>{say('');product(p,++run)}};product(p,n);
    recent=[slim(p),...recent.filter(x=>x.code!==p.code)].slice(0,30);store('recent',recent);
  }catch(e){if(n===run)say(e.message)}
}
function product(p,n){
  const s=score(p),bad=avoided(p),ing=ingredients(p),supp=isSupp(p),food=p.kind==='food',nn=food?notes(p):[],text=title(p)+' , '+ing,sn=supp?hits(SUPP,text):[],house=p.kind==='house',r=analyze(p),kn=food||house?[]:hits(SKIN,ing),does=food||house?[]:hits(DOES,ing),nu=p.nutriments||{};
  const level={low:'low',moderate:'medium',high:'high'},cls={low:'great',moderate:'fair',high:'low'};
  const facts=[['fat','Fat'],['saturated-fat','Saturated fat'],['sugars','Sugars'],['salt','Salt'],['fiber','Fiber'],['proteins','Protein']].filter(([k])=>nu[k+'_100g']!==undefined&&nu[k+'_100g']!=='');
  const frag=ALLERGENS.filter(a=>word(ing,a));
  const acts=`<div class="acts"><button class="btn" id="save"></button><button class="btn quiet" id="cmpb"></button>${p.kind==='beauty'?'<button class="btn quiet" id="rout"></button>':''}<button class="btn quiet" id="rep">Report card</button></div>${p.mine?'<p class="meta">From a label you added. Saved only on this device.</p>':''}${p.source?`<p class="meta">Ingredients from: <a href="${esc(p.source.u)}" target="_blank" rel="noopener">${esc(p.source.n)}</a>${p.source.d?', '+esc(p.source.d):''}.${p.source.old?' <b>This version is no longer sold.</b>':''} Compare it with your package, because formulas change.</p>`:''}`;
  $('#view').innerHTML=`<div class="receipt"><p class="shop">SCF</p><div class="head">${img(p.image_front_small_url,title(p))}<div><h2>${esc(title(p))}</h2><p class="meta">${esc([brand(p),p.quantity].filter(Boolean).join(', '))}</p></div></div>
  ${changeCard(p)}
  ${bad.length?`<p class="note warn"><b>On your avoid list:</b> ${esc(bad.join(', '))}</p>`:''}
  ${s?`<div class="score ${s.cls}"><strong>${s.v}</strong><span${s.word.length>9?' class="long"':''}>${s.word}</span></div>${meter(s.v)}${acts}<h3>Why this score</h3><dl class="facts">${s.food?s.parts.map(x=>`<div><dt>${esc(x[0])}</dt><span class="dots"></span><dd>${x[1]} of ${x[2]}</dd></div>`).join(''):'<div><dt>Starts at</dt><span class="dots"></span><dd>100</dd></div>'}</dl>${s.food&&s.cuts.length?'<p class="meta">Ingredients that lowered the ingredient points:</p>':''}<dl class="facts">${s.cuts.slice(0,8).map(c=>`<div><dt><button class="lk" data-ing="${c.id}">${esc(c.name)}</button></dt><span class="dots"></span><dd>${s.food?esc(c.why):'-'+c.pts.toFixed(1)}</dd></div>`).join('')}${!s.food&&s.cuts.length>8?`<div><dt>${s.cuts.length-8} smaller ones</dt><span class="dots"></span><dd>-${s.cuts.slice(8).reduce((a,c)=>a+c.pts,0).toFixed(1)}</dd></div>`:''}</dl>${s.cuts.length?'':'<p class="meta">No rated ingredient took points off.</p>'}<p class="total"><span>Score</span><span>${s.v} of 100</span></p><p class="meta">${esc(s.notes.join(' '))} ${food?'This rates general nutrition and ingredients, not cancer risk.':`Rated as a product that is ${p.kind==='house'?'used for cleaning and rinsed away':CTX[ctxOf(p)]}.`} <button class="lk" data-tool="how">How scoring works</button></p>`:`<p class="note">${ing?'Too few of these ingredients are rated to give a fair score.':'No score yet, because the ingredient list is missing.'}</p>${acts}`}
  ${ing?'':'<div id="online"></div><button class="btn wide" id="addLabel">Add ingredients from the label</button>'}
  ${supp?`<h3>Before you take it</h3>${sn.length?`<ul>${sn.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'<p>Nothing on our short list was found. That does not mean it is proven safe.</p>'}<p><b>In cancer treatment, pregnant or on any medicine?</b> Ask your care team or a pharmacist first. Even vitamins can get in the way of treatment.</p><p class="meta">Supplements are usually not checked as strictly as medicines, and this app does not check doses.</p>`:''}
  ${house?'<h3>Good to know</h3><p><b>Never mix cleaning products,</b> above all bleach with ammonia or acids. It can make toxic gas.</p><p class="meta">Household labels often list only some ingredients. Follow the safety directions on the package.</p>':''}
  ${!food&&!house&&ing?`<h3>Good to know</h3>${kn.length?`<ul>${kn.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'<p>Nothing on our short caution list was found.</p>'}<p class="meta">Test new products on a small spot first. During radiation treatment, ask your care team before putting anything on treated skin.</p>${does.length?`<h3>What some ingredients do</h3><ul>${does.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}`:''}
  ${nn.length?`<h3>Cancer research notes</h3><ul>${nn.map(x=>`<li>${esc(x)}</li>`).join('')}</ul><p class="meta">IARC is the World Health Organization's cancer agency. Its groups show how strong the evidence is, not how likely one product is to harm you.</p>`:food&&!supp?'<h3>Cancer research notes</h3><p>Nothing on our short list was found. That does not mean a product is proven safe.</p>':''}
  ${food&&!supp&&facts.length?`<h3>In 100 g or 100 ml</h3><dl class="facts">${facts.map(([k,l])=>{const v=p.nutrient_levels?.[k];return `<div><dt>${l}</dt><span class="dots"></span><dd>${esc(+(+nu[k+'_100g']).toFixed(2))} g${level[v]?` <b class="${cls[v]}">${level[v]}</b>`:''}</dd></div>`}).join('')}</dl>`:''}
  ${food&&additives(p).length?`<h3>Additives</h3><p>${esc(additives(p).map(t=>tag(t).toUpperCase()).join(', '))}</p><p class="meta">An additive is not automatically harmful.</p>`:''}
  ${food&&p.allergens_tags?.length?`<h3>Allergens listed</h3><p>${esc(p.allergens_tags.map(tag).join(', '))}</p>`:''}
  ${!food&&ing?`<h3>Fragrance allergens</h3><p>${frag.length?esc(frag.join(', '))+'. These can bother some people with sensitive skin.':'None of the common ones we check were found.'}${!frag.length&&/parfum|fragrance/i.test(ing)?' It does list fragrance, which can hide other ingredients.':''}</p>`:''}
  ${usage(p)}${inside2(p)}
  ${r?.total?`<h3>Every ingredient</h3><p class="meta">${r.known} of ${r.total} rated. Tap one to see the details. Higher is safer.</p>${mix(r)}${ingredientRows(r)}`:''}
  <h3>${r?.total?'As written on the label':'Ingredients'}</h3><p class="ing">${esc(ing||'Not listed yet. Check the package.')}</p>
  ${about(p)}
  ${p.mine||/^(fda|nih)-/.test(p.code)?'':bars(p.code)+`<p class="meta num">${esc(p.code)}</p>`}</div>
  <div id="better"></div>`;
  const b=$('#save'),has=()=>saved.some(x=>x.code===p.code),label=()=>b.textContent=has()?'Remove from saved':'Save product';label();
  b.onclick=()=>{saved=has()?saved.filter(x=>x.code!==p.code):[watch(p),...saved];store('saved',saved);label();toast(has()?'Saved to your list':'Removed from your list')};
  $('#rep').onclick=()=>{showReport(p);scrollTo(0,0)};
  if($('#rout')){const rb=$('#rout'),rl=()=>rb.textContent=inRoutine(p.code)?'Remove from routine':'Add to routine';rl();rb.onclick=()=>{toggleRoutine(p);rl()}}
  if($('#seen'))$('#seen').onclick=()=>{const s=saved.find(x=>x.code===p.code);s.was=[{ing:s.ing,at:s.at},...(s.was||[])].slice(0,5);s.ing=ingredients(p);s.at=Date.now();delete s.changed;store('saved',saved);toast('Updated');product(p,++run)};
  if($('#vers'))$('#vers').onclick=()=>versions(p,run);
  const cb=$('#cmpb'),cl=()=>cb.textContent=inCmp(p.code)?`Compare now (${cmp.length})`:'Compare';cl();
  cb.onclick=()=>{if(inCmp(p.code)){showCompare();scrollTo(0,0)}else{toggleCmp(p);cl();toast('Added to compare');say(cmp.length>1?'Added. Tap Compare now to see them side by side.':'Added. Open another product and tap Compare.')}};
  if(!ing)findList(p,n);
  if($('#addLabel'))$('#addLabel').onclick=()=>{showLabel({name:title(p),kind:supp?'supps':food?'food':house?'house':kind==='food'||kind==='supps'||kind==='house'?'skin':kind});scrollTo(0,0)};
  showBetter(p,s,n);
}
const EMPTYSHELF=`<div class="bare"><svg viewBox="0 0 160 110" aria-hidden="true"><path d="M45 46L70 12M115 46L90 12" fill="none" stroke="#a39874" stroke-width="6" stroke-linecap="round"/><path d="M18 44h124l-14 62H32z" fill="#c8372b"/><path d="M12 40h136v12H12z" fill="#a32a20"/><path d="M50 62v34M70 62v34M90 62v34M110 62v34" stroke="#f6efdc" stroke-width="6" stroke-linecap="round"/></svg><span class="lip"><span class="tag"><span class="t"><b>Your basket is empty</b>Open a product and tap Save product.</span></span></span></div><div class="row lead"><button class="btn" data-go="food">Find a product</button></div>`;
function showSaved(){run++;inside(true);here('saved');say('');$('#view').innerHTML=`<h2 class="aisle">Saved products</h2>${saved.length?shelf(saved)+'<p class="lead">SCF looks for ingredient changes once a day when you open it.</p><div class="row lead"><button class="btn" id="chk">Check for changes now</button></div>':EMPTYSHELF}`;if($('#chk'))$('#chk').onclick=e=>{e.target.disabled=true;checkSaved(true)}}
function showSettings(){
  run++;inside(true);here('settings');say('');
  const C=[['','Any country'],['en:united-states','United States'],['en:canada','Canada'],['en:united-kingdom','United Kingdom'],['en:france','France'],['en:germany','Germany'],['en:spain','Spain'],['en:italy','Italy'],['en:australia','Australia'],['en:saudi-arabia','Saudi Arabia'],['en:united-arab-emirates','United Arab Emirates'],['en:morocco','Morocco']];
  $('#view').innerHTML=`<div class="receipt"><p class="shop">SCF</p><h2>Settings</h2><h3>Ingredients I avoid</h3><form id="af"><input type="text" id="aw" placeholder="For example, peanut" aria-label="Ingredient to avoid"><button class="btn">Add</button></form><div class="row">${avoid.map((w,i)=>`<button class="btn quiet" data-rm="${i}">Remove ${esc(w)}</button>`).join('')}</div><p class="meta">This looks for the exact word in the listed ingredients, so it can miss things. For allergies, always read the package.</p><h3>Country for better options</h3><select id="country" aria-label="Country">${C.map(([v,l])=>`<option value="${v}"${v===country?' selected':''}>${l}</option>`).join('')}</select><h3>History</h3><button class="btn quiet" id="clear">Clear recent products</button>${dataBox()}</div>`;wireData();
  $('#af').onsubmit=e=>{e.preventDefault();const w=$('#aw').value.trim().toLowerCase();if(w&&!avoid.includes(w)){avoid.push(w);store('avoid',avoid)}showSettings()};
  $('#country').onchange=e=>{country=e.target.value;store('country',country)};
  $('#clear').onclick=()=>{recent=[];store('recent',recent);say('Recent products cleared.')};
}

// ---------- barcode reader, loaded only when needed ----------
const VERSION='v15';
let reader,busy=false,zx;
const FORMATS=['EAN13','EAN8','UPCA','UPCE'];
// Short UPC codes are squeezed. The databases use the full number.
const longCode=(t,f)=>{if(!/UPC-?E/i.test(f)||t.length!==8)return t;const d=t.slice(1,7),e=+d[5];return t[0]+(e<3?d.slice(0,2)+e+'0000'+d.slice(2,5):e===3?d.slice(0,3)+'00000'+d.slice(3,5):e===4?d.slice(0,4)+'00000'+d[4]:d.slice(0,5)+'0000'+e)+t[7]};
const lib=()=>zx||=new Promise((ok,no)=>{const s=document.createElement('script');s.src='barcode/zxing.js?'+VERSION;s.onload=ok;s.onerror=()=>no(Error());document.head.append(s)}).then(()=>ZXingWASM.prepareZXingModule({overrides:{locateFile:f=>new URL('barcode/'+f,document.baseURI).href},fireImmediately:true})).catch(e=>{zx=null;throw e});
// Reads one picture or video frame. sx, sy, sw, sh is the part to look at; max is the widest size to use.
const cv=document.createElement('canvas');
// Makes soft edges crisper, for cameras that can't focus up close.
function sharpen(im,r){
  const d=im.data,w=im.width,h=im.height,g=new Float32Array(w*h),sum=new Float64Array(w+1);
  for(let i=0;i<g.length;i++)g[i]=d[i*4]*.3+d[i*4+1]*.59+d[i*4+2]*.11;
  for(let y=0;y<h;y++){const o=y*w;for(let x=0;x<w;x++)sum[x+1]=sum[x]+g[o+x];
    for(let x=0;x<w;x++){const a=Math.max(0,x-r),b=Math.min(w,x+r+1),v=g[o+x]+3*(g[o+x]-(sum[b]-sum[a])/(b-a)),i=(o+x)*4;d[i]=d[i+1]=d[i+2]=v}}
  return im;
}
async function decode(src,sx,sy,sw,sh,max,soft){
  const z=Math.min(1,max/Math.max(sw,sh));cv.width=Math.round(sw*z);cv.height=Math.round(sh*z);
  const x=cv.getContext('2d',{willReadFrequently:true});x.drawImage(src,sx,sy,sw,sh,0,0,cv.width,cv.height);
  const px=x.getImageData(0,0,cv.width,cv.height),r=(await ZXingWASM.readBarcodes(soft?sharpen(px,soft):px,{formats:FORMATS,tryHarder:true,maxNumberOfSymbols:1})).find(b=>b.isValid!==false&&b.text);
  return r?longCode(r.text,r.format):null;
}
// Flash: only some phones and browsers let a website use the light, so the button shows only when it can work.
const camTrack=()=>$('#reader video')?.srcObject?.getVideoTracks()[0];
const flashUI=on=>{const b=$('#flash');b.setAttribute('aria-pressed',on);b.lastElementChild.textContent=on?'Flash off':'Flash on'};
const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
// Settings are sent together, because each call replaces the ones before it.
async function tune(t,on){
  const z=t.getCapabilities?.().zoom,zoom=IOS&&z?.max>=2?{zoom:2}:{},torch=on===undefined?{}:{torch:on};
  if(!Object.keys({...zoom,...torch}).length)return;
  try{await t.applyConstraints({...SIZE,advanced:[{...zoom,...torch}]})}
  catch(e){if(on===undefined)return;await t.applyConstraints({advanced:[torch]})}
}
const hasLight=t=>!!t?.getCapabilities?.().torch;
async function findFlash(r){
  // Some phones report the light a moment after the camera opens.
  for(const ms of [0,500,1500]){
    await pause(ms);if(reader!==r)return;
    if(hasLight(camTrack())||r.light){$('#flash').hidden=false;return}
  }
  say("Hold the barcode about 10 inches away, then move slowly closer. This browser doesn't let websites use the flash. Too dark? Tap Photo and use your camera's flash.");
}
async function light(on){
  const t=camTrack();if(!t)return false;
  if(on&&!hasLight(t))return false;
  try{await tune(t,on)}catch{return false}
  await pause(150);return !on||t.getSettings?.().torch!==false;
}
$('#flash').onclick=async()=>{
  const me=reader,b=$('#flash'),on=b.getAttribute('aria-pressed')!=='true';if(!me||me.wait)return;me.wait=true;
  try{
    let ok=await light(on);
    // This camera can't use the light, so go back to the one that can.
    if(!ok&&on&&me.cams?.length>1&&me.cam!==0){await useCamera(me,0);for(const ms of [100,500,1000]){await pause(ms);if(reader!==me)return;if(ok=await light(true))break}}
    if(reader!==me)return;
    if(ok)flashUI(on);else{b.hidden=true;say(`The flash didn't turn on. Tap Photo and use your camera's flash. Details: ${VERSION}, ${camTrack()?.label||'camera'}, light ${hasLight(camTrack())?'found':'not offered'}`)}
  }catch{if(reader===me)say('The flash made the camera stop. Tap Scan to start again.')}finally{me.wait=false}
};
$('#lens').onclick=async()=>{
  const me=reader;if(!me||me.wait||!(me.cams?.length>1))return;me.wait=true;
  try{await useCamera(me,(me.cam+1)%me.cams.length);flashUI(false);if(reader===me)say(`Using ${camTrack()?.label||'another camera'}. Hold the barcode where it looks sharp.`)}catch{if(reader===me)say('That camera did not open. Tap Switch camera again.')}
  me.wait=false;
};
async function stop(){const r=reader;reader=null;$('#stop').hidden=$('#flash').hidden=$('#lens').hidden=true;flashUI(false);r?.stream?.getTracks().forEach(t=>t.stop());$('#reader').textContent='';document.body.classList.remove('cam')}
// iPhones with several back cameras: the combined one can switch lenses to focus up close. The plain one can't.
const SIZE={width:{ideal:1920},height:{ideal:1080}};
const IOS=/iPhone|iPad/.test(navigator.userAgent)||navigator.maxTouchPoints>1&&/Mac/.test(navigator.platform);
const getCam=v=>navigator.mediaDevices.getUserMedia({audio:false,video:{...SIZE,...v}});
const end=st=>st?.getTracks().forEach(t=>t.stop());
// me.cams[0] is the phone's normal back camera.
async function useCamera(me,i){
  end(me.stream);let st;
  try{st=await getCam(me.cams[i]?{deviceId:{exact:me.cams[i]}}:{facingMode:'environment'});me.cam=i}
  catch{st=await getCam({facingMode:'environment'});me.cam=0}
  if(reader!==me){end(st);return st}
  me.stream=st;await tune(st.getVideoTracks()[0]).catch(()=>{});
  const v=$('#reader video');if(v){v.srcObject=st;await v.play()}
  return st;
}
async function openCamera(me){
  const st=me.stream=await getCam({facingMode:'environment'}),t=st.getVideoTracks()[0];me.cam=0;me.cams=[t.getSettings?.().deviceId||''];
  if(!IOS)return st;
  me.light=hasLight(t);
  const all=(await navigator.mediaDevices.enumerateDevices().catch(()=>[])).filter(d=>d.kind==='videoinput'),best=all.find(d=>/triple/i.test(d.label))||all.find(d=>/dual wide/i.test(d.label)),wide=all.find(d=>/ultra/i.test(d.label));
  for(const d of [best,wide])if(d&&d.label!==t.label&&!me.cams.includes(d.deviceId))me.cams.push(d.deviceId);
  if(best&&me.cams[1]===best.deviceId&&reader===me)return useCamera(me,1);
  await tune(t).catch(()=>{});return st;
}
async function scan(){
  if(busy)return;busy=true;inside(true);scrollTo(0,0);await stop();say('Starting camera…');document.body.classList.add('cam');const me=reader={};
  try{
    const ready=lib();ready.catch(()=>{});
    const stream=await openCamera(me);
    if(reader!==me){stream.getTracks().forEach(t=>t.stop());busy=false;return}
    const v=document.createElement('video');v.muted=v.playsInline=v.autoplay=true;v.setAttribute('playsinline','');v.srcObject=stream;$('#reader').replaceChildren(v,document.createElement('i'));$('#stop').hidden=false;$('#lens').hidden=!(me.cams.length>1);
    await v.play();await ready;if(reader!==me){busy=false;return}
    say('Hold the barcode about 10 inches away, then move closer.');findFlash(me);watchCode(v,me);
  }catch(e){if(reader===me||!reader){await stop();say((!window.isSecureContext||location.protocol==='file:'?'The camera only works on the online version. Type the barcode number, or use Barcode photo.':e.name==='NotAllowedError'?'SCF needs the camera. Allow it in your browser settings, or type the barcode number.':"The camera didn't start. Try again, or type the barcode number.")+` Details: ${VERSION}, ${e.name||'error'} ${String(e.message||'reader did not load').slice(0,90)}`)}}
  busy=false;
}
// Looks at the part of the video you can see until the same code is read twice.
async function watchCode(v,me){
  let last='',n=0,err='';const t0=Date.now();let tip=false;
  while(reader===me){
    let t=null;const w=v.videoWidth,h=v.videoHeight;
    if(w&&v.readyState>1){const k=Math.min(w/4,h/3),sw=k*4,sh=k*3;const m=n++%4;try{t=await decode(v,(w-sw)/2,(h-sh)/2,sw,sh,m%2?800:1280,[0,0,8,5][m])}catch(e){err=e.name+' '+String(e.message).slice(0,60)}}
    if(reader!==me)return;
    if(t&&t===last){navigator.vibrate?.(60);await stop();return open_(t,base(kind))}
    if(t)last=t;
    if(!tip&&Date.now()-t0>9000){tip=true;const k=v.srcObject?.getVideoTracks()[0],q=k?.getSettings?.()||{};say(`Still looking. Move back until the lines look sharp${me.cams?.length>1?', or tap Switch camera':''}. Or tap Photo, then Take Photo. Details: ${VERSION}, ${k?.label||'camera'}, ${w}x${h}, zoom ${q.zoom||'none'}, ${n} tries${err?', '+err:''}`)}
    await new Promise(ok=>setTimeout(ok,t?30:90));
  }
}
$('#file').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f||busy)return;busy=true;await stop();say('Reading barcode…');
  try{
    await lib();const im=await createImageBitmap(f),w=im.width,h=im.height;let t=null;
    for(const [m,q] of [[1600,0],[900,0],[2600,0],[1280,8],[800,5]])if(t=await decode(im,0,0,w,h,m,q))break;
    // A small barcode in a big photo: look closer, piece by piece.
    for(let i=0;i<9&&!t;i++)t=await decode(im,w*(i%3)/4,h*Math.floor(i/3)/4,w/2,h/2,1600);
    if(!t)throw Error();open_(t,base(kind));
  }catch{say("Couldn't read that barcode. Try a closer, sharper photo, or type the number. Is it an ingredient list? Tap Check a label.");inside(true);$('#view').innerHTML=TOOLS(['label'])}
  busy=false;
};
$('#form').onsubmit=e=>{e.preventDefault();stop();search($('#q').value)};
$('#home').onclick=$('#homeNav').onclick=()=>{stop();$('#q').value='';home()};
$('#scan').onclick=()=>FILE?$('#file').click():scan();$('#stop').onclick=()=>{stop();say('')};$('#photo').onclick=()=>$('#file').click();
$('#saved').onclick=()=>{stop();showSaved()};$('#settings').onclick=()=>{stop();showSettings()};
document.querySelectorAll('[data-kind]').forEach(b=>b.onclick=()=>{kind=b.dataset.kind;store('kind',kind);kinds();if($('#q').value.trim())search($('#q').value);else if(!document.body.classList.contains('inside'))home()});
$('#view').addEventListener('click',e=>{const t=e.target.closest('[data-try]');if(t){$('#q').value=t.dataset.try;search(t.dataset.try)}
  const c=e.target.closest('[data-code]'),r=e.target.closest('[data-rm]');if(c){open_(c.dataset.code,c.dataset.k);scrollTo(0,0)}if(r){avoid.splice(+r.dataset.rm,1);store('avoid',avoid);showSettings()}});
if(!DRAW[kind])kind='food';

