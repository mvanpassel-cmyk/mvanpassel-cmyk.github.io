"use strict";
/* Progress since 2017: ten survey rounds as a river of levels, with the chosen country's own course through it.
   Called by index.html after every change of country or comparison group: TracssProgress.show(country, isoCodesInGroup, groupLabel). */
window.TracssProgress=(function(){
let H=null, qi=0, last=null; const el=document.getElementById("progress"), $$=(s,r=el)=>r.querySelector(s);
const E=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const V=c=>"ABCDE".indexOf(c), pc=(a,b)=>Math.round(100*a/b)+"%", col=i=>`var(--l${i})`, tx=i=>i>2?"var(--t3)":"var(--t0)";
const first=s=>s[1]!=="-"?1:s[2]!=="-"?2:-1, lastI=s=>s[9]!=="-"?9:s[8]!=="-"?8:-1;       // 2018 or 2019 against 2026 or 2025
const chg=(s)=>{const a=first(s),b=lastI(s);return a<0||b<0?null:V(s[b])-V(s[a])};
const NUM=["no","one","two","three","four","five","six","seven","eight","nine","ten"], cap=s=>String(s).replace(/^./,x=>x.toUpperCase());
const fair=()=>H.q.map((q,i)=>q.fair?i:-1).filter(i=>i>=0);
const art=n=>(/^(Netherlands|Philippines|Gambia|Bahamas|Maldives|Seychelles|Comoros|Congo|Central African Republic|Democratic|Dominican Republic|Republic of|United|Russian|Syrian|Marshall|Solomon|Cook|Lao People)/.test(n)?"The ":"")+E(n);
async function load(){ if(!H) H=await fetch("data/progress.json").then(r=>{if(!r.ok)throw 0;return r.json()}); }

function sums(isos,Q=fair()){let u=0,d=0,n=0; isos.forEach(c=>{const h=H.c[c]; if(h) Q.forEach(i=>{const g=chg(h.s[i]); if(g!=null){n++;if(g>0)u++;if(g<0)d++}})}); return {u,d,n}}

/* questions that kept their levels but came to cover more or less: name them, and show the result without them */
function scopeNote(){
  const sc=fair().filter(i=>H.q[i].scope); if(!sc.length) return "";
  const x=sums(Object.keys(H.c),fair().filter(i=>!H.q[i].scope)), a=sums(Object.keys(H.c)), t=sc.map(i=>H.q[i].scope);
  return `<li>The levels stayed the same, but ${NUM[sc.length]||sc.length} of the ${NUM[fair().length]||fair().length} questions came to cover more or less: ${E(t.slice(0,-1).join("; ").replace(/^R/,"r"))}; and ${E(t[t.length-1])}. Without them the picture is much the same: over all countries ${pc(x.u,x.n)} higher and ${pc(x.d,x.n)} lower, against ${pc(a.u,a.n)} and ${pc(a.d,a.n)} with them.</li>`;
}

async function show(c,group,label){
  last=[c,group,label];
  try{await load()}catch(e){el.innerHTML="";return}
  if(last[0]!==c||last[1]!==group) return;
  const me=H.c[c.iso], m=sums([c.iso]), g=sums(group), eq=m.n-m.u-m.d, F=fair().length;
  const mv=group.map(i=>{const h=H.c[i]; if(!h) return null; const x=fair().map(k=>chg(h.s[k])).filter(v=>v!=null); return x.length>=7?{i,n:h.n,g:x.reduce((a,b)=>a+b,0),u:x.filter(v=>v>0).length,d:x.filter(v=>v<0).length,k:x.length}:null}).filter(Boolean).sort((a,b)=>b.g/b.k-a.g/a.k);
  const li=o=>`<li><button type="button" class="lk" data-iso="${o.i}">${E(o.n)}</button> <span class="muted">${o.u} up, ${o.d} down</span></li>`;
  el.innerHTML=`<h2>Progress since 2017</h2>
  <p class="psay">${m.n?`${art(c.n)} rates itself <b class="pu">higher on ${m.u||"none"}</b>, the same on ${eq||"none"} and <b class="pd">lower on ${m.d||"none"}</b> of ${m.n===F?`the ${F}`:m.n} questions whose levels have meant the same since 2018.`:`${art(c.n)} has too few answers to compare over the years.`}</p>
  <p class="lead" style="margin-bottom:10px">${E(label)}, ${pc(g.u,g.n)} of the answers are higher than in 2018, ${pc(g.n-g.u-g.d,g.n)} are the same and ${pc(g.d,g.n)} are lower. These are countries’ own scores.</p>
  <div class="pgrid" id="pgrid"></div>
  <div class="phead"><h4 id="pqt"></h4><p class="small muted" id="pqn"></p></div>
  <div id="priver"></div>
  <p class="small muted" id="prd" aria-live="polite"></p>
  ${mv.length>9?`<div class="pmove"><div><h4>Climbed most</h4><ol>${mv.slice(0,8).map(li).join("")}</ol></div><div><h4>Fell most</h4><ol>${mv.slice(-8).reverse().map(li).join("")}</ol></div></div><p class="small muted">Sum of the steps on the ${NUM[F]||F} questions that kept the same levels, from 2018 (or 2019) to 2026 (or 2025). Only countries with at least 7 of them. Choose a name to see that country.</p>`:""}
  <details class="opts" style="margin-left:0"><summary>How this is measured</summary><ul class="small">
    <li>Source: the <a href="https://amrcountryprogress.org/resources" rel="noopener">data exports of all ten rounds</a>. A round carries the year in which it closed; 2017 is the first one (2016–17). Fewer countries answered in 2020.</li>
    <li>Question numbers changed in 2022 and 2025; questions are matched on their content. For the 2017 to 2026 questionnaires we compared the wording of the levels. ${cap(NUM[F]||F)} questions kept the same levels from 2018 on. In the grid, a line between two years marks a change in meaning, so do not compare across it.</li>
    ${scopeNote()}
    <li>A higher level is what a country reports, not what an outsider has checked. For an outside view, see the <a href="../jee-good-practices/#/progress/${E(c.iso)}">JEE progress of ${art(c.n).replace(/^The /,"the ")}</a>.</li></ul></details>`;
  el.querySelectorAll(".lk").forEach(b=>b.onclick=()=>pick(b.dataset.iso));
  grid(me); river(me,group,c);
}
function pick(iso){const s=document.getElementById("cty"), i=D.countries.findIndex(c=>c.iso===iso); if(i<0) return; s.value=i; s.onchange({target:s}); el.scrollIntoView({block:"start"})}

/* thirteen questions, ten rounds, one country */
function grid(me){
  $$("#pgrid").innerHTML=`<table class="pg"><thead><tr><th scope="col"><span class="srx">Question</span></th>${H.years.map(y=>`<th scope="col">${matchMedia("(max-width:640px)").matches?"’"+String(y).slice(2):y}</th>`).join("")}<th scope="col" class="pch">since 2018</th></tr></thead><tbody>${H.q.map((q,i)=>{const s=me?me.s[i]:"----------", g=q.fair?chg(s):null;
    return `<tr class="${i===qi?"on":""}"><th scope="row"><button type="button" data-q="${i}" aria-pressed="${i===qi}">${E(q.t)}</button></th>${[...s].map((l,k)=>`<td class="${q.rew.includes(H.years[k])?"rw":""}" title="${H.years[k]}, question ${q.ids[k]}: ${l==="-"?"no answer":"level "+l}">${l==="-"?`<i class="na"></i>`:`<i style="background:${col(V(l))};color:${tx(V(l))}">${l}</i>`}</td>`).join("")}<td class="pch">${g==null?`<span class="muted">${q.fair?"–":"reworded"}</span>`:g>0?`<b class="pu">▲ ${g}</b>`:g<0?`<b class="pd">▼ ${-g}</b>`:`<span class="muted">same</span>`}</td></tr>`}).join("")}</tbody></table>`;
  $$("#pgrid").querySelectorAll("button").forEach(b=>b.onclick=()=>{qi=+b.dataset.q; grid(me); river(me,last[1],last[0]); if(innerWidth<=640) $$(".phead").scrollIntoView({block:"start"})});
}

/* the river: one column per round, bands between the columns are countries moving from level to level */
function river(me,group,c){
  const q=H.q[qi], box=$$("#priver"), Y=H.years, S=group.map(i=>H.c[i]&&H.c[i].s[qi]).filter(Boolean), mine=me?me.s[qi]:null;
  $$("#pqt").textContent=q.t; const lastN=S.filter(s=>s[9]!=="-").length, hi=k=>{const v=S.filter(s=>s[k]!=="-");return v.length?v.filter(s=>V(s[k])>=2).length/v.length:null};
  $$("#pqn").innerHTML=`Question <a href="#q-${q.id}">${q.id}</a> in 2026. Each block is a group of countries at one level, E on top; the bands show who moved between two rounds.${mine&&/[A-E]/.test(mine)?` The dark line is ${art(c.n).replace(/^The /,"the ")}.`:""}`;
  const k0=q.rew.includes(2018)?1:0;
  $$("#prd").innerHTML=`Level C or higher: ${pc(hi(k0),1)} of the countries that answered in ${Y[k0]}, ${pc(hi(9),1)} in 2026 (${lastN} countries).${q.rew.filter(y=>y>2018).length?` The levels were reworded in ${q.rew.filter(y=>y>2018).join(" and ")}, so part of the shift comes from the question.`:""}`;
  function draw(){
    const w=box.clientWidth, sm=w<560, Hh=sm?330:390, T=26, Bm=22, bw=sm?17:30, gap=(w-bw)/9, n=Math.max(...Y.map((_,k)=>S.filter(s=>s[k]!=="-").length)), g=3, u=(Hh-T-Bm-4*g)/n;
    const C=Y.map((_,k)=>{const a=[0,0,0,0,0]; S.forEach(s=>{if(s[k]!=="-")a[V(s[k])]++}); const tot=a.reduce((x,y)=>x+y,0), h=tot*u+4*g; let y=T+(Hh-T-Bm-h)/2; const p=[]; for(let l=4;l>=0;l--){p[l]={y,h:a[l]*u,n:a[l],o:0,i:0};y+=a[l]*u+g} return {p,tot,x:k*gap}});
    let f="", b="", line=[], t="";
    for(let k=0;k<9;k++){const M=[...Array(5)].map(()=>[0,0,0,0,0]); S.forEach(s=>{if(s[k]!=="-"&&s[k+1]!=="-")M[V(s[k])][V(s[k+1])]++});
      const A=C[k],Z=C[k+1],x1=A.x+bw,x2=Z.x,mx=(x1+x2)/2, out=[0,0,0,0,0], inn=[0,0,0,0,0], ya={};
      for(let a=4;a>=0;a--) for(let z=4;z>=0;z--){ya[a+"-"+z]=A.p[a].y+out[a];out[a]+=M[a][z]*u}
      for(let z=4;z>=0;z--) for(let a=4;a>=0;a--){const v=M[a][z]; if(!v) continue; const y1=ya[a+"-"+z], y2=Z.p[z].y+inn[z], h=v*u; inn[z]+=h;
        f+=`<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}C${mx.toFixed(1)} ${y1.toFixed(1)} ${mx.toFixed(1)} ${y2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}V${(y2+h).toFixed(1)}C${mx.toFixed(1)} ${(y2+h).toFixed(1)} ${mx.toFixed(1)} ${(y1+h).toFixed(1)} ${x1.toFixed(1)} ${(y1+h).toFixed(1)}Z" fill="${col(z)}" opacity="${a===z?.5:.62}"><title>${Y[k]} to ${Y[k+1]}: ${v} ${v===1?"country":"countries"} from ${"ABCDE"[a]} to ${"ABCDE"[z]}</title></path>`}}
    C.forEach((o,k)=>{for(let l=4;l>=0;l--){const p=o.p[l]; if(!p.n) continue; b+=`<rect x="${o.x.toFixed(1)}" y="${p.y.toFixed(1)}" width="${bw}" height="${Math.max(1,p.h).toFixed(1)}" fill="${col(l)}"><title>${Y[k]}: ${p.n} of ${o.tot} countries at level ${"ABCDE"[l]}</title></rect>`; if(p.h>15&&!sm) b+=`<text x="${o.x+bw/2}" y="${(p.y+p.h/2+4).toFixed(1)}" text-anchor="middle" style="font-size:12px;font-weight:700;fill:${tx(l)}">${p.n}</text>`}
      t+=`<text x="${o.x+bw/2}" y="${Hh-5}" text-anchor="middle" style="fill:var(--muted);font-size:${sm?11:13}px">${sm?"’"+String(Y[k]).slice(2):Y[k]}</text>`;
      if(q.rew.includes(Y[k])&&k) t+=`<line x1="${o.x-(gap-bw)/2}" x2="${o.x-(gap-bw)/2}" y1="16" y2="${Hh-Bm+2}" stroke="var(--ink)" stroke-dasharray="2 4"/><text x="${o.x-(gap-bw)/2}" y="11" text-anchor="${k<2?"start":"middle"}" style="fill:var(--muted);font-size:${sm?10.5:12}px">reworded</text>`;
      if(mine&&mine[k]!=="-") line.push([o.x+bw/2,o.p[V(mine[k])].y+Math.max(1,o.p[V(mine[k])].h)/2,mine[k],k])});
    let d="",dots=""; line.forEach((p,i)=>{if(!i||line[i-1][3]!==p[3]-1)d+=`M${p[0].toFixed(1)} ${p[1].toFixed(1)}`;else{const o=line[i-1],mx=(o[0]+p[0])/2;d+=`C${mx.toFixed(1)} ${o[1].toFixed(1)} ${mx.toFixed(1)} ${p[1].toFixed(1)} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`} dots+=`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${sm?8.5:11}" fill="var(--mark)" stroke="var(--bg)" stroke-width="2"/><text x="${p[0].toFixed(1)}" y="${(p[1]+(sm?3.7:4.3)).toFixed(1)}" text-anchor="middle" style="font-size:${sm?10.5:12.5}px;font-weight:700;fill:var(--bg)">${p[2]}</text>`});
    box.innerHTML=`<svg width="${w}" height="${Hh}" viewBox="0 0 ${w} ${Hh}" role="img" aria-label="${E(q.t)}: number of countries at each level, 2017 to 2026.${mine?` ${E(c.n)}: ${[...mine].map((l,k)=>l==="-"?"":Y[k]+" "+l).filter(Boolean).join(", ")}.`:""}">${f}${b}${t}<path d="${d}" fill="none" stroke="var(--bg)" stroke-width="7" stroke-linecap="round"/><path class="course" d="${d}" fill="none" stroke="var(--mark)" stroke-width="3.2" stroke-linecap="round" pathLength="1"/>${dots}</svg>`;
  }
  draw(); let w0=box.clientWidth; if(river.ro) river.ro.disconnect(); river.ro=new ResizeObserver(()=>{if(box.isConnected&&Math.abs(box.clientWidth-w0)>3){w0=box.clientWidth;draw()}}); river.ro.observe(box);
}
/* one question's own history, for the list of questions below */
const strip=(iso,id)=>{if(!H) return ""; const i=H.q.findIndex(q=>q.id===id), h=H.c[iso]; if(i<0||!h) return ""; return `<div class="hist" title="${E(h.n)}, 2017 to 2026">${[...h.s[i]].map((l,k)=>`<span class="${H.q[i].rew.includes(H.years[k])&&k?"rw":""}"><i style="${l==="-"?"":`background:${col(V(l))};color:${tx(V(l))}`}" class="${l==="-"?"na":""}">${l==="-"?"":l}</i>’${String(H.years[k]).slice(2)}</span>`).join("")}</div>`};
return {show,load,strip,follow:id=>{const i=H?H.q.findIndex(q=>q.id===id):-1; if(i>=0){qi=i; if(last) show(...last)}}};
})();
