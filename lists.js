// Official ingredient lists found online. Free, no key:
// FDA labels (sunscreen, acne, dandruff, toothpaste) and NIH supplement labels.
const FDA='https://api.fda.gov/drug/label.json?',NIH='https://api.ods.od.nih.gov/dsld/v9/';
const OTC='openfda.product_type:"HUMAN OTC DRUG" AND openfda.route:(TOPICAL DENTAL) AND _exists_:inactive_ingredient';
const terms=q=>q.normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').replace(/\b(AND|OR|NOT|TO)\b/g,' ').trim().split(/\s+/).filter(Boolean).slice(0,8);
const when=d=>/^\d{6}/.test(d||'')?new Date(Date.UTC(+d.slice(0,4),+d.slice(4,6)-1,15)).toLocaleDateString('en-US',{month:'short',year:'numeric'}):'';
function fromFda(r){
  const o=r.openfda||{},first=x=>(x&&x[0]||'').replace(/\s+/g,' ').trim(),use=first(r.dosage_and_administration)+' '+first(r.spl_product_data_elements);
  const rest=first(r.inactive_ingredient).replace(/^\s*(other|inactive)\s+ingredients?\s*:?\s*/i,'').replace(/\s*(questions|other information|keep out of|distributed by)\b.*$/i,'');
  // Active ingredients are written as "Zinc oxide 6.3%". Keep the exact amounts.
  const act=first(r.active_ingredient).replace(/^\s*(drug facts\s*)?active ingredients?\s*(\([^)]*\))?\s*:?\s*/i,'').replace(/\([^)]*\)/g,' ').replace(/\b(purposes?|uses?)\b.*$/i,'');
  const acts=[...act.matchAll(/([A-Za-z][A-Za-z0-9 ,'-]*?)[\s,:.]*(\d+(?:\.\d+)?)\s*%/g)].map(m=>`${m[1].replace(/^(sunscreen|anti\w*|and|treatment)\s+/i,'').replace(/^[ ,]+/,'')} ${m[2]}%`);
  const tags=[];if((o.route||[]).includes('DENTAL'))tags.push('en:toothpastes');if(/shampoo|lather|rinse (off|thoroughly|well)|\bwash\b/i.test(use)&&!/sunscreen/i.test(first(o.brand_name)))tags.push('en:soaps');
  return {code:'fda-'+r.set_id,kind:'beauty',product_name:first(o.brand_name)||'Unnamed product',brands:first(o.manufacturer_name),ingredients_text:[rest.replace(/\.\s*$/,''),...acts].join(', '),categories_tags:tags,
    source:{n:'FDA label',d:when(r.effective_time),u:'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid='+r.set_id}};
}
const SKIP=/^(calories|total |calories from|protein$|sodium$|sugars$|other ingredients|.* blend$|.* support$|.* complex$|cholesterol$|saturated fat|trans fat)/i;
function fromNih(id,x,names){
  const list=[...new Set(names.map(n=>(n||'').trim()).filter(n=>n&&!SKIP.test(n)))];
  return {code:'nih-'+id,kind:'food',supp:true,product_name:x.fullName||'Unnamed product',brands:x.brandName||'',ingredients_text:list.map(n=>n.replace(/,/g,' ')).join('; '),categories_tags:['en:dietary-supplements'],
    source:{n:'NIH supplement label',d:when((x.entryDate||'').replace(/-/g,'')),old:!!x.offMarket,u:'https://dsld.od.nih.gov/label/'+id}};
}
const uniq=a=>{const s=new Set();return a.filter(p=>{const k=(title(p)+brand(p)).toLowerCase();return p.ingredients_text&&!s.has(k)&&s.add(k)})};
const fda=async(q,n=12)=>uniq(((await get(FDA+new URLSearchParams({search:q,limit:n}))).results||[]).map(fromFda));
const nih=async(q,n=12)=>uniq(((await get(NIH+'search-filter?'+new URLSearchParams({q,size:n}))).hits||[]).map(h=>fromNih(h._id,h._source,(h._source.allIngredients||[]).map(i=>i.name))));
const official={
  // By name, for the shelves.
  search:(q,tab)=>{const t=terms(q);return !t.length?Promise.resolve([]):tab==='supps'?nih(t.join(' ')):fda(`openfda.brand_name:(${t.join(' AND ')}) AND ${OTC}`)},
  // By barcode: an exact match, so it can be used right away.
  async barcode(code){
    if(!/^\d{8,14}$/.test(code))return null;
    const short=code.replace(/^0+/,'').padStart(12,'0'),got=await Promise.all([fda(`openfda.upc:("${short.padStart(13,'0')}" "${short}") AND _exists_:inactive_ingredient`,1).catch(()=>[]),nih(short,1).then(a=>a.length?official.open(a[0].code):null).then(p=>p&&p.upc===short?[p]:[]).catch(()=>[])]);
    return got[0][0]||got[1][0]||null;
  },
  async open(code){
    const id=code.slice(4);
    if(code.startsWith('fda-'))return (await fda(`set_id:"${id.replace(/[^\w-]/g,'')}"`,1))[0]||null;
    const x=await get(NIH+'label/'+encodeURIComponent(id));if(!x.fullName)return null;
    const names=[],walk=a=>{for(const r of a||[]){if(r.nestedRows?.length)walk(r.nestedRows);else names.push(r.name)}};walk(x.ingredientRows);
    return {...fromNih(id,x,[...names,...(x.otheringredients?.ingredients||[]).map(i=>i.name)]),upc:(x.upcSku||'').replace(/\D/g,'')};
  }
};
// Same words in the name, and the same brand when both are known.
function alike(p,x){
  const a=[...new Set(stem(title(p)))],b=new Set([...stem(title(x)),...stem(brand(x))]),br=stem(brand(p));
  // A name that is only the brand could be anything they make.
  if(!a.some(w=>!br.includes(w))||br.length&&!br.some(w=>b.has(w)))return 0;
  return a.filter(w=>b.has(w)).length/a.length;
}
// A product has no ingredient list: look everywhere we can.
async function findList(p,n){
  const box=$('#online');if(!box)return;box.innerHTML='<p>Looking for the ingredients online…</p>';
  const exact=await official.barcode(p.code).catch(()=>null);if(n!==run)return;
  if(exact){Object.assign(p,{ingredients_text:exact.ingredients_text,ingredients_text_en:'',ingredients:null,source:exact.source,supp:p.supp||exact.supp});if(exact.categories_tags.length)p.categories_tags=[...(p.categories_tags||[]),...exact.categories_tags];done.delete(p);say('');product(p,n);return}
  const words=[brand(p).split(',')[0],title(p)].join(' ').trim(),supp=isSupp(p),tab=supp?'supps':p.kind==='house'?'house':p.kind==='food'?'food':'beauty';
  const got=await Promise.all([online(words,p.kind,tab).catch(()=>[]),tab==='food'||tab==='house'?[]:official.search(supp?words:title(p),supp?'supps':'skin').catch(()=>[])]);if(n!==run||!$('#online'))return;
  const a=uniq(got.flat().filter(x=>x.code!==p.code&&ingredients(x))).map(x=>({x,s:alike(p,x)})).filter(y=>y.s>=.6).sort((x,y)=>y.s-x.s).slice(0,5);
  box.innerHTML=a.length?`<p><b>Found online.</b> Is one of these the same product? Check the name and size, because formulas can differ.</p>${a.map(({x})=>`<button class="ir" data-code="${esc(x.code)}" data-k="${esc(x.kind)}"><span><b>${esc(title(x))}</b><small>${esc([brand(x),x.quantity,x.source?.n].filter(Boolean).join(', '))}</small></span></button>`).join('')}`
    :'<p>We looked in the free databases and found no list for this one. Add it from the label instead.</p>';
}
