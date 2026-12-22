// The thinking behind formula changes, routines and data labels. No page code here, so it can be tested alone.
const Logic=(()=>{
const clean=s=>String(s||'').toLowerCase().normalize('NFKC').replace(/[*_†‡°®™]/g,'').replace(/\s+/g,' ').replace(/^[\s.:,;-]+|[\s.:,;]+$/g,'');
const P=(id,t,s)=>({t,s,u:`https://pubmed.ncbi.nlm.nih.gov/${id}/`}),L=(id,t)=>({t,s:'Official drug label',u:'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid='+id});
// The summary of each paper and the text of each drug label were read before use. The FDA web page is a link for background.
const REF={
  uv1:P(12713551,'Topical glycolic acid enhances photodamage by ultraviolet light','Photodermatol Photoimmunol Photomed, 2003'),
  uv2:P(19411163,'The effects of topically applied glycolic acid and salicylic acid on ultraviolet radiation-induced erythema, DNA damage and sunburn cell formation in human skin','J Dermatol Sci, 2009'),
  cef:P(16185284,'Ferulic acid stabilizes a solution of vitamins C and E and doubles its photoprotection of skin','J Invest Dermatol, 2005'),
  stable:P(9990414,'Chemical stability of adapalene and tretinoin when combined with benzoyl peroxide in presence and in absence of visible light and ultraviolet radiation','Br J Dermatol, 1998'),
  lipids:P(38628085,'Mitigation of retinol-induced skin irritation by physiologic lipids: Evidence from patch testing','J Cosmet Dermatol, 2024'),
  allergy:P(30370565,'Prevalence of contact allergy in the general population: A systematic review and meta-analysis','Contact Dermatitis, 2019'),
  mi:P(24117738,'Methylisothiazolinone contact allergy--growing epidemic','Contact Dermatitis, 2013'),
  adapalene:L('0739d631-171b-42a8-bd55-0022b8df2d8a','Differin (adapalene) label'),
  bpo:L('00fb1ee5-6076-4980-8507-9e58a96e6a6b','Benzoyl peroxide acne cleanser label'),
  aha:{t:'Alpha Hydroxy Acids',s:'FDA',u:'https://www.fda.gov/cosmetics/cosmetic-ingredients/alpha-hydroxy-acids'}
};
// ---------- formula changes ----------
// a, b: lists of {text, id}. Two names for the same ingredient are "renamed", not added and removed.
function diff(a,b){
  const A=new Map(a.map(x=>[clean(x.text),x])),B=new Map(b.map(x=>[clean(x.text),x]));
  let added=[...B].filter(([k])=>!A.has(k)).map(x=>x[1]),removed=[...A].filter(([k])=>!B.has(k)).map(x=>x[1]);const renamed=[];
  for(const x of [...removed]){const i=added.findIndex(y=>x.id&&y.id===x.id);if(i>=0){renamed.push([x.text,added[i].text]);added.splice(i,1);removed.splice(removed.indexOf(x),1)}}
  const same=[...A.keys()].filter(k=>B.has(k)),order=same.join('|')!==[...B.keys()].filter(k=>A.has(k)).join('|');
  const share=(same.length+renamed.length)/Math.max(1,Math.min(A.size,B.size));
  return {added,removed,renamed,order,share,changed:!!(added.length||removed.length||order),
    // Almost nothing in common usually means another language or another product, not a new recipe.
    unsure:Math.min(A.size,B.size)>2&&share<.4};
}
// ---------- routines ----------
const OFTEN={'2d':['Twice a day',14],d:['Once a day',7],'3w':['A few times a week',3],w:['Once a week',1],r:['Less often',.25]};
const STEP=['cleanser','soap','face mask','serum','moisturizer','sunscreen'];
const AHA=['glycolic-acid','lactic-acid'],BHA=['salicylic-acid'],RET=['retinol','adapalene'];
const list=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a[a.length-1];
const has=(p,ids)=>p.rows.filter(r=>r.entry&&ids.includes(r.entry.id)&&!r.may);
const says=(p,re)=>p.rows.some(r=>re.test(r.text)&&!r.may);
const times=ps=>{const n=ps.reduce((t,p)=>t+(OFTEN[p.often]||OFTEN.d)[1],0);return n<1?'less than once a week':`about ${Math.round(n)} time${Math.round(n)===1?'':'s'} a week`};
// Inside one product.
function together(p){
  const out=[];
  if(says(p,/\bascorbic acid/i)&&has(p,['tocopherol']).length&&says(p,/ferulic acid/i))out.push({kind:'good',title:'Vitamin C, vitamin E and ferulic acid',text:'In one study, a mix with 15% vitamin C, 1% vitamin E and ferulic acid protected skin from UV about twice as well as the two vitamins alone. This label does not show the amounts, so we can\'t say this product does the same. It does not replace sunscreen.',ev:'Limited evidence',refs:[REF.cef]});
  if(has(p,['adapalene']).length&&has(p,['benzoyl-peroxide']).length)out.push({kind:'good',title:'Adapalene and benzoyl peroxide',text:'Adapalene stayed stable when it was mixed with benzoyl peroxide in a lab test. Using two acne medicines can still irritate skin more.',ev:'Lab evidence and label warning',refs:[REF.stable,REF.adapalene]});
  if(has(p,['retinol']).length&&has(p,['ceramide-np']).length&&has(p,['cholesterol']).length)out.push({kind:'good',title:'Retinol with ceramide and cholesterol',text:'In a small study of 18 people, a mix of ceramide and cholesterol reduced redness from retinol. The study was done by a skincare company.',ev:'Limited evidence',refs:[REF.lipids]});
  return p.ctx==='rinse'?[]:out;
}
// ps: [{name,type,area,ctx,often,rows}]. Only products used on the same area are compared.
function routine(ps){
  const out=[],add=(kind,title,text,ev,refs,who)=>out.push({kind,title,text,ev,refs,who:who.map(p=>p.name)});
  for(const area of [...new Set(ps.map(p=>p.area))]){
    const g=ps.filter(p=>p.area===area),on=g.filter(p=>p.ctx!=='rinse'),w=ids=>g.filter(p=>has(p,ids).length);
    const bp=w(['benzoyl-peroxide']),ad=w(['adapalene']),sa=w(BHA),acne=[...new Set([...bp,...ad,...sa])];
    if((bp.length||ad.length)&&acne.length>1)add('care','More than one acne treatment','Their official labels say irritation is more likely when you use more than one acne treatment at a time. If skin gets irritated, the benzoyl peroxide label says to use only one.','Official label warning',[...(ad.length?[REF.adapalene]:[]),...(bp.length?[REF.bpo]:[])],acne);
    const ex=w([...AHA,...BHA]);
    if(ex.length>1)add('care','Overlapping exfoliants',`${ex.length} products have exfoliating acids. Together you use them ${times(ex)}. Each can sting or dry skin. The labels don't show how strong they are, so watch how your skin feels.`,'Known irritants. The mix itself is not well studied',[REF.aha],ex);
    const re=w(RET),exOnly=ex.filter(p=>!re.includes(p));
    if(re.length&&exOnly.length)add('care','A retinoid and exfoliating acids','Each one can irritate skin on its own. We found no good study of store-bought mixes, so this is a reason to go slowly, not proof of harm.','Limited evidence',[REF.lipids,REF.aha,...(ad.length?[REF.adapalene]:[])],[...re,...exOnly]);
    const ah=on.filter(p=>has(p,AHA).length),sun=g.filter(p=>p.type==='sunscreen'),burn=[...new Set([...ah,...ad])];
    if(burn.length)add(sun.length?'good':'care',sun.length?'Sunscreen is in your routine':'Sun protection',`${ah.length?'In studies, 10% glycolic acid made skin burn more easily. That wore off within a week of stopping. ':''}${ad.length?'The adapalene label says to use sunscreen outdoors. ':''}${sun.length?'You have a sunscreen here, which is what we would look for.':'There is no sunscreen here for the same area.'}`,ah.length?'Shown in people':'Official label warning',[...(ah.length?[REF.uv1,REF.uv2,REF.aha]:[]),...(ad.length?[REF.adapalene]:[])],[...burn,...sun]);
    const fr=on.filter(p=>p.rows.some(r=>r.entry?.cls==='Fragrance ingredient'&&!r.may));
    if(fr.length>1)add('note','Fragrance in several products',`${fr.length} products that stay on skin have fragrance. Most people are fine with it. In skin tests of the general public, about 3 or 4 in 100 reacted to a common fragrance mix.`,'Shown in people',[REF.allergy],fr);
    const mi=w(['methylisothiazolinone','methylchloroisothiazolinone']);
    if(mi.length>1)add('care','The same strong allergen, more than once','These have MI or MCI, preservatives that are a well-known cause of skin allergy. More products means more contact.','Shown in people',[REF.mi,REF.allergy],mi);
    const act=new Map();for(const p of g)for(const e of new Map(p.rows.filter(r=>r.entry?.cls==='Active ingredient'&&!r.may).map(r=>[r.entry.id,r.entry])).values()){if(!act.has(e.id))act.set(e.id,[e.n,[]]);act.get(e.id)[1].push(p)}
    for(const [id,[n,who]] of act)if(who.length>1&&![...AHA,...BHA].includes(id))add('note',`${n} is in ${who.length} products`,'You may not need it more than once. That is about saving money and steps, not a danger sign.','From the ingredient lists',[],who);
    const ty=new Map();for(const p of g)if(p.type&&p.type!=='mascara'&&p.type!=='lipstick')ty.set(p.type,[...(ty.get(p.type)||[]),p]);
    for(const [t,who] of ty)if(who.length>1)add('note',`${who.length} products of the same type: ${t}`,'They may do the same job. Check if you need both.','From the product types',[],who);
    const re2=on.filter(p=>has(p,['retinol']).length),li=on.filter(p=>has(p,['ceramide-np']).length&&has(p,['cholesterol']).length&&!re2.includes(p));
    if(re2.length&&li.length)add('good','Retinol with a ceramide and cholesterol product','In a small study of 18 people, that mix reduced redness from retinol. The study was done by a skincare company. Niacinamide did not help in the same test.','Limited evidence',[REF.lipids],[...re2,...li]);
  }
  const rank={care:0,note:1,good:2};return out.sort((a,b)=>rank[a.kind]-rank[b.kind]);
}
const order=ps=>ps.filter(p=>p.area==='face'&&STEP.includes(p.type)).sort((a,b)=>STEP.indexOf(a.type)-STEP.indexOf(b.type));
// ---------- where information came from ----------
function origin(p){
  if(p.source)return ['Official label',`Label text the company filed with the ${/NIH/.test(p.source.n)?'NIH database':'FDA'}. SCF has not checked it against a package.`];
  if(p.mine)return p.ocr?['Read from a photo','The phone read this from your photo. Words can be misread.']:['Typed in by you','Only you can see this one.'];
  if((p.data_sources_tags||[]).some(t=>/^(en:)?producers?(-|$)/.test(t)))return ['Partly from the maker','The open database says the maker sent some of this. Volunteers can edit it too.'];
  return ['Community database','Written by volunteers. Nobody at SCF has verified it.'];
}
return {diff,together,routine,order,origin,OFTEN,REF,clean,list};
})();
if(typeof module!=='undefined')module.exports=Logic;
