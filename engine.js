// Ingredient engine: reads a label, looks up each ingredient, and rates the whole product.
// No page code in here, so any screen (or a test) can reuse it.
const Engine=(()=>{
let DB=null,byId=new Map(),alias=new Map();
const norm=s=>String(s).toLowerCase().normalize('NFKC').replace(/[*†‡°®™¹²³]/g,'').replace(/[’`]/g,"'").replace(/[‐-―]/g,'-').replace(/\s+/g,' ').replace(/^[\s.:,;+/\-]+|[\s.:,;+/]+$/g,'');
function use(db){
  DB=db;byId=new Map(db.items.map(e=>[e.id,e]));alias=new Map();
  for(const e of db.items)for(const n of [e.n,...e.aka]){const k=norm(n);if(!alias.has(k))alias.set(k,e)}
}
// Words that do not change what an ingredient is.
const EXTRA=/\b(organic|natural|pure|raw|fresh|dried|dry|roasted|toasted|refined|unrefined|expeller[- ]pressed|cold[- ]pressed|virgin|crushed|chopped|ground|minced|sliced|diced|cooked|pasteurized|pasteurised|non[- ]?gmo|fair trade|filtered|granulated|ripe|frozen|unsulphured|pdr|ext|extract|std|standardized|certified|leaf|leaves|root|fruit|stem|whole plant|whole fruit|juice (?:powder|pdr)|vegetable|vegetarian|sprouts?|sprouted|powder|powdered|grade a|ultra filtered|whole|dehydrated|freeze[- ]dried|chopped|puree|pur[ée]e|biologique|bio)\b/g;
function match(name){
  const n=norm(name);if(!n)return null;
  const tries=[n,n.replace(/^([a-z])\s?(\d{3,4}[a-z]?)$/,'$1$2'),n.replace(/^(e\d{3,4}[a-h]?)[ivx]+$/,'$1'),n.replace(/^ci(\d)/,'ci $1')];
  const slim=norm(n.replace(EXTRA,' '));tries.push(slim,slim.replace(/s$/,''),slim+'s',slim.replace(/y$/,'ies'),slim.replace(/ies$/,'y'),slim.replace(/fibre/,'fiber').replace(/flavour/g,'flavor'));
  if(n.includes('/'))tries.push(...n.split('/').map(norm));
  if(n.includes('('))tries.push(norm(n.replace(/\(.*?\)/g,' ')),norm(n.replace(/\(.*?\)/g,' ').replace(/\d+:\d+/g,' ').replace(EXTRA,' ')));
  tries.push(norm(n.replace(/\d+:\d+/g,' ').replace(/\./g,' ').replace(EXTRA,' ')));
  for(const t of tries)if(t&&alias.has(t))return alias.get(t);
  if(/^(lactobacillus|bifidobacterium|lactococcus|streptococcus thermophilus|propionibacterium|lacticaseibacillus|limosilactobacillus|bacillus coagulans)\b/.test(n))return byId.get('probiotics')||null;
  if(/^(natural|artificial)\b.*\bflavou?r(s|ing|ings)?$/.test(n))return byId.get('natural-flavor')||null;
  return null;
}
const ROLE=/^(emulsifiers?|stabili[sz]ers?|thickeners?|preservatives?|colou?rs?|antioxidants?|acidity regulators?|acids?|sweeteners?|raising agents?|gelling agents?|humectants?|flavou?r enhancers?|anti-?caking agents?|firming agents?|vitamins?|minerals?|active ingredients?|inactive ingredients?|other ingredients?|ingredients?|ingredientes|ingr[ée]dients|inci)$/i;
// Splits a label into single ingredients, keeping their order.
function parse(text){
  let t=String(text||'').normalize('NFKC').replace(/_/g,'').replace(/\r/g,'').replace(/-\n\s*/g,'-').replace(/\n+/g,' ');
  t=t.replace(/^.*?\b(ingredients?|ingredientes|ingr[ée]dients|inci)\b\s*(\([^)]{0,30}\))?\s*:/i,'');
  t=t.replace(/\.\s*(allergy advice|allergen|contains:?|may contain traces|produced in|manufactured|made in|store |directions|warning|caution|best before|for external)[\s\S]*$/i,'');
  let trace=false;const out=[];
  t=t.replace(/\[?\+\/-\]?\s*(\(?may contain[^)\w]*\)?)?|\bmay contain\s*(\/peut contenir)?\s*(\(\+\/-\))?\s*:?/gi,' , @may , ').replace(/(contains\s*)?(less than|2% or less|1% or less|<)\s*(\d+(\.\d+)?\s*%)?\s*(or less\s*)?(of)?( each)?( of)?( the following)?\s*:?/gi,' , @trace , ');
  const push=raw=>{
    let s=raw.trim();if(!s)return;
    if(s==='@may'){trace='may';return}if(s==='@trace'){trace=trace||'low';return}
    const pc=s.match(/(\d+(?:[.,]\d+)?)\s*%/);s=s.replace(/\(?\s*\d+(?:[.,]\d+)?\s*%\s*\)?/g,' ').replace(/\s+/g,' ').trim();
    s=s.replace(/^(and|et|und|contains?|with)\s+/i,'').replace(/^[\s.:•\-]+|[\s.:•]+$/g,'');
    const c=s.match(/^([^:]{3,28}):\s*(.+)$/);if(c&&ROLE.test(c[1].trim()))s=c[2];
    if(s.length<2||s.length>110||ROLE.test(s)||!/[a-z]/i.test(s))return;
    out.push({text:s,pct:pc?+pc[1].replace(',','.'):null,low:!!trace,may:trace==='may'});
  };
  // Walk through once: commas split, except in names such as 1,2-hexanediol.
  const walk=s=>{
    let depth=0,cur='';const parts=[];
    for(let i=0;i<s.length;i++){const c=s[i];
      if('([{'.includes(c))depth++;if(')]}'.includes(c))depth=Math.max(0,depth-1);
      const sep=!depth&&(/[;•·|]/.test(c)||c===','&&!(/\d/.test(s[i-1]||'')&&/\d/.test(s[i+1]||'')));
      if(sep){parts.push(cur);cur=''}else cur+=c}
    parts.push(cur);
    for(const p of parts){
      const m=p.match(/^([^([{]*)[([{]([\s\S]*)[)\]}]([^)\]}]*)$/);
      if(!m){push(p);continue}
      const head=(m[1]+' '+m[3]).trim(),inner=m[2];
      // "chocolate (sugar, cocoa)" lists what is inside; "aqua (water)" is one thing with two names.
      if(/[,;]/.test(inner.replace(/\d,\d/g,''))&&!match(head))walk(inner);
      else if(!head.trim()||ROLE.test(head.replace(/[:\d%.\s]+$/,'').trim()))walk(inner);
      else if(!match(head.replace(/\d+([.,]\d+)?\s*%/,''))&&match(inner))push(inner+(head.match(/\d+([.,]\d+)?\s*%/)||[''])[0]);
      else push(head+(/^\s*\d+([.,]\d+)?\s*%\s*$/.test(inner)?' '+inner:''));
    }
  };
  walk(t);
  const seen=new Set();return out.filter(x=>{const k=norm(x.text);return k&&!seen.has(k)&&seen.add(k)});
}
// Open Food Facts already splits food labels, with an estimated share for each part.
function fromTree(list){
  const out=[],walk=a=>{for(const x of a||[]){if(x.ingredients?.length&&!match((x.id||'').replace(/^\w\w:/,'').replaceAll('-',' ')))walk(x.ingredients);else{
    const id=(x.id||'').replace(/^en:/,''),en=(x.id||'').startsWith('en:'),name=en?id.replaceAll('-',' '):(x.text||id).replace(/^\w\w:/,'');if(!name)continue;
    const e=en&&(match(id)||match(name))||match(name);
    out.push({text:/^e\d/.test(name)?(x.text||name):name,entry:e||null,pct:x.percent??x.percent_estimate??null,est:x.percent==null,low:false})}}};
  walk(list);const seen=new Set();return out.filter(x=>{const k=x.entry?.id||norm(x.text);return !seen.has(k)&&seen.add(k)});
}
// One color scale for every number out of 100, so similar scores always look alike.
const color=v=>v>=90?'great':v>=75?'good':v>=50?'fair':v>=25?'poor':'low';
const risk=s=>s==null?null:[s>=85?'Low':s>=65?'Mild':s>=40?'Moderate':s>=20?'High':'Very high',color(s)];
const band=v=>[v>=90?'Excellent':v>=75?'Good':v>=50?'Moderate concerns':v>=25?'Poor':'Very concerning',color(v)];
// Which score fits: left on skin, washed off, or eaten.
const pick=(e,ctx)=>e?(ctx==='eat'?e.f:ctx==='rinse'?e.r:e.l):null;
// Ingredients that are never used above about 1%, so everything listed after them is small too.
const ONE=new Set(['phenoxyethanol','fragrance','disodium-edta','xanthan-gum','carbomer','potassium-sorbate','sodium-benzoate','methylparaben','propylparaben','ethylhexylglycerin','tocopherol','bht','chlorphenesin','dmdm-hydantoin','methylisothiazolinone','methylchloroisothiazolinone']);
// Already counted by the Nutri-Score, so not taken off a second time.
const NUTRI=new Set(['sugar','sodium-chloride','butter','palm-oil','fruit-juice-concentrate','refined-grains','coconut-oil','meat-and-poultry','maltodextrin','processed-meat','alcohol-drinks','cocoa-butter']);
function weigh(list,ctx){
  let past=false;
  return list.map((x,i)=>{
    const e=x.entry!==undefined?x.entry:match(x.text),s=pick(e,ctx);let w;
    if(x.pct!=null)w=x.pct>=10?1:x.pct>=2?.8:x.pct>=.5?.6:.45;
    else if(x.low||past)w=.45;else w=i<4?1:i<8?.8:.6;
    if(e&&ctx!=='eat'&&ONE.has(e.id)){past=true;w=Math.min(w,.5)}
    if(x.may)w=.3;
    if(e?.act&&e.id!=='fragrance'&&e.id!=='sugar')w=Math.max(w,.9); // matters even in tiny amounts
    const amount=x.pct!=null?(x.est&&x.pct>=.1?'about ':'')+(x.pct>=1?Math.round(x.pct):x.pct>=.1?x.pct.toFixed(1):'under 0.1')+'%':x.may?'may contain':w>=1?'high on the list':w>=.6&&!past?'middle of the list':'small amount';
    return {...x,entry:e,score:s,w,amount,past};
  });
}
// How many points one ingredient takes off. Small worries barely count, big ones count a lot.
const cost=(s,w)=>s>=90?0:60*Math.pow((90-s)/90,1.3)*w;
function rate(list,ctx){
  const rows=weigh(list,ctx),known=rows.filter(r=>r.score!=null),cover=rows.length?known.length/rows.length:0;
  const once=new Set(),cuts=known.map(r=>({r,raw:cost(r.score,r.w)})).sort((a,b)=>b.raw-a.raw).filter(c=>!once.has(c.r.entry.id)&&once.add(c.r.entry.id)).filter(c=>c.raw>=.4).sort((a,b)=>b.raw-a.raw).map((c,i)=>({...c,pts:c.raw*Math.pow(.85,i)}));
  const worst=known.filter(r=>r.w>=.9).sort((a,b)=>a.score-b.score)[0],cap=worst?Math.min(100,worst.score+45):100;
  const sum=cuts.reduce((a,c)=>a+c.pts,0);let v=Math.max(0,Math.round(100-sum)),capped='';
  if(v>cap){v=cap;capped=`Held at ${cap} because of ${worst.entry.n}.`}
  if(v>89&&cover<.9){v=89;capped='Held at 89 because some ingredients are not rated yet.'}
  return {rows,known:known.length,total:rows.length,cover,cuts,sum,v,capped,enough:known.length>=1&&cover>=.6,early:cover<.8,ctx};
}
const find=(q,n=60)=>{const w=norm(q);if(!w)return [];const r=[];for(const e of DB?.items||[]){let b=0;for(const a of [e.n,...e.aka]){const k=norm(a);b=Math.max(b,k===w?4:k.startsWith(w)?3:k.split(/[ /-]/).some(x=>x.startsWith(w))?2:k.includes(w)?1:0)}if(b)r.push([b,e])}return r.sort((a,b)=>b[0]-a[0]||a[1].n.localeCompare(b[1].n)).slice(0,n).map(x=>x[1])};
return {use,match,parse,fromTree,rate,risk,band,pick,find,NUTRI,cost,get:id=>byId.get(id),all:()=>DB?.items||[],ref:k=>DB.refs[k],info:()=>DB};
})();
if(typeof module!=='undefined')module.exports=Engine;
