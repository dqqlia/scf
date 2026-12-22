// Healthier alternatives for products with a low score. Same type of product, real scores.
const TYPES=[['sunscreen',/sun ?screen|sun[- ](cream|milk|lotion|care)|solaire|\bspf ?\d/i],['shampoo',/shampoo|shampoing/i],['conditioner',/conditioner|apr[eè]s-shampo/i],['toothpaste',/tooth ?paste|dentifrice/i],['mouthwash',/mouth ?wash|bain de bouche/i],['deodorant',/deodorant|d[ée]odorant|antiperspirant/i],['mascara',/mascara/i],['lipstick',/lipstick|rouge [aà] l[eè]vres/i],['foundation',/foundation|fond de teint/i],['eyeliner',/eye ?liner/i],['nail polish',/nail polish|vernis/i],['lip balm',/lip balm|baume [aà] l[eè]vres/i],
 ['shower gel',/shower|body wash|gel douche/i],['hand cream',/hand cream|cr[eè]me mains|hand-creams/i],['face mask',/face mask|masque visage/i],['serum',/serum|s[ée]rum/i],['cleanser',/cleans(er|ing)|nettoyant|face wash|micellar/i],['soap',/\bsoaps?\b|\bsavons?\b/i],['body lotion',/body (lotion|milk|cream)|lait corps|body-milks/i],['moisturizer',/moisturi[sz]|hydrat|face cream|cr[eè]me|\bcream\b|\blotion\b/i],
 ['laundry detergent',/laundry|lessive|detergent|waschmittel/i],['dish soap',/dish ?(soap|wash)|vaisselle/i],['cleaner',/cleaner|nettoyant|spray/i]];
const typeOf=p=>{const t=title(p)+' '+(p.categories_tags||[]).join(' ');return TYPES.find(([n,re])=>re.test(t))};
// Never swap a sunscreen for a weaker one, or one that does not say its SPF.
const spf=p=>+(title(p).match(/(?:spf|fps|lsf|ip)\s*:?\s*(\d{2})/i)?.[1]||0);
// Everyday food swaps. Tapping one searches for it.
const SWAPS=[[/sausages|hams|bacons?|salami|hot-dogs|cured-meats|prepared-meats|jerky|pepperoni/,['Chicken breast','Canned tuna','Hummus','Lentils']],[/(?<!non-)alcoholic|beers|wines|spirits/,['Sparkling water','Alcohol-free beer','Kombucha']],[/sodas|carbonated-drinks|sweetened-beverages|energy-drinks|colas/,['Sparkling water','Unsweetened iced tea']],[/chips|crisps|salty-snacks/,['Plain popcorn','Unsalted nuts']],[/candies|chocolates|confectioneries|sweet-spreads/,['Dark chocolate 85%','Peanut butter no sugar added','Dried fruit']],[/biscuits|cookies|cakes|pastries|sweet-snacks/,['Oat crackers','Rice cakes','Fruit bars']],[/breakfast-cereals/,['Plain oatmeal','Unsweetened muesli','Shredded wheat']],[/ice-creams|desserts/,['Plain Greek yogurt','Frozen fruit']]];
const swapsFor=p=>p.kind==='food'&&!isSupp(p)?SWAPS.find(([re])=>re.test((p.categories_tags||[]).join(' ')))?.[1]||[]:[];
async function healthier(p){
  const mine=analyze(p),s=score(p);if(!mine||!s)return [];
  const supp=isSupp(p);let pool=[],ok=()=>true;
  if(supp)pool=await official.search(title(p),'supps');
  else if(p.kind!=='food'){
    const t=typeOf(p);if(!t)return [];ok=x=>typeOf(x)?.[0]===t[0]&&ctxOf(x)===ctxOf(p)&&(t[0]!=='sunscreen'||spf(x)>=Math.max(30,Math.min(50,spf(p))));
    const q=new URLSearchParams({search_terms:t[0],search_simple:1,action:'process',json:1,page_size:80,sort_by:'unique_scans_n',fields:FIELDS});
    const [a,b]=await Promise.allSettled([get(`${HOST[p.kind]}/cgi/search.pl?${q}`),p.kind==='beauty'?official.search(t[0],'skin'):[]]);
    if(a.status==='rejected'&&!b.value?.length)throw a.reason;
    pool=[...(a.value?.products||[]).map(x=>({...x,kind:p.kind})),...(b.value||[])];
  }
  const seen=new Set([title(p).toLowerCase()]);
  // Only suggest products we know well: most ingredients rated and a clearly higher score.
  return pool.filter(x=>x.code!==p.code&&ingredients(x)&&ok(x)&&!x.source?.old&&!avoided(x).length).map(x=>({x,r:analyze(x),s:score(x)}))
    .filter(y=>y.s&&y.r.total>=3&&y.r.cover>=.85&&(supp?y.r.v>=mine.v+5:y.s.v>=75&&y.s.v>=s.v+10)).sort((a,b)=>(prefs.ff&&p.kind==='beauty'?noScent(b.x)-noScent(a.x):0)||b.r.v-a.r.v)
    .filter(({x})=>{const t=title(x).toLowerCase();return !seen.has(t)&&seen.add(t)}).slice(0,6);
}
// Every suggestion says why it is here.
const noScent=x=>!!analyze(x)&&!analyze(x).rows.some(r=>r.entry?.cls==='Fragrance ingredient');
function reason(p,x,s){
  const mine=score(p),have=new Set(analyze(x).rows.map(r=>r.entry?.id)),not=(mine?.cuts||[]).filter(c=>c.pts>=1.5&&!have.has(c.id)).slice(0,2).map(c=>c.name);
  return [isSupp(p)?'Fewer flagged ingredients':`${s.v-mine.v} points higher`,not.length?'no '+Logic.list(not):'',p.kind==='beauty'&&prefs.ff&&noScent(x)?'fragrance-free':''].filter(Boolean).join(', ');
}
const foodReason=(p,x)=>[x.nutriscore_grade<p.nutriscore_grade?`Grade ${x.nutriscore_grade.toUpperCase()} instead of ${p.nutriscore_grade.toUpperCase()}`:'',x.nova_group&&p.nova_group&&x.nova_group<p.nova_group?'less processed':''].filter(Boolean).join(', ')||'Better overall nutrition rank';
const scored=(p,a)=>`<div class="shelves">${a.map(({x,s})=>item(x,s,reason(p,x,s))).join('')}</div>`;
async function showBetter(p,s,n){
  const box=$('#better');if(!box)return;const food=p.kind==='food'&&!isSupp(p),graded=food&&rank(p)!==null;
  if(graded?rank(p)<=1:!s||s.v>=75)return;
  const bad=[...new Map((s?.cuts||[]).filter(c=>c.pts>=1.5).map(c=>[c.id,c])).values()].slice(0,3),swaps=s&&s.v<75?swapsFor(p):[];
  const tip=(bad.length&&s.v<75?`<div class="receipt slim"><h3>What to look for</h3><p>Pick one without these, or with them lower on the list:</p>${bad.map(c=>row(c.name,Engine.get(c.id).cls,Engine.pick(Engine.get(c.id),ctxOf(p)),`data-ing="${c.id}"`)).join('')}</div>`:'')+(swaps.length?`<h2 class="aisle">Easy swaps</h2><p class="lead">Tap one to search for it. Check its score too.</p><div class="row tools">${swaps.map(w=>`<button class="btn" data-swap="${esc(w)}">${esc(w)}</button>`).join('')}</div>`:'');
  const put=h=>{if(n===run&&$('#better'))$('#better').innerHTML=`<h2 class="aisle">Better options</h2>${h}${tip}`};put('<p class="lead">Looking for healthier ones…</p>');
  try{
    if(graded){const a=await better(p);put(a.length?'<p class="lead">Same type of product, with a better nutrition grade or less processing.</p>'+`<div class="shelves">${a.map(x=>item(x,null,foodReason(p,x))).join('')}</div>`:'<p class="lead">None found in this category.</p>')}
    else{const a=await healthier(p);put(a.length?`<p class="lead">${isSupp(p)?'Same kind of supplement, with fewer flagged ingredients. Ask a pharmacist before you switch.':'Same type of product, with a higher score.'}</p>`+scored(p,a):`<p class="lead">${food?'There is no nutrition grade to compare this one with.':'We found no clearly better one in the free databases.'}</p>`)}
  }catch{put('<p class="lead">These could not load. Try again in a minute.</p>')}
}
$('#view').addEventListener('click',e=>{const t=e.target.closest('[data-swap]');if(!t)return;kind='food';store('kind',kind);kinds();$('#q').value=t.dataset.swap;search(t.dataset.swap);scrollTo(0,0)});
