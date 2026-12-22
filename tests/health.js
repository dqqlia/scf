// Weekly check: do the reference links and the free databases still answer? Writes a short report.
const fs=require('fs'),path=require('path'),db=JSON.parse(fs.readFileSync(path.join(__dirname,'../data/ingredients.json'))),L=require('../logic.js');
const wait=ms=>new Promise(r=>setTimeout(r,ms)),head={'user-agent':'SCF link check (github.com/dqqlia/scf)'};
const get=async u=>{for(let i=0;i<3;i++){try{const r=await fetch(u,{headers:head,signal:AbortSignal.timeout(25000)});if(r.status<500&&r.status!==429)return r.status}catch{}await wait(4000)}return 0};
(async()=>{
  const out=['# SCF health check','','## Databases'],API={'Food':'https://world.openfoodfacts.org/api/v2/product/3017620422003.json?fields=code','Food search':'https://search.openfoodfacts.org/search?q=granola&page_size=1','Beauty':'https://world.openbeautyfacts.org/api/v2/product/8001090662231.json?fields=code','FDA labels':'https://api.fda.gov/drug/label.json?limit=1','NIH labels':'https://api.ods.od.nih.gov/dsld/v9/search-filter?q=zinc&size=1','PubMed':'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=16185284&retmode=json'};
  let bad=0;for(const [n,u] of Object.entries(API)){const s=await get(u);if(s!==200)bad++;out.push(`- ${s===200?'OK':'PROBLEM'}: ${n} (${s||'no answer'})`)}
  out.push('','## References');const refs=[...Object.values(db.refs),...Object.values(L.REF)],broken=[];
  // Some official sites refuse robots (403). Only a missing page counts as broken.
  for(const r of new Map(refs.map(r=>[r.u,r])).values()){const s=await get(r.u);if(s===404||s===410)broken.push(`- BROKEN: ${r.t} ${r.u}`);await wait(400)}
  out.push(broken.length?broken.join('\n'):'- No missing pages');
  const n=db.items.length,no=db.items.filter(e=>!e.refs.length).length;out.push('','## Coverage',`- ${n} ingredients, ${n-no} with a reference, ${no} without one`);
  const t=out.join('\n');console.log(t);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,t+'\n');process.exit(bad||broken.length?1:0);
})();
