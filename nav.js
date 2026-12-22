// Moving between pages. Makes the phone's Back swipe go back one page inside SCF, to the same spot.
const trail=[];let at=-1,depth=0,going=false;
const DEEP=['showIng','showUnknown','showReport']; // pages with their own Back link
const put=(e,add)=>{
  const now=trail[at];
  if(now&&(now.key===e.key||now.name==='scan'))add=false; // same page again, or the camera closing
  if(add||at<0){trail.length=++at;trail[at]=e;try{history[at?'pushState':'replaceState']({at},'')}catch{}}
  else{trail[at]=e;trail.length=at+1}
};
const settle=async(name,out)=>{const e=trail[at];await out;if(trail[at]!==e)return;const h=$('#view h2')?.textContent;document.title=name==='home'||name==='scan'||!h?'SCF':h+' | SCF'};
function page(name){
  const f=window[name];
  window[name]=(...a)=>{
    if(going)return f(...a);
    if(!depth&&trail[at])trail[at].y=scrollY;
    if(!depth)page.next=null;
    depth++;let out;
    try{out=f(...a)}finally{depth--}
    page.next??={name,f,a,kind,key:name+(name==='home'?'':(name==='search'?kind:'')+JSON.stringify(a.map(x=>x?.code??x)))};
    if(!depth){put(page.next,true);settle(name,out)}
    return out;
  };
}
['home','search','open_','showSaved','showSettings','showGuide','showIng','showUnknown','showLabel','showHow','showRoutine','showCompare','showReport','scan'].forEach(page);
// The Back links on a page walk the same trail as the phone's Back swipe.
function goBack(other){let i=at-1;while(i>=0&&DEEP.includes(trail[i]?.name))i--;if(i>=0&&trail[i])history.go(i-at);else other()}
addEventListener('popstate',async ev=>{
  const to=ev.state?.at??0;if(trail[at])trail[at].y=scrollY;
  stop();
  const e=trail[to];at=trail[to]?to:0;
  if(!e||e.name==='scan'){trail[at]??={name:'home',key:'home',a:[]};return home()}
  if(e.kind&&e.kind!==kind){kind=e.kind;store('kind',kind);kinds()}
  if(e.name==='home')$('#q').value='';if(e.name==='search')$('#q').value=e.a[0];
  let out;going=true;try{out=e.f(...(e.name==='showGuide'?[$guide]:e.a))}finally{going=false}
  scrollTo(0,e.y||0);settle(e.name,out);await out;if(trail[at]===e)scrollTo(0,e.y||0);
});
try{history.scrollRestoration='manual'}catch{}
// Say so when there is no internet. Pages opened before still work.
const net=()=>{$('#net').hidden=navigator.onLine};addEventListener('online',net);addEventListener('offline',net);net();
if('serviceWorker' in navigator&&location.protocol!=='file:')addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));

kinds();home();start();
