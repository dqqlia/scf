// Extra screens: ingredient guide, ingredient page, label check, comparison and the scoring guide.
// Uses the helpers in app.js and the engine in engine.js.
const chip=s=>{const r=Engine.risk(s);return `<span class="n ${r?r[1]:'none'}" aria-label="${r?s+' out of 100':'Not rated'}">${r?s:'?'}</span>`};
const total=v=>`<span class="n ${Engine.band(v)[1]}">${v}</span>`; // a whole product, in its own colors
// Where a score sits between 0 and 100.
const meter=v=>`<div class="meter" aria-hidden="true"><i style="left:${v}%"></i><div><b class="low"></b><b class="poor"></b><b class="fair"></b><b class="good"></b><b class="great"></b></div><p><span>0</span><span>Higher is safer</span><span>100</span></p></div>`;
// How many ingredients fall in each group.
function mix(r){
  const n={great:0,fair:0,low:0,none:0};for(const x of r.rows){const v=x.entry?x.score:null;n[v==null?'none':v>=75?'great':v>=50?'fair':'low']++}
  const L=[['great','score 75 or more'],['fair','50 to 74'],['low','under 50'],['none','not rated']].filter(([k])=>n[k]);
  return `<div class="mix" aria-hidden="true">${L.map(([k])=>`<i class="${k}" style="flex:${n[k]}"></i>`).join('')}</div><ul class="key">${L.map(([k,l])=>`<li><i class="${k}"></i><b>${n[k]}</b> ${l}</li>`).join('')}</ul>`;
}
const EV={strong:'Strong: well studied in people',moderate:'Moderate: some good studies or safety reviews',limited:'Limited: few studies'};
const CLAIM={proven:'Proven',likely:'Likely',limited:'Limited evidence',theory:'Theoretical',none:'Not a known concern'};
const claim=c=>c?`<b>${CLAIM[c[0]]}.</b> ${esc(c[1])}`:'<b>Nothing noted.</b> Our notes have no specific concern here. That is not proof of zero risk.';
const link=(u,t)=>`<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
const row=(name,meta,s,attr)=>`<button class="ir" ${attr}><span><b>${esc(name)}</b><small>${esc(meta)}</small></span>${chip(s)}</button>`;
const CTX={leave:'left on skin',rinse:'washed off',eat:'eaten'};
let backTo=null; // where "Back" goes from an ingredient page
const backBtn=()=>backTo?`<button class="btn back" id="back">${esc(backTo.label)}</button>`:'';
const wireBack=()=>{const b=$('#back');if(b)b.onclick=()=>{backTo.go();scrollTo(0,0)}};

function ingredientRows(r){
  return r.rows.map(x=>x.entry?row(x.text,`${x.entry.cls}, ${x.amount}${x.score==null?`, not rated for being ${CTX[r.ctx]}`:''}`,x.score,`data-ing="${esc(x.entry.id)}"`):row(x.text,'Not rated yet. Tap to look it up.',null,`data-unknown="${esc(x.text)}"`)).join('');
}
function showIng(id){
  const e=Engine.get(id);if(!e)return;run++;inside(true);say('');
  const main=e.l??e.f,r=Engine.risk(main),rows=[['Left on skin',e.l],['Washed off',e.r],['Eaten',e.f]].filter(x=>x[1]!=null);
  $('#view').innerHTML=`<div class="receipt"><p class="shop">SCF</p><h2>${esc(e.n)}</h2><p class="meta">${esc(e.cls)}</p>${backBtn()}
  <div class="score ${r[1]}"><strong>${main}</strong><span${r[0].length>6?' class="long"':''}>${r[0]} risk</span></div>${meter(main)}
  <dl class="facts">${rows.map(([l,v])=>`<div><dt>${l}</dt><span class="dots"></span><dd>${v}, ${Engine.risk(v)[0].toLowerCase()} risk</dd></div>`).join('')}</dl><p class="meta">Out of 100, and higher is safer. The big number is for ${e.l!=null?'products left on skin':'eating it'}.</p>
  <h3>What it does</h3><p>${esc(e.w)}</p>${e.b?`<p><b>Benefit:</b> ${esc(e.b)}</p>`:''}
  <h3>Possible side effects</h3><p>${esc(e.se)}</p>
  <h3>Irritation and allergy</h3><p>${e.act?'<b>Known problem.</b> ':''}${esc(e.sk)}</p>
  <h3>Hormones</h3><p>${claim(e.h)}</p>
  <h3>Cancer</h3><p>${claim(e.c)}</p>
  ${e.l!=null?`<h3>Clogged pores</h3><p>${e.co!=null?`${e.co} of 5. ${e.co>2?'More likely to clog pores.':e.co?'Less likely to clog pores.':'Not expected to clog pores.'} <span class="meta">These numbers come mostly from old rabbit-ear tests or general use, so they are a rough guide.</span>`:'No reliable rating found.'}</p>`:''}
  <h3>OK for every day?</h3><p>${esc(e.d)}</p>${e.rule?`<h3>Rules</h3><p>${esc(e.rule)}</p>`:''}
  <h3>How good is the evidence?</h3><p>${EV[e.ev]}</p>
  ${e.refs.length?`<h3>References</h3><ol>${e.refs.map(k=>{const x=Engine.ref(k);return `<li>${link(x.u,x.t)}<br><span class="meta">${esc(x.s)}</span></li>`}).join('')}</ol><p class="meta">These are for the topic as a whole. A paper may cover a group of related ingredients.</p>`:'<h3>References</h3><p>No paper has been picked for this one yet, so treat the score as a general guide.</p>'}
  <h3>Look it up live</h3><div class="acts"><button class="btn" id="pm">Search PubMed</button><button class="btn quiet" id="pc">Hazard labels</button></div><div id="live"></div>
  ${e.aka.length?`<h3>Also covers</h3><p class="ing">${esc(e.aka.join(', '))}</p>`:''}</div>`;
  wireBack();wireLive(e.n);
}
function showUnknown(name){
  run++;inside(true);say('');
  $('#view').innerHTML=`<div class="receipt"><p class="shop">SCF</p><h2>${esc(name)}</h2><p class="note"><b>Not rated yet.</b> We have no score for this one, and we won't guess. You can look at real research below.</p>${backBtn()}<h3>Look it up live</h3><div class="acts"><button class="btn" id="pm">Search PubMed</button><button class="btn quiet" id="pc">Hazard labels</button></div><div id="live"></div></div>`;
  wireBack();wireLive(name);
}
function wireLive(name){
  const n=run,box=$('#live'),go=(f,wait)=>async()=>{box.innerHTML=`<p>${wait}</p>`;let h;try{h=await f(name)}catch{h='<p>That database did not answer. Try again in a minute.</p>'}if(n===run)box.innerHTML=h};
  $('#pm').onclick=go(pubmed,'Searching PubMed…');$('#pc').onclick=go(hazards,'Checking PubChem…');
}
const plain=n=>n.replace(/\(.*?\)/g,' ').replace(/["[\]]/g,' ').replace(/\s+/g,' ').trim();
async function pubmed(name){
  const E='https://eutils.ncbi.nlm.nih.gov/entrez/eutils/',q=`"${plain(name)}"[Title/Abstract] AND (safety[Title/Abstract] OR toxicity[Title/Abstract] OR allergy[Title/Abstract] OR adverse[Title/Abstract])`;
  const s=(await get(`${E}esearch.fcgi?${new URLSearchParams({db:'pubmed',term:q,retmode:'json',retmax:6,sort:'relevance'})}`)).esearchresult||{},ids=s.idlist||[];
  const more=`<p>${link('https://pubmed.ncbi.nlm.nih.gov/?term='+encodeURIComponent(q),'See all on PubMed')}</p>`;
  if(!ids.length)return '<p>PubMed found no safety papers for this name.</p>'+more;
  const d=(await get(`${E}esummary.fcgi?${new URLSearchParams({db:'pubmed',id:ids.join(','),retmode:'json'})}`)).result||{};
  return `<p>${esc((+s.count).toLocaleString('en-US'))} papers found. Top matches:</p><ol>${ids.filter(i=>d[i]).map(i=>`<li>${link(`https://pubmed.ncbi.nlm.nih.gov/${i}/`,d[i].title)}<br><span class="meta">${esc([d[i].source,(d[i].pubdate||'').slice(0,4)].filter(Boolean).join(', '))}</span></li>`).join('')}</ol><p class="meta">Picked by PubMed's search, not checked by us. They do not change the score.</p>`+more;
}
async function hazards(name){
  const P='https://pubchem.ncbi.nlm.nih.gov/rest/',c=(await get(`${P}pug/compound/name/${encodeURIComponent(plain(name))}/cids/JSON`)).IdentifierList?.CID?.[0];
  if(!c)return '<p>PubChem has no single chemical with this name. That is normal for mixtures, oils and extracts.</p>';
  const page=link('https://pubchem.ncbi.nlm.nih.gov/compound/'+c,'Open it on PubChem'),j=await get(`${P}pug_view/data/compound/${c}/JSON?heading=GHS+Classification`),set=new Map();
  (function walk(o){if(Array.isArray(o))o.forEach(walk);else if(o&&typeof o==='object'){if(typeof o.String==='string'){const m=o.String.match(/^(H\d{3}\w*)[^:]*:\s*(.+?)\s*(\[|$)/);if(m&&!set.has(m[1]))set.set(m[1],m[2])}Object.values(o).forEach(walk)}})(j.Record||{});
  return (set.size?`<ul>${[...set].slice(0,10).map(([k,t])=>`<li>${esc(t)} <span class="meta">(${esc(k)})</span></li>`).join('')}</ul><p class="meta">These warnings are for the <b>pure, undiluted chemical</b>, as reported by companies to ECHA and others. They do not mean a finished product does this.</p>`:'<p>No hazard warnings are listed for it on PubChem.</p>')+`<p>${page}</p>`;
}

// ---------- ingredient guide ----------
function showGuide(q=''){
  run++;inside(true);say('');backTo={label:'Back to the guide',go:()=>showGuide($guide)};
  $('#view').innerHTML=`<div class="receipt"><p class="shop">SCF</p><h2>Ingredient guide</h2><p class="meta">${Engine.all().length} ingredient entries, covering many more names. Higher scores are safer.</p><input type="search" id="gq" placeholder="For example, niacinamide" aria-label="Search ingredients" value="${esc(q)}"><div id="gl"></div></div>`;
  const draw=()=>{$guide=$('#gq').value;const w=$guide.trim(),a=w?Engine.find(w):Engine.all().slice().sort((x,y)=>x.n.localeCompare(y.n,'en',{numeric:true}));
    $('#gl').innerHTML=a.length?a.map(e=>row(e.n,e.cls,e.l??e.f,`data-ing="${e.id}"`)).join(''):`<p>Not in our guide yet.</p>${row(w,'Look it up in real research',null,`data-unknown="${esc(w)}"`)}`};
  $('#gq').oninput=draw;draw();
}
let $guide='';

// ---------- label check ----------
let labels=load('labels',[]);
const KINDS=[['food','Food or drink'],['supps','Supplement'],['skin','Skincare'],['makeup','Makeup'],['beauty','Hair, body or hygiene'],['house','Household']];
let fromPhoto=false;
function showLabel(pre={}){
  fromPhoto=!!pre.photo;
  run++;inside(true);say('');
  $('#view').innerHTML=`<div class="receipt"><p class="shop">SCF</p><h2>Check a label</h2><p>Take a clear photo of the ingredient list, or paste it in.</p><button class="btn wide" id="lp">Ingredient photo</button>
  <h3>Name</h3><input type="text" id="ln" placeholder="For example, my face cream" aria-label="Product name" value="${esc(pre.name||'')}">
  <h3>Type</h3><select id="lk" aria-label="Product type">${KINDS.map(([v,l])=>`<option value="${v}"${v===(pre.kind||kind)?' selected':''}>${l}</option>`).join('')}</select>
  <h3>Ingredients</h3><textarea id="lt" rows="8" aria-label="Ingredients" placeholder="Water, glycerin, …">${esc(pre.text||'')}</textarea><p class="meta">Photos can be misread, so compare the text with the package before you check it. The photo never leaves your phone.</p><button class="btn wide" id="lc">Check ingredients</button></div>`;
  $('#lp').onclick=()=>$('#labelFile').click();
  $('#lc').onclick=()=>{
    const text=$('#lt').value.trim(),k=$('#lk').value;if(!Engine.parse(text).length)return say('Add the ingredient list first.');
    const p={code:'label-'+Date.now(),kind:base(k),supp:k==='supps',tab:k,product_name:$('#ln').value.trim()||'My label',brands:'',ingredients_text:text,categories_tags:[],mine:true,ocr:fromPhoto};
    labels=[p,...labels].slice(0,30);store('labels',labels);open_(p.code,p.kind);scrollTo(0,0);
  };
}
let ocr;
const ocrLib=()=>window.Tesseract?Promise.resolve():new Promise((ok,no)=>{const s=document.createElement('script');s.src='ocr/tesseract.min.js';s.onload=ok;s.onerror=()=>no(Error());document.head.append(s)});
async function readLabel(f){
  await ocrLib();const u=x=>new URL('ocr/'+x,location.href).href;
  ocr??=Tesseract.createWorker('eng',1,{workerPath:u('worker.min.js'),corePath:u('').replace(/\/$/,''),langPath:u('').replace(/\/$/,''),logger:m=>{if(m.status==='recognizing text')say(`Reading label… ${Math.round(m.progress*100)}%`)}});
  let w;try{w=await ocr}catch(e){ocr=null;throw e}
  // Shrink huge phone photos and drop the color; both help the reader.
  const b=await createImageBitmap(f),k=Math.min(2.5,2200/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=b.width*k;c.height=b.height*k;const x=c.getContext('2d');x.filter='grayscale(1) contrast(1.25)';x.drawImage(b,0,0,c.width,c.height);
  return (await w.recognize(c)).data;
}
$('#labelFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f||busy)return;busy=true;
  const pre={name:$('#ln')?.value,kind:$('#lk')?.value};say('Getting the label reader ready. The first time can take a minute…');
  try{const d=await readLabel(f),t=d.text.replace(/\s*\n\s*/g,' ').trim();showLabel({...pre,text:t,photo:true});say(t.length<8?"Couldn't find any words. Try a closer, brighter photo.":d.confidence<65?'This photo was hard to read. Please fix the text below.':'Done. Check the text below, then tap Check ingredients.')}
  catch{say("Couldn't read that photo. Try again, or paste the ingredients.")}
  busy=false;
};

// ---------- comparison ----------
let cmp=load('cmp',[]);
const inCmp=c=>cmp.some(x=>x.code===c);
function toggleCmp(p){cmp=inCmp(p.code)?cmp.filter(x=>x.code!==p.code):[slim(p),...cmp].slice(0,3);store('cmp',cmp)}
async function showCompare(){
  inside(true);const n=++run;if(!cmp.length){say('');$('#view').innerHTML='<div class="receipt"><p class="shop">SCF</p><h2>Compare</h2><p>Nothing here yet. Open a product and tap <b>Compare</b>, then do the same with another one.</p></div>';return}
  say('Loading…');$('#view').innerHTML='';
  const got=await Promise.all(cmp.map(c=>byCode(c.code,c.kind).catch(()=>null)));await ready;if(n!==run)return;say('');
  const a=got.map((p,i)=>p?{p,s:score(p),r:analyze(p)}:{p:cmp[i],s:null,r:null,gone:true}),ok=a.filter(x=>x.r?.enough),best=ok.slice().sort((x,y)=>y.r.v-x.r.v),types=new Set(ok.map(x=>x.r.ctx));
  const verdict=a.length<2?'Add one more product to compare.':ok.length<2?'Not enough ingredient information to pick one.':types.size>1?'These are used in different ways, so there is no fair winner.':best[0].r.v-best[1].r.v<4?'Too close to call. Their ingredient scores are almost the same.':`${title(best[0].p)} has the better ingredient profile.`;
  const line=(l,f)=>`<tr><th scope="row">${l}</th>${a.map(x=>`<td>${x.gone?'?':f(x)}</td>`).join('')}</tr>`,cnt=(x,t)=>x.r?.total?x.r.rows.filter(t).length:'?';
  $('#view').innerHTML=`<div class="receipt"><p class="shop">SCF</p><h2>Compare</h2><p class="note"><b>${esc(verdict)}</b></p><table><thead><tr><td></td>${a.map(x=>`<th scope="col">${img(x.p.image_front_small_url,title(x.p))}${esc(title(x.p))}</th>`).join('')}</tr></thead><tbody>
  ${line('Overall score',x=>x.s?total(x.s.v):'None')}${line('Ingredient score',x=>x.r?.enough?total(x.r.v):'None')}${line('Rated',x=>x.r?.total?`${x.r.known} of ${x.r.total}`:'No list')}
  ${line('High risk',x=>cnt(x,y=>y.score!=null&&y.score<40))}${line('Moderate risk',x=>cnt(x,y=>y.score>=40&&y.score<65))}
  ${line('Known irritants or allergens',x=>x.r?.total&&x.r.ctx!=='eat'?cnt(x,y=>y.entry&&(y.entry.act||y.entry.cls==='Fragrance ingredient')):'Not checked')}
  ${line('Biggest concern',x=>x.r?.cuts[0]?`<button class="lk" data-ing="${x.r.cuts[0].r.entry.id}">${esc(x.r.cuts[0].r.entry.n)}</button>`:x.r?.total?'None found':'?')}
  </tbody></table><div class="row">${a.map(x=>`<button class="btn quiet" data-uncmp="${esc(x.p.code)}">Remove ${esc(title(x.p).slice(0,24))}</button>`).join('')}</div><p class="meta">The winner is picked by ingredients only. For food, look at the overall score too, because it includes nutrition.${a.some(x=>x.gone)?' One product could not load. Try again in a minute.':''}</p></div>${shelf(a.map(x=>x.p))}`;
  backTo={label:'Back to compare',go:showCompare};
}

// ---------- how it works ----------
function showHow(){
  run++;inside(true);say('');
  const B=[['90 to 100','Excellent','great'],['75 to 89','Good','good'],['50 to 74','Moderate concerns','fair'],['25 to 49','Poor','poor'],['0 to 24','Very concerning','low']];
  $('#view').innerHTML=`<div class="receipt"><p class="shop">SCF</p><h2>How scoring works</h2><dl class="facts">${B.map(([a,b,c])=>`<div><dt><i class="dot ${c}"></i>${a}</dt><span class="dots"></span><dd>${b}</dd></div>`).join('')}</dl>
  <h3>Skin, hair and household</h3><p>Every product starts at 100. Each ingredient with a concern takes points off. It takes off more when:</p><ul><li>its own score is low</li><li>it is high on the list, so there is probably more of it</li><li>it stays on skin instead of being washed off</li></ul><p>Known strong allergens count even in tiny amounts, and one very low ingredient limits the whole score.</p>
  <h3>Food and drinks</h3><p>Nutrition grade gives up to 60 points, processing up to 25, and ingredients up to 15. Processed meat and alcohol never go above 49. If the nutrition grade is missing, we score ingredients only and stop at 74.</p>
  <h3>Supplements</h3><p>Scored on ingredients only, and never above 74, because we can't check the dose or your medicines.</p>
  <h3>Proven or just a theory?</h3><ul><li><b>Proven:</b> shown in people</li><li><b>Likely:</b> strong signs, not final</li><li><b>Limited evidence:</b> some studies, often in animals or labs</li><li><b>Theoretical:</b> possible on paper, not shown in real use</li></ul>
  <h3>What it can't do</h3><ul><li>Labels don't show exact amounts, so we estimate from the order.</li><li>Unknown ingredients get no score. A product needs at least 60% of its list rated.</li><li>It does not know your allergies or health.</li></ul>
  <h3>Who made the ratings?</h3><p>The ingredient notes and scores were written with AI, using the linked papers and official pages where shown. <b>No doctor or toxicologist has checked them.</b> This is our own method, not Yuka's.</p>
  <h3>Where the facts come from</h3><ul><li>${link('https://pubmed.ncbi.nlm.nih.gov/','PubMed')} (NIH)</li><li>${link('https://www.fda.gov/cosmetics/cosmetic-products-ingredients','FDA cosmetic ingredients')}</li><li>${link('https://single-market-economy.ec.europa.eu/sectors/cosmetics/cosmetic-ingredient-database_en','EU CosIng and SCCS opinions')}</li><li>${link('https://www.cir-safety.org/','Cosmetic Ingredient Review')}</li><li>${link('https://monographs.iarc.who.int/list-of-classifications/','IARC list')} (WHO)</li><li>${link('https://pubchem.ncbi.nlm.nih.gov/','PubChem')}, with ECHA hazard labels</li></ul></div>`;
}
$('#view').addEventListener('click',e=>{
  const t=e.target.closest('[data-ing],[data-unknown],[data-uncmp],[data-tool]');if(!t)return;const d=t.dataset;
  if(d.uncmp){cmp=cmp.filter(x=>x.code!==d.uncmp);store('cmp',cmp);return showCompare()}
  if(d.tool)({guide:()=>showGuide(),label:()=>showLabel(),compare:showCompare,how:showHow,routine:showRoutine,data:showSettings})[d.tool]();else if(d.ing)showIng(d.ing);else showUnknown(d.unknown);
  scrollTo(0,0);
});

kinds();home();start();
