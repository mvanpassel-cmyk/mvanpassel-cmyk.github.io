"""Renders share.png (1200x630, the preview shown when the link is shared) from data.json,
so the counts always match the page. Start a web server in the repo root first:
  python3 -m http.server 8124 --bind 127.0.0.1 &   then   python3 promises-kept/make-share.py
Needs playwright and Google Chrome."""
import asyncio, json, os
from playwright.async_api import async_playwright
ROOT=os.path.dirname(os.path.abspath(__file__))+"/"
D=json.load(open(ROOT+"data.json"))
L={g["id"]:g["short"] for g in D["groups"]}
n={g["id"]:sum(t["group"]==g["id"] for t in D["trails"]) for g in D["groups"]}
HTML="""<!doctype html><meta charset=utf-8><style>
@font-face{font-family:A;src:url(http://127.0.0.1:8124/promises-kept/fonts/archivo.woff2);font-weight:100 900;font-stretch:62% 125%}
*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;background:#fff;font-family:A;color:#16224d;padding:62px 70px;position:relative;overflow:hidden}
h1{font-size:112px;line-height:.99;letter-spacing:-.02em}h1 span{display:block;white-space:nowrap}h1 i{font-style:normal}
.r{position:absolute;left:0;right:0;top:318px}
.c{position:absolute;left:70px;right:70px;bottom:52px;display:flex;gap:46px;font-size:31px;font-weight:720}
.c span{display:flex;align-items:center;gap:14px}.c b{width:44px;height:15px;border-radius:2px}
.s{position:absolute;left:70px;bottom:112px;font-size:27px;font-weight:430;color:#262d42}
</style><h1 id=t></h1><svg class=r width=1200 height=150 viewBox="0 0 1200 150"></svg>
<p class=s>12 years of summits on antimicrobial resistance, checked</p>
<div class=c><span><b style="background:#1f4fd8"></b>@KEPT@ @KEPTT@</span><span><b style="background:#c78500"></b>@MOVING@ @MOVINGT@</span><span><b style="background:#cf2e3c"></b>@OFF@ @OFFT@</span></div>
<script>
const L=["Promises Made,","Promises Kept"],n=L.join("").length;let k=0;
t.innerHTML=L.map(l=>"<span>"+[...l].map(c=>{const q=k++/(n-1);return c==" "?" ":`<i style="font-weight:${Math.round(900-760*Math.pow(q,.92))};font-stretch:${(112-36*q).toFixed(1)}%">${c}</i>`}).join("")+"</span>").join("");
const D=@DATA@,H=[0,2.2,6,12,20.5];
function rib(lv,y,col){const p=40,w=(1060-2*p)/6,c=lv.map((_,i)=>70+p+w*i),h=lv.map(l=>H[l]),I=lv.map((l,i)=>i).filter(i=>lv[i]);const f=I[0],z=I[I.length-1],a=[];for(let i=f;i<=z;i++)a.push(i);
 const s=(g,x)=>x.map((i,m)=>{const d=g<0?1:-1,x0=c[i]-p*d,x1=c[i]+p*d,v=y+g*h[i];let o="";if(m){const j=x[m-1],mx=(c[j]+p*d+x0)/2;o=`C${mx} ${y+g*h[j]} ${mx} ${v} ${x0} ${v}`}else o=(g<0?"M":"L")+x0+" "+v;return o+`L${x1} ${v}`}).join("");
 return `<line x1=${c[0]-p} x2=${c[6]+p} y1=${y} y2=${y} stroke="#5a6379" stroke-width=3 stroke-dasharray=".1 10" stroke-linecap=round /><path fill="${col}" d="${s(-1,a)}${s(1,a.slice().reverse())}Z"/>`}
document.querySelector("svg").innerHTML=rib(D[0],26,"#1f4fd8")+rib(D[1],75,"#c78500")+rib(D[2],124,"#cf2e3c");
</script>"""
ids=[m["id"] for m in D["meetings"]]
lv=lambda t:[next((s["lv"] for s in [x for x in D["trails"] if x["id"]==t][0]["steps"] if s["m"]==m),0) for m in ids]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox"])
        pg=await b.new_page(viewport={"width":1200,"height":630})
        await pg.goto("http://127.0.0.1:8124/promises-kept/data.json")
        await pg.set_content(HTML.replace("@KEPT@",str(n["kept"])).replace("@MOVING@",str(n["moving"])).replace("@OFF@",str(n["off"])).replace("@KEPTT@",L["kept"]).replace("@MOVINGT@",L["moving"]).replace("@OFFT@",L["off"]).replace("@DATA@",json.dumps([lv("global-plan"),lv("first-choice-antibiotics"),lv("farms")])))
        await pg.evaluate("document.fonts.load('900 40px A').then(()=>document.fonts.ready)"); await pg.wait_for_timeout(500)
        await pg.screenshot(path=ROOT+"share.png"); await b.close()
asyncio.run(main())
