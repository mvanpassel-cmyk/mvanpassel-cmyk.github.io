"use strict";
/* Progress view: #/progress (all countries) and #/progress/KEN (one country).
   Three yardsticks: two JEEs (outside team), SPAR (own yearly score) and TrACSS (own yearly score, AMR only). Data: data/progress.json. */
(function(){
let P=null, C=null;                                     // progress.json, and countries by code
const R1=n=>(Math.round(n*10)/10).toFixed(1), sg=n=>(n>0?"+":n<0?"−":"")+R1(Math.abs(n)), pct=(a,b)=>Math.round(100*a/b)+"%";
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length, nf=n=>n.toLocaleString("en");
const oldId=(id,ed)=>P.xwalk[id]?(ed===1?P.xwalk[id][0]:ed===2?P.xwalk[id][1]:id):null;
const lvl=(e,id)=>{const k=oldId(id,+e.edition);return k&&e.scores[k]?e.scores[k]:null};
const comp=e=>Object.keys(P.xwalk).map(id=>lvl(e,id)).filter(Boolean).map(s=>s[0]);      // all indicators that can be compared across editions
const pageUrl=(e,s)=>`${esc(e.pdfUrl)}#page=${s[1]}`;
const own=(code,i,y)=>{const c=P.spar.c[code]; if(!c) return null; const v=c.v[i*P.spar.years.length+y]; return v==="-"||v==="0"?null:+v};
function ownArea(code,area){                            // yearly own score of an area on the 1-5 scale
  if(area==="P4"){const t=P.tracss.c[code]; return t?P.tracss.years.map((y,k)=>{const v=t.map(s=>s[k]).filter(x=>x!=="-").map(Number);return v.length?[y,mean(v)]:null}).filter(Boolean):[]}
  const ix=P.spar.areas[area]; if(!ix) return [];
  return P.spar.years.map((y,k)=>{const v=ix.map(i=>own(code,i,k)).filter(x=>x!=null);return v.length?[y,mean(v)]:null}).filter(Boolean);
}
async function ready(){
  if(P) return;
  P=await fetch("data/progress.json").then(r=>{if(!r.ok)throw new Error(r.status);return r.json()});
  C={}; Object.entries(P.spar.c).forEach(([k,c])=>C[k]={k,n:c.n,r:c.r,ev:[]});
  D.evals.forEach(e=>{const k=P.iso[e.country]; if(!k) return; (C[k]=C[k]||{k,n:e.country,ev:[]}).ev.push(e)});
  Object.values(C).forEach(c=>{c.ev.sort((a,b)=>a.year-b.year); if(c.ev.length>1){const a=c.ev[0],b=c.ev[c.ev.length-1];
    c.d=Object.keys(P.xwalk).map(id=>{const x=lvl(a,id),y=lvl(b,id);return x&&y?{id,x,y,g:y[0]-x[0]}:null}).filter(Boolean);
    c.a=mean(c.d.map(o=>o.x[0])); c.b=mean(c.d.map(o=>o.y[0])); c.up=c.d.filter(o=>o.g>0).length; c.dn=c.d.filter(o=>o.g<0).length; c.g=c.b-c.a; c.dir=c.g>.05?"u":c.g<-.05?"d":"s"}});
}
const picker=(cur,label)=>{const L=Object.values(C).sort((a,b)=>a.n.localeCompare(b.n)), two=L.filter(c=>c.d), one=L.filter(c=>!c.d&&c.ev.length), no=L.filter(c=>!c.ev.length), o=c=>`<option value="${c.k}" ${c.k===cur?"selected":""}>${esc(c.n)}</option>`;
  return `<div class="pick"><label for="pgc">${label}</label><select id="pgc"><option value="">Choose a country</option><optgroup label="Evaluated twice">${two.map(o).join("")}</optgroup><optgroup label="Evaluated once">${one.map(o).join("")}</optgroup><optgroup label="Own yearly score only">${no.map(o).join("")}</optgroup></select></div>`};
const bindPick=()=>{const s=$("#pgc"); if(s) s.onchange=()=>{location.hash=s.value?`#/progress/${s.value}`:"#/progress"}};

const art=(n,mid)=>(/^(Netherlands|Philippines|Gambia|Bahamas|Maldives|Seychelles|Comoros|Niger$|Congo|Central African Republic|Czechia$|Democratic|Dominican Republic|Republic of|United|Russian|Syrian|Marshall|Solomon|Cook|Lao People)/.test(n)&&!/^(Niger|Czechia)$/.test(n)?(mid?"the ":"The "):"")+esc(n);

/* ---------------- all countries ---------------- */
function world(){
  const T=Object.values(C).filter(c=>c.d), all=T.flatMap(c=>c.d), n=all.length, up=all.filter(o=>o.g>0).length, dn=all.filter(o=>o.g<0).length;
  const gaps=T.map(c=>c.ev[c.ev.length-1].year-c.ev[0].year), first=D.evals.filter(e=>+e.edition<3&&e.year<2020), nFirst=new Set(first.map(e=>e.country)).size;
  const S=[...T].sort((a,b)=>b.g-a.g), nm=c=>esc(c.n.replace("United Republic of Tanzania (Zanzibar)","Zanzibar")), U=T.filter(c=>c.dir==="u").length, W=T.filter(c=>c.dir==="d").length, Z=T.length-U-W;
  view.innerHTML=`<div class="pg">
  <p class="say">${T.length} countries were evaluated twice. Of their ${nf(n)} comparable scores, <span class="u">${pct(up,n)} went up</span> and <span class="d">${pct(dn,n)} went down</span>. The rest stayed the same.</p>
  <p class="sub">On average the two evaluations are ${Math.round(mean(gaps))} years apart, and the average level rose from ${R1(mean(all.map(o=>o.x[0])))} to ${R1(mean(all.map(o=>o.y[0])))} on the scale from 1 to 5.</p>
  ${picker("","Follow one country")}
  <div class="story" id="story"><div class="stage" id="stage" data-s="0"><svg id="tlx" role="img" aria-label="Average JEE level of every evaluated country by year. ${U} of ${T.length} countries evaluated twice rose, ${W} fell. The table below holds the figures."></svg><div class="hintx" id="hx"></div></div>
  <ol>
    <li data-s="0"><b>2016 to 2019: the first round</b><p>${nFirst} countries let an outside team in. Each dot is one evaluation; the higher the dot, the higher the average level.</p></li>
    <li data-s="1"><b>2020 and 2021: silence</b><p>WHO’s library holds no report from the two main pandemic years.</p></li>
    <li data-s="2"><b>2022: a new edition</b><p>WHO renewed the tool: 56 indicators instead of 49. For ${Object.keys(P.xwalk).length} of them the older editions asked about the same thing. Only those are compared here.</p></li>
    <li data-s="3"><b>Since 2022: the second round</b><p>${T.length} countries came back for another look. A line joins their two evaluations.</p></li>
    <li data-s="4"><b>${U} rose, ${W} fell</b><p>The largest climbs: ${S.slice(0,3).map(nm).join(", ").replace(/, ([^,]*)$/," and $1")}. The steepest falls: ${S.slice(-2).map(nm).reverse().join(" and ")}, which mostly had 4s and 5s in 2016.</p><p class="muted">Point at a line or tap it to see which country it is.</p></li>
  </ol></div>
  <details class="more"><summary>All ${T.length} countries in a table</summary><div class="mwrap"><table class="mv"><thead><tr><th>Country</th><th class="c">First</th><th class="c">Second</th><th class="c">Average</th><th class="c">Change</th><th class="c">Up</th><th class="c">Down</th></tr></thead><tbody>${S.map(c=>`<tr><td><a href="#/progress/${c.k}">${esc(c.n)}</a></td><td class="c">${c.ev[0].year}</td><td class="c">${c.ev[c.ev.length-1].year}</td><td class="c">${R1(c.a)} → ${R1(c.b)}</td><td class="c"><span class="chg ${c.dir}">${sg(c.g)}</span></td><td class="c">${c.up}</td><td class="c">${c.dn}</td></tr>`).join("")}</tbody></table></div></details>

  <section><h2>What happened to ${nf(n)} scores</h2><p class="sub">On the left the level in the first evaluation, on the right the level in the second. The higher the band ends, the better.</p>
    <div class="flowx" id="flx"></div>
    <ul class="key3"><li><i style="background:var(--up)"></i>went up</li><li><i style="background:var(--same)"></i>stayed the same</li><li><i style="background:var(--down)"></i>went down</li></ul>
    <p class="readout" id="rd" aria-live="polite"></p></section>

  <section><h2>Which capacities moved</h2><p class="sub">Share of scores that went down or up between the two evaluations, per technical area.</p><div class="bars" id="brs"></div></section>

  <section id="how"><h2>How we measure progress</h2>
    <div class="yard">
      <div><h3>Two JEEs</h3><p>An outside team scores the country together with national experts. That is meant to happen <a href="https://doi.org/10.1186/s12992-021-00720-5">every four to five years</a>; here it took ${Math.round(mean(gaps))} on average. The strongest evidence, but only ${T.length} countries have two.</p><p class="small muted">Shown as coloured dots. ${D.evals.length} reports, ${new Set(D.evals.map(e=>e.country)).size} countries.</p></div>
      <div><h3>SPAR</h3><p>Every country scores itself each year, as the International Health Regulations require. It fills the years between two JEEs.</p><p class="small muted">Shown as a thin line, ${P.spar.years[0]}–${P.spar.years[P.spar.years.length-1]}. The world average has not moved: ${P.spar.world.join(", ")} out of 100.</p></div>
      <div><h3>TrACSS</h3><p>SPAR does not ask about antimicrobial resistance. This yearly survey does, so it takes over for that one area.</p><p class="small muted">Shown as a thin line, ${P.tracss.years[0]}–${P.tracss.years[P.tracss.years.length-1]}. See <a href="../tracss-good-practices/#progress">progress in TrACSS</a>.</p></div>
    </div>
    <h3 style="margin-top:26px">Can you trust a country’s own score?</h3><p class="sub" id="trust"></p>
    <h3>Read with care</h3>
    <ul class="care">
      <li>The levels were reworded between editions. Experts judged that at least 14 indicators became harder in the second edition (<a href="https://doi.org/10.1136/bmjgh-2023-013954">Delphi study, 2024</a>). “The same score” can therefore hide progress, and part of a fall may come from a stricter tool.</li>
      <li>Indicators are paired on content, with the help of WHO’s own list of changes (Annex 2 of the <a href="https://www.who.int/publications/i/item/9789240051980">third-edition tool</a>). The pairs are our choice; for countries first evaluated with the first edition there are 37, with the second edition 41.</li>
      <li>A score of 1 can only rise and a 5 can only fall. Some movement towards the middle is therefore normal.</li>
      <li>Countries ask for a second JEE themselves. These ${T.length} are not a sample of the world.</li>
      <li>One evaluation is one moment. Look for a pattern across an area or several years, not at a single score.</li>
    </ul>
    <p class="small muted">Sources: WHO JEE reports (each score links to its page on a country’s own page here); SPAR second edition from the <a href="https://www.who.int/data/gho/data/indicators/indicator-details/GHO/-average-of-15-international-health-regulations-core-capacity-scores-spar-version-second-edition">WHO Global Health Observatory</a>, downloaded 23 December 2026; <a href="https://amrcountryprogress.org/resources">TrACSS data exports</a> 2017–2026. All counts and averages are our own.</p>
  </section></div>`;
  bindPick(); story(T); flow(all); bars(T); trust();
}

/* timeline: average level by year, revealed step by step while scrolling */
function story(T){
  const stage=$("#stage"), svg=$("#tlx"), hx=$("#hx");
  const E=[]; Object.values(C).forEach(c=>c.ev.forEach((e,i)=>{const v=comp(e); if(!v.length) return; const last=i===c.ev.length-1&&c.d, isA=i===0&&c.d; E.push({c,e,y:c.d?(i===0?c.a:last?c.b:mean(v)):mean(v),r2:+e.edition===3||e.year>=2022,solo:!c.d,end:last,start:isA})}));
  const by={}; E.sort((a,b)=>a.y-b.y).forEach(o=>(by[o.e.year]=by[o.e.year]||[]).push(o));
  Object.values(by).forEach(l=>l.forEach((o,i)=>o.j=((i*0.618)%1-.5)*.66));             // spread the dots inside their year
  function draw(){
    const w=stage.clientWidth, h=stage.clientHeight-(innerWidth<=860?10:0), L=innerWidth<560?20:118, Rm=innerWidth<560?8:92, Tm=34, B=30, X=y=>L+(y-2015.5)/(2026-2015.5)*(w-L-Rm), Y=v=>Tm+(5-v)/4*(h-Tm-B);
    const lab=["","No capacity","Limited","Developed","Demonstrated","Sustainable"], small=innerWidth<560;
    let s=`<g>`+[1,2,3,4,5].map(v=>`<line x1="${L}" x2="${w-Rm}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--grid)"/><text x="${L-9}" y="${Y(v)+4.5}" text-anchor="end" style="font-weight:700">${v}</text>${small?"":`<text class="q" x="${L-24}" y="${Y(v)+4.5}" text-anchor="end">${lab[v]}</text>`}`).join("")
      +[2016,2017,2018,2019,2020,2021,2022,2023,2024,2025].map(y=>`<text class="q" x="${X(y)}" y="${h-8}" text-anchor="middle" style="${small?"font-size:11.5px":""}">${small?"’"+String(y).slice(2):y}</text>`).join("")+`</g>`;
    s+=`<g class="gap"><rect x="${X(2019.5)}" y="${Tm-8}" width="${X(2021.5)-X(2019.5)}" height="${h-Tm-B+16}" fill="var(--na)"/><text class="q" x="${X(2020.5)}" y="${Tm+12}" text-anchor="middle">${small?"none":"no reports"}</text></g>`;
    s+=`<g class="v3"><line x1="${X(2021.5)}" x2="${X(2021.5)}" y1="${Tm-14}" y2="${h-B+6}" stroke="var(--ink)" stroke-width="1.5"/><text x="${X(2021.5)+7}" y="${Tm-10}">third edition</text></g>`;
    const px=o=>X(o.e.year+o.j), py=o=>Y(o.y), A={},Z={}; E.forEach(o=>{if(o.start)A[o.c.k]=o;if(o.end)Z[o.c.k]=o});
    s+=`<g>`+T.map(c=>{const a=A[c.k],b=Z[c.k],x1=px(a),y1=py(a),x2=px(b),y2=py(b),mx=(x1+x2)/2;return `<path class="ln" data-k="${c.k}" style="--len:1200;stroke-dasharray:1200" d="M${x1.toFixed(1)} ${y1.toFixed(1)}C${mx.toFixed(1)} ${y1.toFixed(1)} ${mx.toFixed(1)} ${y2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="var(--${c.dir==="u"?"up":c.dir==="d"?"down":"same"})"/>`}).join("")+`</g>`;
    const r=small?3.4:4.6;
    s+=`<g>`+E.map(o=>`<circle class="ev ${o.r2?"r2":"r1"} ${o.solo?"solo":""} ${o.end?"end":""}" data-k="${o.c.k}" cx="${px(o).toFixed(1)}" cy="${py(o).toFixed(1)}" r="${r}" fill="${o.end?`var(--${o.c.dir==="u"?"up":o.c.dir==="d"?"down":"same"})`:o.solo?"var(--bg)":"var(--ink)"}" stroke="${o.solo?"var(--muted)":"var(--bg)"}" stroke-width="${o.solo?1.5:1}"/>`).join("")+`</g>`;
    if(!small){const S=[...T].sort((a,b)=>b.g-a.g), show=[...S.slice(0,3),...S.slice(-3)].map(c=>({c,y:py(Z[c.k]),x:px(Z[c.k])})).sort((a,b)=>a.y-b.y); let ly=-99; show.forEach(o=>{o.ly=Math.max(o.y,ly+17);ly=o.ly});
      s+=`<g class="nm">`+show.map(o=>`<text x="${w-Rm+6}" y="${o.ly+4}" style="font-weight:600;fill:var(--${o.c.dir==="u"?"up":"down"})">${esc(o.c.n.replace("United Republic of Tanzania (Zanzibar)","Zanzibar"))}</text><line x1="${o.x+6}" y1="${o.y}" x2="${w-Rm+2}" y2="${o.ly}" stroke="var(--grid)"/>`).join("")+`</g>`}
    s+=`<g>`+T.map(c=>{const a=A[c.k],b=Z[c.k],x1=px(a),y1=py(a),x2=px(b),y2=py(b),mx=(x1+x2)/2;return `<path class="hit" data-k="${c.k}" d="M${x1} ${y1}C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}"/>`}).join("")+`</g>`;
    svg.setAttribute("width",w); svg.setAttribute("height",h); svg.setAttribute("viewBox",`0 0 ${w} ${h}`); svg.innerHTML=s;
  }
  const mark=k=>{stage.classList.toggle("pickd",!!k); svg.querySelectorAll(".me").forEach(e=>e.classList.remove("me")); hx.classList.toggle("on",!!k);
    if(k){svg.querySelectorAll(`[data-k="${k}"]:not(.hit)`).forEach(e=>e.classList.add("me")); const c=C[k]; hx.innerHTML=`<strong>${esc(c.n)}</strong><br>${R1(c.a)} in ${c.ev[0].year} → ${R1(c.b)} in ${c.ev[c.ev.length-1].year}<br>${c.up} up, ${c.dn} down of ${c.d.length}`}};
  let sel="";
  svg.addEventListener("pointerover",e=>{const k=e.target.dataset.k; if(e.pointerType==="mouse"&&e.target.classList.contains("hit")&&+stage.dataset.s>=3) mark(k)});
  svg.addEventListener("pointerout",e=>{if(e.pointerType==="mouse"&&e.target.classList.contains("hit")) mark("")});
  svg.addEventListener("click",e=>{const t=e.target; if(!t.classList.contains("hit")||+stage.dataset.s<3){sel="";mark("");return} const k=t.dataset.k; if(matchMedia("(hover:hover)").matches||sel===k){location.hash=`#/progress/${k}`;return} sel=k; mark(k); hx.innerHTML+=`<br><em>Tap again to open</em>`});
  draw(); let rt; const ro=new ResizeObserver(()=>{clearTimeout(rt);rt=setTimeout(()=>{if(stage.isConnected)draw();else ro.disconnect()},80)}); ro.observe(stage);
  const li=[...view.querySelectorAll("#story li")], set=()=>{ if(!stage.isConnected){removeEventListener("scroll",set);return}
    const mid=innerWidth<=860?stage.getBoundingClientRect().bottom+innerHeight*.2:innerHeight*.52; let cur=li[0]; li.forEach(x=>{if(x.getBoundingClientRect().top<mid)cur=x}); li.forEach(x=>x.classList.toggle("on",x===cur)); if(stage.dataset.s!==cur.dataset.s){stage.dataset.s=cur.dataset.s;sel="";mark("")}};
  addEventListener("scroll",set,{passive:true}); set();
}

/* bands between first and second level */
function flow(all){
  const el=$("#flx"), rd=$("#rd"), n=all.length, M=[...Array(6)].map(()=>[0,0,0,0,0,0]); all.forEach(o=>M[o.x[0]][o.y[0]]++);
  const a=l=>M[l].reduce((x,y)=>x+y,0), b=l=>M.reduce((x,r)=>x+r[l],0);
  const say=l=>{if(!l){rd.innerHTML=`The lower the start, the larger the chance of a climb: ${[1,2,3,4].map(k=>`${pct(M[k].slice(k+1).reduce((x,y)=>x+y,0),a(k))} from level ${k}`).join(", ")}. From level 4, ${pct(M[4].slice(1,4).reduce((x,y)=>x+y,0),a(4))} slipped back.`;return}
    const u=M[l].slice(l+1).reduce((x,y)=>x+y,0), d=M[l].slice(1,l).reduce((x,y)=>x+y,0); rd.innerHTML=`Of the ${a(l)} scores that started at ${lv(l)}<strong>${LABELS[l].toLowerCase()}</strong>, ${pct(u,a(l))} went up, ${pct(M[l][l],a(l))} stayed and ${pct(d,a(l))} went down.`};
  function draw(){
    const w=el.clientWidth, small=w<560, H=small?430:500, g=10, bw=small?34:44, L=small?6:150, Rr=small?6:150, k=(H-4*g)/n;
    let y=0; const ya={},yb={}; [5,4,3,2,1].forEach(l=>{ya[l]={y,h:a(l)*k,o:0};y+=a(l)*k+g}); y=0; [5,4,3,2,1].forEach(l=>{yb[l]={y,h:b(l)*k,o:0};y+=b(l)*k+g});
    const x1=L+bw, x2=w-Rr-bw, mx=(x1+x2)/2; let p="", nd="";
    [5,4,3,2,1].forEach(s=>[5,4,3,2,1].forEach(t=>{const v=M[s][t]; if(!v) return; const h=v*k, A=ya[s].y+ya[s].o; ya[s].o+=h; M[s]["y"+t]=A; }));
    [5,4,3,2,1].forEach(t=>[5,4,3,2,1].forEach(s=>{const v=M[s][t]; if(!v) return; const h=v*k, A=M[s]["y"+t], Bq=yb[t].y+yb[t].o; yb[t].o+=h; const c=t>s?"up":t<s?"down":"same";
      p+=`<path data-l="${s}" d="M${x1} ${A.toFixed(1)}C${mx} ${A.toFixed(1)} ${mx} ${Bq.toFixed(1)} ${x2} ${Bq.toFixed(1)}V${(Bq+h).toFixed(1)}C${mx} ${(Bq+h).toFixed(1)} ${mx} ${(A+h).toFixed(1)} ${x1} ${(A+h).toFixed(1)}Z" fill="var(--${c})" opacity="${c==="same"?.55:.62}"><title>${v} scores from level ${s} to level ${t}</title></path>`}));
    [5,4,3,2,1].forEach(l=>{[[ya,L,a(l),0],[yb,x2,b(l),1]].forEach(([q,x,v,side])=>{const m=q[l].y+q[l].h/2; nd+=`<g class="${side?"":"node"}" ${side?"":`data-l="${l}" tabindex="0" role="button" aria-label="Show what happened to scores that started at level ${l}"`}><rect x="${x}" y="${q[l].y}" width="${bw}" height="${q[l].h}" fill="var(--l${l})"/><text x="${x+bw/2}" y="${m+5}" text-anchor="middle" style="font-weight:700;font-size:15px;fill:var(--t${l})">${l}</text>${small?"":`<text x="${side?x+bw+10:x-10}" y="${m-2}" text-anchor="${side?"start":"end"}" style="font-weight:600">${l===1?LABELS[1]:LABELS[l].replace(" capacity","")}</text><text class="q" x="${side?x+bw+10:x-10}" y="${m+15}" text-anchor="${side?"start":"end"}">${v} scores</text>`}</g>`})});
    el.innerHTML=`<svg width="${w}" height="${H+26}" viewBox="0 -24 ${w} ${H+26}" role="img" aria-label="Flow of ${n} scores from the first to the second evaluation"><text class="q" x="${L}" y="-9">First evaluation</text><text class="q" x="${w-Rr}" y="-9" text-anchor="end">Second evaluation</text><g id="flg">${p}</g>${nd}</svg>`;
    const G=el.querySelector("#flg"), on=l=>{G.classList.toggle("dim",!!l); G.querySelectorAll("path").forEach(q=>q.classList.toggle("me",q.dataset.l===String(l))); say(l)};
    el.querySelectorAll(".node").forEach(q=>{const l=+q.dataset.l; q.onpointerenter=()=>on(l); q.onpointerleave=()=>on(0); q.onfocus=()=>on(l); q.onblur=()=>on(0); q.onclick=()=>on(l)}); say(0);
  }
  draw(); let w0=el.clientWidth; new ResizeObserver(()=>{if(el.isConnected&&Math.abs(el.clientWidth-w0)>4){w0=el.clientWidth;draw()}}).observe(el);
}
function bars(T){
  const A={}; T.forEach(c=>c.d.forEach(o=>{const a=D.ind[o.id].areaId; A[a]=A[a]||{u:0,d:0,n:0}; A[a].n++; if(o.g>0)A[a].u++; if(o.g<0)A[a].d++}));
  const L=Object.entries(A).map(([a,v])=>({a,...v,u:v.u/v.n,d:v.d/v.n})).sort((x,y)=>(y.u-y.d)-(x.u-x.d)), mxu=Math.max(...L.map(x=>x.u)), mxd=Math.max(...L.map(x=>x.d)), k=80/(mxu+mxd), z=10+mxd*k;
  $("#brs").innerHTML=`<span></span><div class="bx hd"><span style="right:${100-z}%;top:0;white-space:nowrap">went down</span><span style="left:calc(${z}% + 6px);top:0;white-space:nowrap">went up</span></div>`+L.map(x=>`<a class="nmx" href="#/areas/${x.a}">${esc(SHORT[x.a])}${x.n<20?` <span class="muted small" style="font-weight:400">(${x.n} scores)</span>`:""}</a><div class="bx" title="${x.n} scores"><i style="right:${100-z}%;width:${x.d*k}%;background:var(--down)"></i><i style="left:${z}%;width:${x.u*k}%;background:var(--up)"></i><span style="right:calc(${100-z+x.d*k}% + 6px)">${Math.round(x.d*100)}%</span><span style="left:calc(${z+x.u*k}% + 6px)">${Math.round(x.u*100)}%</span></div>`).join("");
}
function trust(){                                       // own score against the outside team, same country, same year, same question
  let n=0,eq=0,near=0,sum=0; const ev=new Set();
  D.evals.filter(e=>+e.edition===3).forEach(e=>{const k=P.iso[e.country], y=P.spar.years.indexOf(e.year); if(y<0) return; Object.entries(P.spar.match).forEach(([id,i])=>{const s=own(k,i,y), j=e.scores[id]; if(s==null||!j) return; const d=s-j[0]; n++; sum+=d; if(!d)eq++; if(Math.abs(d)<=1)near++; ev.add(e.id)})});
  $("#trust").innerHTML=`Since 2022, mostly yes. In ${ev.size} evaluations we can put the country’s own level next to the outside team’s, for the same question in the same year. They are identical in <strong>${pct(eq,n)}</strong> of ${nf(n)} cases and within one level in ${pct(near,n)}. On average countries score themselves ${R1(20*sum/n)} points out of 100 higher. WHO researchers found the same for 2022–2023: a gap of 6 points, down from 20 in the first editions (<a href="https://doi.org/10.1016/j.dialog.2026.100282">Bishowkarma and colleagues, 2026</a>).`;
}

/* ---------------- one country ---------------- */
function country(k){
  const c=C[k]; if(!c){location.hash="#/progress";return}
  const a=c.ev[0], b=c.ev[c.ev.length-1], two=!!c.d, sp=P.spar.c[k], tt=sp?sp.t.map((v,i)=>v==null?null:[P.spar.years[i],v]).filter(Boolean):[];
  const areas=D.fw.technicalAreas.map(t=>{
    const ids=t.indicators, pair=two?c.d.filter(o=>ids.includes(o.id)):[]; let j=[], g=null, note="";
    if(pair.length){const x=mean(pair.map(o=>o.x[0])), y=mean(pair.map(o=>o.y[0])); g=y-x; j=[[a.year,x],[b.year,y]]; if(pair.length<ids.length) note=`${pair.length} of ${ids.length} indicators can be compared`}
    else if(c.ev.length){const e=b, v=+e.edition===3?ids.map(i=>e.scores[i]).filter(Boolean).map(s=>s[0]):ids.map(i=>lvl(e,i)).filter(Boolean).map(s=>s[0]); if(v.length) j=[[e.year,mean(v)]]; if(two) note="new in the third edition"}
    return {t,j,g,note,o:ownArea(k,t.id),pair}});
  const who=t=>t.id==="P4"?"TrACSS":"SPAR", upA=areas.filter(x=>x.g>.05).length, dnA=areas.filter(x=>x.g<-.05).length;
  const head=two?`${art(c.n)} went from ${R1(c.a)} to ${R1(c.b)} between ${a.year} and ${b.year}: <span class="u">${c.up} scores up</span>, ${c.d.length-c.up-c.dn} the same, <span class="d">${c.dn} down</span>.`
    :c.ev.length?`${art(c.n)} was evaluated once, in ${a.year}. Its own yearly score fills in the years around it.`:`We found no published JEE of ${art(c.n,1)}. Its own yearly score is the only yardstick.`;
  view.innerHTML=`<div class="pg"><p class="crumb"><a href="#/progress">Progress</a> / ${esc(c.n)}</p>${picker(k,"Country")}
  <p class="say">${head}</p>
  <p class="sub">${tt.length>1?`Its own overall score (SPAR) was ${tt[0][1]} out of 100 in ${tt[0][0]} and ${tt[tt.length-1][1]} in ${tt[tt.length-1][0]}. `:""}${two?`${upA} technical areas rose, ${dnA} fell. `:""}${c.ev.map(e=>`<a href="${esc(e.pdfUrl||e.libraryUrl)}" rel="noopener">JEE report ${e.year}</a>`).join(" · ")}</p>
  <div class="legend3">${c.ev.length?`<span><svg width="54" height="22" aria-hidden="true"><line x1="11" y1="11" x2="43" y2="11" stroke="var(--same)" stroke-width="4"/><circle cx="11" cy="11" r="10" fill="var(--l2)"/><circle cx="43" cy="11" r="10" fill="var(--l3)"/></svg>outside team (JEE)</span>`:""}<span><svg width="46" height="14" aria-hidden="true"><polyline points="2,10 16,7 30,8 44,3" fill="none" stroke="var(--own)" stroke-width="1.8"/></svg>own yearly score (SPAR; TrACSS for AMR)</span></div>
  ${FUNCS.map(f=>`<div class="fgroup"><span class="fn">${f}</span></div><div class="cards">${areas.filter(x=>x.t.function===f).map(x=>card(x)).join("")}</div>`).join("")}
  <section id="mvs"></section><section id="nxs"></section>
  <p class="small muted">How this is measured, and what to be careful about: <a href="#/progress" id="tohow">see the explanation</a>.</p></div>`;
  function card(x){
    const sm=innerWidth<560,W=sm?168:262,H=sm?100:112,L=16,Rr=16,T=16,B=20,X=y=>L+(y-2016)/(2026-2016)*(W-L-Rr),Y=v=>T+(5-v)/4*(H-T-B), col=v=>Math.max(1,Math.min(5,Math.round(v)));
    const gl=[1,2,3,4,5].map(v=>`<line x1="${L}" x2="${W-Rr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--grid)"/>`).join("")+`<text class="q" x="0" y="${Y(5)+4}" style="font-size:11.5px">5</text><text class="q" x="0" y="${Y(1)+4}" style="font-size:11.5px">1</text>`, o=x.o.map(p=>`${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(" ");
    const J=x.j.length>1?`<line x1="${X(x.j[0][0])}" y1="${Y(x.j[0][1])}" x2="${X(x.j[1][0])}" y2="${Y(x.j[1][1])}" stroke="var(--same)" stroke-width="5" stroke-linecap="round"/>`:"";
    const D2=x.j.map(p=>`<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="12.5" fill="var(--l${col(p[1])})" stroke="var(--bg)" stroke-width="2"/><text x="${X(p[0])}" y="${Y(p[1])+4}" text-anchor="middle" style="font-weight:700;font-size:11.5px;fill:var(--t${col(p[1])})">${Number.isInteger(+R1(p[1]))?Math.round(p[1]):R1(p[1])}</text>`).join("");
    const yrs=(sm?[2016,2026]:[2016,2021,2026]).map(y=>`<text class="q" x="${X(y)}" y="${H-3}" text-anchor="${y===2016?"start":y===2026?"end":"middle"}" style="font-size:11.5px">${y}</text>`).join("");
    const chg=x.g==null?"":`<span class="chg ${x.g>.05?"u":x.g<-.05?"d":"s"}">${Math.abs(x.g)<=.05?"same":sg(x.g)}</span>`, ow=x.o.length?`own score ${R1(x.o[0][1])} (${x.o[0][0]}) → ${R1(x.o[x.o.length-1][1])} (${x.o[x.o.length-1][0]}), ${who(x.t)}`:"no yearly score exists for this area";
    return `<button type="button" class="pc" data-a="${x.t.id}" aria-pressed="false"><span class="row"><span class="ttl">${esc(SHORT[x.t.id])}</span>${chg}</span><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(SHORT[x.t.id])}: ${x.j.map(p=>`JEE ${p[0]} level ${R1(p[1])}`).join(", ")||"no JEE"}; ${ow}">${gl}${yrs}${J}${x.o.length?`<polyline points="${o}" fill="none" stroke="var(--own)" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(x.o[x.o.length-1][0])}" cy="${Y(x.o[x.o.length-1][1])}" r="3" fill="var(--own)"/>`:""}${D2}</svg><span class="lbl">${sm?(x.o.length?`Own ${R1(x.o[0][1])} → ${R1(x.o[x.o.length-1][1])}`:"No own score"):ow[0].toUpperCase()+ow.slice(1)}${x.note&&!sm?`. ${x.note[0].toUpperCase()+x.note.slice(1)}`:""}</span></button>`;
  }
  /* list of single indicators */
  let f="m", ar=""; const last=P.spar.years.length-1, title=id=>D.ind[id]?D.ind[id].title:id;
  function moves(){
    const el=$("#mvs"); if(!two){el.innerHTML="";return}
    const L=c.d.filter(o=>(!ar||D.ind[o.id].areaId===ar)&&(f==="u"?o.g>0:f==="d"?o.g<0:f==="s"?o.g===0:f==="m"?o.g!==0:true)).sort((x,y)=>ar?0:Math.abs(y.g)-Math.abs(x.g)||y.g-x.g), n=q=>c.d.filter(o=>(!ar||D.ind[o.id].areaId===ar)&&q(o.g)).length;
    el.innerHTML=`<h2>${ar?esc(SHORT[ar])+", indicator by indicator":"What moved, indicator by indicator"}</h2><div class="fl">${[["m","Moved",g=>g!==0],["u","Up",g=>g>0],["d","Down",g=>g<0],["s","The same",g=>g===0],["","All",()=>true]].map(([v,t,q])=>`<button type="button" data-f="${v}" aria-pressed="${f===v}">${t} ${n(q)}</button>`).join("")}${ar?`<button type="button" data-x="1">Show all areas</button>`:""}</div>
    <table class="mv"><thead><tr><th>Indicator</th><th class="c">JEE ${a.year}</th><th class="c">JEE ${b.year}</th><th class="c">Own score ${P.spar.years[last]}</th></tr></thead><tbody>${L.map(o=>{const i=P.spar.match[o.id], s=i==null?null:own(k,i,last); return `<tr><td><a href="#/indicator/${o.id}">${esc(title(o.id))}</a> <span class="muted small idx">${o.id}</span></td><td class="c"><a class="pgx" href="${pageUrl(a,o.x)}" rel="noopener" title="Open the ${a.year} report at this score">${lv(o.x[0])}</a></td><td class="c"><a class="pgx" href="${pageUrl(b,o.y)}" rel="noopener" title="Open the ${b.year} report at this score">${lv(o.y[0])}</a> <span class="chg ${o.g>0?"u":o.g<0?"d":"s"}">${o.g>0?"▲":o.g<0?"▼":""}</span></td><td class="c">${s?lv(s):`<span class="muted small">–</span>`}</td></tr>`}).join("")||`<tr><td colspan="4" class="muted">None.</td></tr>`}</tbody></table>
    <p class="small muted">Each level opens the report at the page of that score. A dash means SPAR has no question with the same content.</p>`;
    el.querySelectorAll("[data-f]").forEach(q=>q.onclick=()=>{f=q.dataset.f;moves()}); const x=el.querySelector("[data-x]"); if(x) x.onclick=()=>{ar="";f="m";press();moves()};
  }
  const press=()=>view.querySelectorAll(".pc").forEach(q=>q.setAttribute("aria-pressed",q.dataset.a===ar));
  view.querySelectorAll(".pc").forEach(q=>q.onclick=()=>{ if(!two){location.hash=`#/areas/${q.dataset.a}`;return} ar=ar===q.dataset.a?"":q.dataset.a; f=ar?"":"m"; press(); moves(); if(ar) $("#mvs").scrollIntoView({behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth"})});
  moves();
  /* next step: lowest levels now, and what the tool asks for one level more */
  const now=D.fw.indicators.map(i=>{const m=P.spar.match[i.id], s=m==null?null:own(k,m,last), e=+(b||{}).edition===3?b.scores[i.id]:null; return e?{i,l:e[0],w:`JEE ${b.year}`,u:pageUrl(b,e),s}:s?{i,l:s,w:`own score ${P.spar.years[last]}`,s}:null}).filter(Boolean).filter(x=>x.l<5&&x.i.scoreAttributes&&x.i.scoreAttributes[x.l+1]).sort((x,y)=>x.l-y.l||(x.s||9)-(y.s||9)||(D.solByInd[y.i.id]||[]).length-(D.solByInd[x.i.id]||[]).length).slice(0,5);
  $("#nxs").innerHTML=now.length?`<h2>The next step on the lowest scores</h2><p class="sub">What the third-edition tool asks for one level more, with good practices from this site.</p><ol class="nxt">${now.map(x=>`<li><div><b>${esc(x.i.title)}</b><span class="muted small">${lv(x.l)} ${x.u?`<a href="${x.u}" rel="noopener">${x.w}</a>`:x.w}</span></div><div>To reach ${lv(x.l+1)}: ${esc(x.i.scoreAttributes[x.l+1])}. <a href="#/indicator/${x.i.id}">${(D.solByInd[x.i.id]||[]).length?`${(D.solByInd[x.i.id]||[]).length} good practices`:"See the indicator"}</a></div></li>`).join("")}</ol>`:"";
  bindPick(); $("#tohow").onclick=()=>{setTimeout(()=>{const h=$("#how");if(h)h.scrollIntoView()},350)};
}
window.vProgress=async function(code){
  view.innerHTML=`<p class="muted">Loading progress…</p>`;
  try{await ready()}catch(e){view.innerHTML=`<p>The progress data could not be loaded. Reload the page to try again.</p>`;return}
  if(!/^#\/?progress/.test(location.hash)) return;
  code?country(code.toUpperCase()):world(); document.title=code&&C[code.toUpperCase()]?`${C[code.toUpperCase()].n}: progress · JEE Good Practices`:"JEE Good Practices"; scrollTo(0,0);
};
})();
