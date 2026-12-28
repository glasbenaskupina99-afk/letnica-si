// Naslovnice: ugibanje letnice stare naslovnice v petih poskusih
{
const $=i=>document.getElementById(i),MAX=5,N=5,KEY='letnica-v1';
const ic=n=>`<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
let P=[],A,B,S;
const form=(n,a)=>a[n%100===1?0:n%100===2?1:n%100===3||n%100===4?2:3];
const tr=n=>n+' '+form(n,['poskus','poskusa','poskusi','poskusov']);
const pt=n=>n+' '+form(n,['točka','točki','točke','točk']);
const cur=()=>P.find(p=>p.id===S.ids[S.r]);
const won=()=>S.g.includes(cur().year),done=()=>won()||S.g.length>=MAX;
const pts=()=>won()?Math.max(10,120-20*S.g.length-10*S.h):0;
const lim=()=>{const y=cur().year;return[Math.max(A,...S.g.filter(g=>g<y).map(g=>g+1)),Math.min(B,...S.g.filter(g=>g>y).map(g=>g-1))]};
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch{}};
const mix=a=>{for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
function fresh(o={}){let seen=o.seen||[];let pool=P.filter(p=>!seen.includes(p.id));if(pool.length<N){seen=[];pool=P.filter(p=>!(o.ids||[]).includes(p.id));if(pool.length<N)pool=[...P]}
 const ys=[],pick=mix([...pool]).filter(p=>!ys.includes(p.year)&&ys.push(p.year));const ids=pick.slice(0,N).map(p=>p.id); // v eni igri se letnica ne ponovi
 return{ids,seen:[...seen,...ids],log:[],r:0,g:[],h:0,sum:0,best:o.best||0,v:null}}
function setY(v){v=Math.min(B,Math.max(A,Math.round(v)||A));$('y').value=$('sl').value=S.v=v}
function draw(){const c=cur(),d=done(),[lo,hi]=lim(),pc=v=>(v-A)/(B-A)*100+'%';
 $('stat').textContent=pt(S.sum+(d?pts():0))+(S.best?` · rekord ${S.best}`:'');
 const log=[...(S.log||[])];if(d)log[S.r]=won();
 $('dots').innerHTML=S.ids.map((_,i)=>`<div class="round-dot ${log[i]===true?'ok':log[i]===false?'no':''} ${i===S.r?'current':''}">${i+1}</div>`).join('');
 $('dots').setAttribute('aria-label',`Naslovnica ${S.r+1} od ${S.ids.length}`);
 if($('pic').getAttribute('src')!==c.src)$('pic').src=$('big').src=c.src;
 $('paper').textContent=c.paper;const n=MAX-S.g.length;
 $('left').textContent=d?'':`Katerega leta je izšel? Še ${tr(n)}.`;
 $('tries').innerHTML=Array.from({length:MAX},(_,i)=>{const g=S.g[i];if(g==null)return d?'':`<li class="${i===S.g.length?'next':'no'}">${i+1}. poskus</li>`;
  if(g===c.year)return`<li class="ok">${ic('check')}<b>${g}</b>Zadetek</li>`;const near=Math.abs(g-c.year)<=3?', čisto blizu':'';
  return`<li class="${g<c.year?'up':'down'}">${ic(g<c.year?'up':'down')}<b>${g}</b>${g<c.year?'Letnica je višja':'Letnica je nižja'}${near}</li>`}).join('');
 $('f').hidden=d;$('hb').hidden=d&&!S.h;$('hint').hidden=d;$('end').hidden=$('facts').hidden=!d;
 $('lo').textContent=A;$('hi').textContent=B;$('mid').textContent=`Možno: ${lo}–${hi}`;$('span').style.left=pc(lo);$('span').style.width=(hi-lo)/(B-A)*100+'%';
 $('marks').innerHTML=S.g.map(g=>`<i style="left:${pc(g)}"></i>`).join('');
 $('hints').replaceChildren(...c.hints.slice(0,S.h).map(t=>{const l=document.createElement('li');l.textContent=t;return l}));
 const k=c.hints.length-S.h;$('hint').disabled=!k;$('hint').textContent=k?`Namig (−10 točk, še ${k})`:'Ni več namigov';
 if(S.v==null)setY((A+B)/2);else setY(S.v);
 if(d){const last=S.r===S.ids.length-1,t=S.sum+pts(),w=won();
  $('verdict').className='verdict '+(w?S.g.length===1?'v-gold':'v-hot':'v-timeout');
  $('tag').textContent=w?`Zadetek v ${S.g.length}. poskusu`:'Tokrat ni šlo. Pravilna letnica je';
  $('ans').textContent=c.year;$('res').textContent=`${c.date} · ${pt(pts())}`;
  $('total').textContent=last?`Končni rezultat: ${t} od ${100*S.ids.length}${t>S.best?', nov rekord!':''}`:'';
  $('about').textContent=c.about;$('story').textContent=c.story;$('next').textContent=last?'Nova igra':'Naslednja naslovnica'}
 save()}
const say=t=>$('msg').textContent=t;
$('f').onsubmit=e=>{e.preventDefault();if(done())return;const v=+$('y').value,[lo,hi]=lim();
 if(!Number.isInteger(v)||v<A||v>B)return say(`Vpiši letnico med ${A} in ${B}.`);
 if(v<lo||v>hi)return say(`To je že izključeno. Letnica je med ${lo} in ${hi}.`);
 S.g.push(v);const y=cur().year;if(!done()){const[a,b]=lim();setY(v<y?Math.min(b,Math.max(a,v+5)):Math.max(a,Math.min(b,v-5)));say(v<y?'Višje. Časopis je novejši.':'Nižje. Časopis je starejši.')}else say('');
 draw();if(done())$('facts').scrollIntoView({block:innerWidth<=760?'start':'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})};
$('hint').onclick=()=>{S.h++;draw()};
$('next').onclick=()=>{const t=S.sum+pts();if(S.r===S.ids.length-1){S.best=Math.max(S.best,t);S=fresh(S)}else Object.assign(S,{log:[...(S.log||[]).slice(0,S.r),won()],sum:t,r:S.r+1,g:[],h:0,v:null});say('');draw();scrollTo(0,0);$('win').focus({preventScroll:true})};
$('sl').oninput=e=>setY(e.target.value);
$('y').oninput=e=>{const v=+e.target.value;if(v>=A&&v<=B){$('sl').value=S.v=v}};
$('minus').onclick=()=>setY(+$('y').value-1);$('plus').onclick=()=>setY(+$('y').value+1);
let z=1;const pan=$('pan');
function zoom(n){n=Math.min(4,Math.max(1,n));const cx=(pan.scrollLeft+pan.clientWidth/2)/pan.scrollWidth,cy=(pan.scrollTop+pan.clientHeight/2)/pan.scrollHeight;z=n;$('big').style.width=Math.min(pan.clientWidth,900)*z+'px';pan.scrollLeft=cx*pan.scrollWidth-pan.clientWidth/2;pan.scrollTop=cy*pan.scrollHeight-pan.clientHeight/2}
$('win').onclick=()=>{if(!P.length)return;$('dlg').showModal();z=1;zoom(innerWidth<680?2:1);pan.scrollTo(0,0)};
$('zi').onclick=()=>zoom(z*1.4);$('zo').onclick=()=>zoom(z/1.4);$('zc').onclick=()=>$('dlg').close();
let dr;pan.onpointerdown=e=>{if(e.pointerType==='mouse'){dr=[e.clientX+pan.scrollLeft,e.clientY+pan.scrollTop];pan.setPointerCapture(e.pointerId);e.preventDefault()}};
pan.onpointermove=e=>{if(dr)pan.scrollTo(dr[0]-e.clientX,dr[1]-e.clientY)};pan.onpointerup=pan.onpointercancel=()=>dr=0;
// Tema je skupna z glavno igro; shranimo jo le v že obstoječe stanje
$('theme').onclick=()=>{const l=document.documentElement.dataset.theme!=='light';if(l)document.documentElement.dataset.theme='light';else delete document.documentElement.dataset.theme;
 try{const k='letnica_si_state_v2',o=JSON.parse(localStorage.getItem(k));if(o){o.theme=l?'light':'dark';localStorage.setItem(k,JSON.stringify(o))}}catch{}};
const start=async d=>{try{P=await(await fetch('naslovnice/pages.json')).json()}catch{$('paper').textContent='Časopisov ni bilo mogoče naložiti. Osveži stran.';return}
 A=Math.min(1840,...P.map(p=>p.year));B=Math.max(1950,...P.map(p=>p.year));
 for(const i of['y','sl']){$(i).min=A;$(i).max=B}
 S=d?.ids?d:null;if(!S)try{S=JSON.parse(localStorage.getItem(KEY))}catch{}
 if(!S?.ids?.every(i=>P.some(p=>p.id===i))||S.ids.length<Math.min(N,P.length))S=fresh(S||{});draw()};
const hot=window.claude?.hot;hot?.snapshot?.(()=>S);hot?.ready?hot.ready(start):start(hot?.data);
}
