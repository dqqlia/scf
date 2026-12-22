// Routine, formula changes, report cards, data labels and privacy. All of it stays on this device.
const KEYS=['kind','avoid','recent','saved','country','labels','cmp','routine','prefs','checked'];
const REPO='https://github.com/dqqlia/scf';
let routine=load('routine',[]),prefs=load('prefs',{});
const day=t=>t?new Date(t).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'';
const receipt=(h,b)=>`<div class="receipt"><p class="shop">SCF</p><h2>${h}</h2>${b}</div>`;
const refList=a=>a.length?`<p class="src">${a.map(r=>`${link(r.u,r.t)} <span class="meta">${esc(r.s)}</span>`).join('<br>')}</p>`:'';
// A short message that shows wherever you are on the page.
let toastT;function toast(t){let b=$('#toast');if(!b){b=document.createElement('div');b.id='toast';b.setAttribute('role','status');document.body.append(b)}b.textContent=t;b.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>b.classList.remove('on'),2600)}

// ---------- formula changes ----------
const names=t=>Engine.parse(t).map(x=>({text:x.text,id:Engine.match(x.text)?.id}));
const scoreText=(p,t)=>score({...p,ingredients:null,ingredients_text:t,ingredients_text_en:''});
const watch=p=>({...slim(p),ing:ingredients(p),at:Date.now()});
// Compares a fresh copy with the one you saved.
function changed(p){
  const s=saved.find(x=>x.code===p.code),now=ingredients(p);if(!s||!now||p.mine||!Engine.all().length)return null;
  if(!s.ing){s.ing=now;s.at=Date.now();store('saved',saved);return null}
  if(s.ing===now){if(s.changed){delete s.changed;store('saved',saved)}return null}
  const d=Logic.diff(names(s.ing),names(now));if(!d.changed){s.ing=now;store('saved',saved);return null}
  return {...d,old:scoreText(p,s.ing),now:scoreText(p,now),at:s.at};
}
const chips=(a,c)=>a.map(x=>`<li class="${c}">${c==='plus'?'Added':'Removed'}: ${esc(x.text)}</li>`).join('');
function changeCard(p){
  const d=changed(p);if(!d)return '';
  const a=d.old?.v,b=d.now?.v,effect=a==null||b==null?'There is not enough information to compare the scores.':a===b?`The score stays at ${b}.`:`The score went from ${a} to ${b}.`;
  return `<div class="note change"><h3>The ingredient list changed</h3><p>${d.unsure?'The new list is almost completely different. It may be another language or a different product, so check your package.':`Since you saved this${d.at?' on '+day(d.at):''}:`}</p>${d.unsure?'':`<ul class="diff">${chips(d.added,'plus')}${chips(d.removed,'minus')}${d.order&&!d.added.length&&!d.removed.length?'<li>The order changed, so amounts may be different.</li>':''}</ul><p>${effect}</p>`}<p class="meta">This can be a new recipe or just a correction in the database.</p><button class="btn quiet" id="seen">Use the new list</button></div>`;
}
// Looks at saved products once a day, slowly, so the free databases are not flooded.
async function checkSaved(tell){
  const a=saved.filter(s=>!/^label-/.test(s.code)).slice(0,20);if(!a.length)return;let n=0,bad=0;
  for(const k of [...cache.keys()])if(/\/product\/|set_id|\/label\//.test(k))cache.delete(k); // get fresh copies
  for(const s of a){
    if(tell)say(`Checking ${++n} of ${a.length}…`);
    try{const p=await byCode(s.code,s.kind);if(p){const d=changed(p);if(d&&!d.unsure)s.changed=true}}catch{bad++}
    await new Promise(r=>setTimeout(r,700));
  }
  store('saved',saved);store('checked',Date.now());
  if(tell){const c=saved.filter(s=>s.changed).length;showSaved();say((c?`${c} saved ${c===1?'product has':'products have'} a new ingredient list.`:'No changes found.')+(bad?` ${bad} could not be checked.`:''))}
}
const alertBar=()=>{const c=saved.filter(s=>s.changed);return c.length?`<div class="receipt slim"><h3>Ingredient list changed</h3>${c.slice(0,4).map(s=>`<button class="ir" data-code="${esc(s.code)}" data-k="${esc(s.kind)}"><span><b>${esc(title(s))}</b><small>Tap to see what is new</small></span></button>`).join('')}</div>`:''};

// ---------- where information came from ----------
function facts(p){
  const r=analyze(p),food=p.kind==='food'&&!isSupp(p),L=[['Name',title(p)!=='Unnamed product'],['Brand',!!brand(p)],['Photo',!!p.image_front_small_url],['Size',!!p.quantity],['Ingredient list',!!ingredients(p)],['Most ingredients rated',!!r?.enough]];
  if(food)L.push(['Nutrition grade',/^[a-e]$/.test(p.nutriscore_grade||'')]);
  return {L,have:L.filter(x=>x[1]).length,miss:L.filter(x=>!x[1]).map(x=>x[0].toLowerCase())};
}
function about(p){
  const [l,t]=Logic.origin(p),f=facts(p),open=!p.source&&!p.mine;
  return `<h3>About this information</h3><p><span class="badge">${l}</span>${ingredients(p)?'':'<span class="badge">Incomplete</span>'}</p><p>${t}</p><dl class="facts"><div><dt>Complete</dt><span class="dots"></span><dd>${f.have} of ${f.L.length}</dd></div>${p.last_modified_t?`<div><dt>Last edited</dt><span class="dots"></span><dd>${day(p.last_modified_t*1000)}</dd></div>`:p.source?.d?`<div><dt>Label date</dt><span class="dots"></span><dd>${esc(p.source.d)}</dd></div>`:''}<div><dt>Loaded by SCF</dt><span class="dots"></span><dd>${day(Date.now())}</dd></div></dl>${f.miss.length?`<p class="meta">Missing: ${esc(Logic.list(f.miss))}.</p>`:''}
  ${p.mine?'':`<div id="versions"><button class="btn quiet wide" id="vers">Check for other versions</button></div>`}
  <p class="meta">Something wrong? ${open?`${link(`${HOST[p.kind]}/product/${encodeURIComponent(p.code)}`,'Fix it in the open database')} or `:''}${link(`${REPO}/issues/new?${new URLSearchParams({title:'Problem: '+title(p),body:`Product: ${title(p)}\nCode: ${p.code}\n\nWhat is wrong?\n`})}`,'report it')}. Reports are public, so leave out personal details.</p>`;
}
// Same name does not mean same recipe.
async function versions(p,n){
  const box=$('#versions');box.innerHTML='<p>Looking for other versions…</p>';
  try{
    const supp=isSupp(p),tab=supp?'supps':p.kind==='house'?'house':p.kind==='food'?'food':'beauty',a=await online([brand(p).split(',')[0],title(p)].join(' '),p.kind,tab);if(n!==run||!$('#versions'))return;
    const mine=names(ingredients(p)),like=uniq2(a.filter(x=>x.code!==p.code&&alike(p,x)>=.99&&alike({...x,brands:''},p)>=.75)).slice(0,6);
    box.innerHTML=like.length?`<p><b>${like.length} close ${like.length===1?'match':'matches'}.</b> Compare the barcode and size with your package.</p>${like.map(x=>{const t=ingredients(x),d=t&&mine.length?Logic.diff(mine,names(t)):null;return `<button class="ir" data-code="${esc(x.code)}" data-k="${esc(x.kind)}"><span><b>${esc(title(x))}</b><small>${esc([x.quantity,x.code].filter(Boolean).join(', '))}. ${!d?'No ingredient list to compare.':!d.changed?'Same ingredient list.':d.unsure?'Very different list, or another language.':d.added.length+d.removed.length?`${d.added.length+d.removed.length} ingredients differ.`:'Same ingredients, different order.'}</small></span></button>`}).join('')}`:'<p>No other version found in this database. There could still be one.</p>';
  }catch{box.innerHTML='<p>Could not check right now. Try again in a minute.</p>'}
}
const uniq2=a=>{const s=new Set();return a.filter(x=>!s.has(x.code)&&s.add(x.code))};

// ---------- how it is used ----------
function usage(p){
  if(p.kind!=='beauty'||!ingredients(p))return '';
  const l=Engine.parse(ingredients(p)),a=Engine.rate(l,'leave'),b=Engine.rate(l,'rinse');if(!a.enough||!b.enough)return '';
  return `<h3>How you use it matters</h3><dl class="facts"><div><dt>Left on skin</dt><span class="dots"></span><dd>${a.v} of 100</dd></div><div><dt>Washed off</dt><span class="dots"></span><dd>${b.v} of 100</dd></div></dl><p class="meta">SCF rated this one as ${ctxOf(p)==='rinse'?'washed off':'left on skin'}. The label does not show exact amounts, so nobody can work out your exact exposure from it.</p>`;
}
const findings=(a)=>a.map(f=>`<div class="find ${f.kind}"><h4>${{care:'Take care',note:'Good to know',good:'Works well'}[f.kind]}: ${esc(f.title)}</h4>${f.who?`<p class="meta">${esc(Logic.list(f.who))}</p>`:''}<p>${esc(f.text)}</p><p class="meta">Evidence: ${esc(f.ev)}.</p>${refList(f.refs)}</div>`).join('');
const inside2=p=>{const r=p.kind==='beauty'?analyze(p):null,a=r?Logic.together({rows:r.rows,ctx:r.ctx}):[];return a.length?`<h3>Ingredients that work together</h3>${findings(a)}`:''};

// ---------- routine ----------
const AREA={face:'Face',body:'Body',hair:'Hair',mouth:'Mouth'};
const areaOf=p=>{const t=typeOf(p)?.[0],s=title(p)+' '+(p.categories_tags||[]).join(' ');return /shampoo|conditioner/.test(t)||/hair/i.test(s)?'hair':/tooth|mouth/.test(t)?'mouth':/shower|body|deodorant|hand|soap/.test(t)||/\bbody\b/i.test(s)?'body':'face'};
const inRoutine=c=>routine.some(x=>x.code===c);
function toggleRoutine(p){
  if(inRoutine(p.code))routine=routine.filter(x=>x.code!==p.code);
  else{if(routine.length>=15)return toast('A routine can hold 15 products.');routine=[...routine,{...slim(p),categories_tags:p.categories_tags||[],ingredients_text:ingredients(p),useCtx:ctxOf(p),often:'d',area:areaOf(p)}]}
  store('routine',routine);toast(inRoutine(p.code)?'Added to your routine':'Removed from your routine');
}
function showRoutine(){
  run++;inside(true);say('');backTo={label:'Back to routine',go:showRoutine};
  if(!routine.length){$('#view').innerHTML=receipt('My routine','<p>See how your skincare works together: repeated ingredients, overlapping exfoliants, fragrance and more.</p><p>Open a skincare, makeup or hair product and tap <b>Add to routine</b>.</p><button class="btn wide" data-go="skin">Find skincare</button>');return}
  const ps=routine.map(x=>({name:title(x),type:typeOf(x)?.[0]||'',area:x.area,ctx:x.useCtx,often:x.often,rows:analyze({...x})?.rows||[]})),f=Logic.routine(ps),o=Logic.order(ps),none=ps.filter(p=>!p.rows.length);
  const sel=(i,k,opts,l)=>`<label><span>${l}</span><select data-r="${i}" data-f="${k}">${opts.map(([v,t])=>`<option value="${v}"${routine[i][k]===v?' selected':''}>${t}</option>`).join('')}</select></label>`;
  $('#view').innerHTML=receipt('My routine',`${routine.map((x,i)=>`<div class="use"><button class="ir" data-code="${esc(x.code)}" data-k="${esc(x.kind)}"><span><b>${esc(title(x))}</b><small>${esc([brand(x),ps[i].type].filter(Boolean).join(', '))}</small></span></button><div class="sel">${sel(i,'often',Object.entries(Logic.OFTEN).map(([k,v])=>[k,v[0]]),'How often')}${sel(i,'useCtx',[['leave','Left on'],['rinse','Washed off']],'How')}${sel(i,'area',Object.entries(AREA),'Where')}</div><button class="lk" data-rr="${i}">Remove</button></div>`).join('')}`)
   +`<div class="receipt"><h2>What we noticed</h2>${none.length?`<p class="note">${esc(Logic.list(none.map(p=>p.name)))} ${none.length===1?'has':'have'} no ingredient list, so we could not check ${none.length===1?'it':'them'}.</p>`:''}${f.length?findings(f):'<p>We found none of the combinations we check for. We only list ones with evidence behind them, so this is not a promise that nothing will irritate your skin.</p>'}${o.length>1?`<h3>Order that is often suggested</h3><ol>${o.map(p=>`<li>${esc(p.name)} <span class="meta">${esc(p.type)}</span></li>`).join('')}</ol><p class="meta">This is common advice, not something tested for these products. If a label gives its own order, follow the label.</p>`:''}<p class="meta">This is general information, not a diagnosis. If a product hurts, burns or causes a rash, stop using it and ask a doctor or pharmacist.</p></div>`;
}

// ---------- report card ----------
const pageLink=p=>p.mine||location.protocol==='file:'?'':`${location.origin}${location.pathname}?${new URLSearchParams({p:p.code,k:p.kind})}`;
function showReport(p){
  run++;inside(true);say('');
  const s=score(p),r=analyze(p),f=facts(p),[l]=Logic.origin(p),cuts=(s?.cuts||[]).slice(0,5),good=[...new Map((r?.rows||[]).filter(x=>x.entry?.b&&(x.score??0)>=75).map(x=>[x.entry.id,x.entry])).values()].slice(0,4);
  const refs=[...new Set(cuts.flatMap(c=>Engine.get(c.id)?.refs||[]))].map(k=>Engine.ref(k)).filter(Boolean).slice(0,6),u=pageLink(p);
  $('#view').innerHTML=receipt('Report card',`<button class="btn back" id="back">Back to product</button><div class="head">${img(p.image_front_small_url,title(p))}<div><h2>${esc(title(p))}</h2><p class="meta">${esc([brand(p),p.quantity].filter(Boolean).join(', '))}</p></div></div>
  ${s?`<div class="score ${s.cls}"><strong>${s.v}</strong><span${s.word.length>9?' class="long"':''}>${s.word}</span></div>${meter(s.v)}`:'<p class="note">No score. There is not enough information.</p>'}
  <div class="acts"><button class="btn" id="share">Share</button><button class="btn quiet" id="print">Print or PDF</button></div>
  <h3>Main concerns</h3>${cuts.length?`<ul>${cuts.map(c=>`<li>${esc(c.name)}: ${esc(Engine.get(c.id)?.se||'')}</li>`).join('')}</ul>`:'<p>None found among the rated ingredients.</p>'}
  ${good.length?`<h3>Helpful ingredients</h3><ul>${good.map(e=>`<li>${esc(e.n)}: ${esc(e.b)}</li>`).join('')}</ul>`:''}
  ${r?.total?`<h3>Ingredients</h3><p>${r.known} of ${r.total} rated.</p>${mix(r)}`:''}
  ${refs.length?`<h3>References</h3>${refList(refs)}`:''}
  <h3>About this report</h3><dl class="facts"><div><dt>Made on</dt><span class="dots"></span><dd>${day(Date.now())}</dd></div><div><dt>Source</dt><span class="dots"></span><dd>${l}</dd></div><div><dt>Complete</dt><span class="dots"></span><dd>${f.have} of ${f.L.length}</dd></div></dl><p class="meta">Ratings were written with AI and not checked by a doctor. This is general information, not medical advice.</p>`);
  $('#back').onclick=()=>{backTo={label:'Back to product',go:()=>{say('');product(p,++run)}};product(p,++run);scrollTo(0,0)};
  $('#print').onclick=()=>print();
  $('#share').onclick=async()=>{
    const text=`${title(p)}: ${s?`${s.v} of 100, ${s.word}`:'no score yet'}.${cuts.length?` Main concerns: ${Logic.list(cuts.slice(0,3).map(c=>c.name))}.`:''} From SCF, ${day(Date.now())}. General information, not medical advice.`;
    try{if(navigator.share)await navigator.share({title:'SCF report',text,...(u?{url:u}:{})});else{await navigator.clipboard.writeText(text+(u?' '+u:''));toast('Report copied')}}catch(e){if(e.name!=='AbortError')toast('Could not share. Try Print or PDF.')}
  };
}

// ---------- your data ----------
const dataBox=()=>`<h3>Better options</h3><label class="tick"><input type="checkbox" id="ff"${prefs.ff?' checked':''}><span>Put fragrance-free products first</span></label><p class="meta">Products with anything on your avoid list are always left out. SCF has no ads and no paid spots.</p>
  <h3>Your data</h3><p>SCF has no accounts. Your lists stay in this browser and we never see them.</p><p class="meta">Searches and barcodes go to the free product databases, and research lookups go to PubMed and PubChem, so those sites can see them.</p><div class="acts"><button class="btn quiet" id="exp">Download my data</button><button class="btn quiet" id="imp">Load a backup</button></div><input type="file" id="impf" accept="application/json,.json" hidden><button class="btn quiet wide" id="wipe">Delete everything</button>`;
function wireData(){
  $('#ff').onchange=e=>{prefs.ff=e.target.checked;store('prefs',prefs)};
  $('#exp').onclick=()=>{const o={app:'SCF',made:new Date().toISOString()};for(const k of KEYS){const v=load(k,null);if(v!==null)o[k]=v}const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(o,null,1)],{type:'application/json'}));a.download='scf-my-data.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);toast('Saved to your downloads')};
  $('#imp').onclick=()=>$('#impf').click();
  $('#impf').onchange=async e=>{
    try{const o=JSON.parse(await e.target.files[0].text());if(o.app!=='SCF')throw 0;
      const list=['recent','saved','labels','cmp','routine'],ok=x=>x&&typeof x==='object'&&typeof x.code==='string'&&['food','beauty','house'].includes(x.kind);
      for(const k of list)if(Array.isArray(o[k]))store(k,o[k].filter(ok).slice(0,300));
      if(Array.isArray(o.avoid))store('avoid',o.avoid.filter(x=>typeof x==='string').slice(0,200));if(typeof o.country==='string')store('country',o.country);if(o.prefs)store('prefs',{ff:!!o.prefs.ff});location.reload()}
    catch{toast('That is not an SCF backup file.')}
  };
  let sure=false;$('#wipe').onclick=e=>{if(!sure){sure=true;e.target.textContent='Tap again to delete everything';e.target.classList.add('dark');return}for(const k of KEYS)localStorage.removeItem('scf.'+k);location.reload()};
}
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-rr],[data-go]');if(!t)return;
  if(t.dataset.rr){routine.splice(+t.dataset.rr,1);store('routine',routine);showRoutine();toast('Removed from your routine')}
  else{kind=t.dataset.go;store('kind',kind);kinds();home();scrollTo(0,0)}
});
document.addEventListener('change',e=>{const d=e.target.dataset;if(!d?.f)return;routine[+d.r][d.f]=e.target.value;store('routine',routine);const y=scrollY,q=`[data-r="${d.r}"][data-f="${d.f}"]`;showRoutine();scrollTo(0,y);$(q)?.focus({preventScroll:true})});
// Open a shared link, and look for formula changes once a day.
async function start(){
  await ready;const q=new URLSearchParams(location.search),c=q.get('p');
  if(c&&/^[\w-]{4,60}$/.test(c)){history.replaceState(null,'',location.pathname);return open_(c,HOST[q.get('k')]?q.get('k'):'food')}
  if(saved.length&&Date.now()-load('checked',0)>864e5){const n=run;await checkSaved(false);if(n===run&&saved.some(s=>s.changed))home()}
}
