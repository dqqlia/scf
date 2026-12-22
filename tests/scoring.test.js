// Run with: node --test tests/
const test=require('node:test'),ok=require('node:assert/strict'),fs=require('fs'),path=require('path');
const E=require('../engine.js'),L=require('../logic.js'),db=JSON.parse(fs.readFileSync(path.join(__dirname,'../data/ingredients.json')));E.use(db);
const rate=(t,c='leave')=>E.rate(E.parse(t),c),names=t=>E.parse(t).map(x=>({text:x.text,id:E.match(x.text)?.id}));
const prod=(name,text,o={})=>({name,type:'',area:'face',ctx:'leave',often:'d',...o,rows:rate(text,o.ctx||'leave').rows});
const titles=a=>L.routine(a).map(f=>f.kind+':'+f.title);
test('score bands and colors',()=>{for(const [v,w] of [[100,'Excellent'],[90,'Excellent'],[89,'Good'],[75,'Good'],[74,'Moderate concerns'],[50,'Moderate concerns'],[49,'Poor'],[25,'Poor'],[24,'Very concerning'],[0,'Very concerning']])ok.equal(E.band(v)[0],w);for(let i=0;i<=100;i++)ok.equal(E.band(i)[1],E.risk(i)[1])});
test('simple safe product scores high',()=>ok.ok(rate('Water, Glycerin, Niacinamide, Panthenol').v>=90));
test('strong allergen left on skin scores low, and lower than washed off',()=>{const t='Water, Glycerin, Methylisothiazolinone, Methylchloroisothiazolinone';ok.ok(rate(t).v<=63);ok.ok(rate(t,'rinse').v>rate(t).v)});
test('a repeated ingredient counts once',()=>{ok.equal(E.parse('Water, Fragrance, Fragrance, FRAGRANCE').length,2);ok.equal(rate('Water, Fragrance, Fragrance').v,rate('Water, Fragrance').v)});
test('missing or unknown lists get no score',()=>{ok.equal(rate('').enough,false);ok.equal(rate('Zorblax, Quixotium, Blorp extractide').enough,false)});
test('very long lists work',()=>{const t=Array.from({length:300},(_,i)=>i%2?'Glycerin '+i:'Mystery'+i).join(', ');const s=Date.now(),r=rate(t);ok.ok(r.total>=150);ok.ok(r.v>=0&&r.v<=100);ok.ok(Date.now()-s<1500)});
test('names with commas stay whole',()=>ok.deepEqual(E.parse('Water, 1,2-Hexanediol, Glycerin').map(x=>x.text),['Water','1,2-Hexanediol','Glycerin']));
test('every score is 0 to 100 and every reference exists',()=>{const ids=new Set();for(const e of db.items){ok.ok(!ids.has(e.id),e.id);ids.add(e.id);for(const k of ['l','r','f'])if(e[k]!=null)ok.ok(e[k]>=0&&e[k]<=100,e.id);for(const r of e.refs)ok.ok(db.refs[r],e.id+' '+r)}});
test('formula change: added, removed, renamed, order',()=>{
  let d=L.diff(names('Water, Glycerin, Methylparaben'),names('Water, Glycerin, Phenoxyethanol'));ok.deepEqual([d.added.map(x=>x.text),d.removed.map(x=>x.text)],[['Phenoxyethanol'],['Methylparaben']]);
  d=L.diff(names('Water, Glycerin, Parfum'),names('Aqua, Glycerin, Fragrance'));ok.equal(d.changed,false);ok.equal(d.renamed.length,2);
  d=L.diff(names('Water, Glycerin, Niacinamide'),names('Water, Niacinamide, Glycerin'));ok.ok(d.order&&d.changed&&!d.added.length);
  ok.equal(L.diff(names('Water, Glycerin'),names('WATER, glycerin.')).changed,false);
  ok.ok(L.diff(names('sucre, sel, farine de ble, levure'),names('sugar, salt, wheat flour, yeast')).unsure)});
test('no warning is made up for ordinary products',()=>{ok.deepEqual(L.routine([prod('A','Water, Glycerin, Dimethicone'),prod('B','Water, Squalane, Panthenol')]),[]);ok.deepEqual(L.routine([]),[])});
test('acne treatments, exfoliants, retinoid, sun',()=>{
  const t=titles([prod('Wash','Water, Benzoyl Peroxide',{ctx:'rinse'}),prod('Gel','Water, Adapalene'),prod('Toner','Water, Glycolic Acid'),prod('Peel','Water, Salicylic Acid')]);
  for(const x of ['care:More than one acne treatment','care:Overlapping exfoliants','care:A retinoid and exfoliating acids','care:Sun protection'])ok.ok(t.includes(x),x);
  ok.ok(titles([prod('Toner','Water, Glycolic Acid'),prod('Sun','Water, Zinc Oxide',{type:'sunscreen'})]).includes('good:Sunscreen is in your routine'))});
test('salicylic acid alone gives no sun warning (the study found none)',()=>ok.deepEqual(L.routine([prod('Peel','Water, Salicylic Acid')]),[]));
test('different body areas are not mixed',()=>ok.deepEqual(L.routine([prod('Face','Water, Glycolic Acid',{ctx:'rinse'}),prod('Scalp','Water, Salicylic Acid',{area:'hair',ctx:'rinse'})]),[]));
test('fragrance counts only for products left on',()=>{const f='Water, Glycerin, Parfum';ok.ok(titles([prod('A',f),prod('B',f)]).includes('note:Fragrance in several products'));ok.ok(!titles([prod('A',f),prod('B',f,{ctx:'rinse'})]).includes('note:Fragrance in several products'))});
test('vitamin C needs all three partners, and must stay on',()=>{const r=(t,c)=>L.together({rows:rate(t).rows,ctx:c||'leave'}).length;ok.equal(r('Water, Ascorbic Acid, Tocopherol, Ferulic Acid'),1);ok.equal(r('Water, Ascorbic Acid, Tocopherol'),0);ok.equal(r('Water, Ascorbic Acid, Tocopherol, Ferulic Acid','rinse'),0)});
test('every finding with a claim about skin has a source',()=>{for(const f of L.routine([prod('A','Water, Adapalene, Benzoyl Peroxide, Glycolic Acid, Parfum, Methylisothiazolinone'),prod('B','Water, Retinol, Salicylic Acid, Parfum, Methylisothiazolinone, Benzoyl Peroxide')]))if(f.kind==='care')ok.ok(f.refs.length,f.title)});
test('data labels',()=>{ok.equal(L.origin({source:{n:'FDA label'}})[0],'Official label');ok.equal(L.origin({mine:true,ocr:true})[0],'Read from a photo');ok.equal(L.origin({mine:true})[0],'Typed in by you');ok.equal(L.origin({data_sources_tags:['producers','producer-ferrero']})[0],'Partly from the maker');ok.equal(L.origin({data_sources_tags:['apps']})[0],'Community database')});
