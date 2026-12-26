# Three Wise Men Tracker

<!DOCTYPE html>

<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Three Wise Men Tracker</title><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">

<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css"><script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>

<style>

*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;color:#ffffff}

.hud-cards-container{

pointer-events:none;

width:100%;

max-width:773px;

margin:calc(14px + 1.6vh) auto 0;

padding:0 12.25px;

display:grid;

grid-template-columns:0.88fr 1.42fr 0.88fr;

gap:8.2px;

align-items:stretch;

position:relative;

z-index:1105;

}

.hud-card{

pointer-events:auto;

background:#16352d;

border:1px solid #2a4a40;

border-radius:5px;

padding:5.2px 8.2px 7.2px;

box-shadow:none;

display:flex;

flex-direction:column;

justify-content:center;

text-align:center;

min-width:0;

}

.hud-card-title{

font-size:12.24px;

font-weight:700;

color:#ffffff;

margin-bottom:2.1px;

letter-spacing:-0.01em;

}

.hud-lines{

display:flex;

flex-direction:column;

gap:2.1px;

}

.hud-line{

font-size:9.28px;

line-height:1.25;

color:#ffffff;

display:flex;

align-items:center;

justify-content:center;

flex-wrap:wrap;

gap:3.1px;

}

.hud-line-val{

font-size:10.3px;

font-weight:700;

color:#ffffff;

font-variant-numeric:tabular-nums;

}

.time-changer-btn{

background:#174a3c!important;

border:1px solid #d9b25c!important;

border-radius:7px;

padding:7px 9px;

font-size:11.5px;

font-weight:600;

color:#ffffff!important;

cursor:pointer;

text-align:center;

}

:root{--pine:#0c2b24;--pine-2:#174a3c;--berry:#a8223a;--gold:#e3bf6a;--paper:#faf6ea}

.hud-card-title,#infoCardTitle,.prep-label-small,.stop-card-stat-label,.stop-card-section-badge{color:var(--gold)!important;font-weight:700;letter-spacing:.02em}

html,body{height:100%;margin:0;overflow:hidden;background:#04140d;color:#fff;font-family:'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}

#map{position:fixed;inset:0}

#cards{position:fixed;left:0;right:0;top:env(safe-area-inset-top,0px);z-index:1000}

#gear{position:fixed;right:8px;bottom:24px;z-index:1001}

select{max-width:200px}label{display:block;margin:4px 0;font-size:12px}

#panel{max-height:55vh;overflow:auto;position:fixed;left:8px;bottom:24px;z-index:1000;width:min(300px,calc(100% - 16px));box-sizing:border-box}

#list{max-height:30vh;overflow:auto;text-align:left;font-size:12px}

input{width:100%;box-sizing:border-box}

[hidden]{display:none!important}

.wm{background:none;border:0}

@media(max-width:860px){#cards{grid-template-columns:1fr}body:not(.admin) #coords,body:not(.admin) #metrics{display:none}}

html.ios #coords,html.ios #metrics{display:none}

</style></head><body>

<div id="map"></div>

<div class="hud-cards-container" id="cards">

<div class="hud-card" id="coords"><div class="hud-card-title">Coordinates</div><div class="hud-lines"><div class="hud-line"><span>Latitude:</span><span class="hud-line-val" id="lat">-</span></div><div class="hud-line"><span>Longitude:</span><span class="hud-line-val" id="lon">-</span></div></div></div>

<div class="hud-card"><div class="hud-card-title">👑 Three Wise Men Tracker</div><div class="hud-lines"><div class="hud-line hud-line-val" id="status"></div><div class="hud-line"><span>Heading for:</span><span class="hud-line-val" id="next">-</span></div><div class="hud-line"><span>Arriving in:</span><span class="hud-line-val" id="eta">-</span></div><div class="hud-line"><span>Last Seen:</span><span class="hud-line-val" id="last">-</span></div><div class="hud-line"><span>Gifts Delivered:</span><span class="hud-line-val" id="gifts">-</span></div></div></div>

<div class="hud-card" id="metrics"><div class="hud-card-title">Metrics</div><div class="hud-lines"><div class="hud-line"><span>Speed:</span><span class="hud-line-val" id="speed">-</span></div><div class="hud-line"><span>Distance:</span><span class="hud-line-val" id="dist">-</span></div><div class="hud-line"><span>Stops:</span><span class="hud-line-val" id="count">-</span></div></div></div>

</div>

<button type="button" class="time-changer-btn" id="gear">⚙️ Settings</button>

<div class="hud-card" id="panel" hidden><div class="hud-card-title">Settings</div>

<button type="button" class="time-changer-btn" id="early">Show map early</button>

<div id="locked"><input type="password" id="code" placeholder="Admin passcode" aria-label="Admin passcode"><button type="button" class="time-changer-btn" id="unlock">Unlock</button></div>

<div id="admin" hidden><input type="range" id="range" min="0" max="1000" value="0" aria-label="Simulated journey progress"><button type="button" class="time-changer-btn" id="play">Play</button><button type="button" class="time-changer-btn" id="live">Live</button><div class="hud-card-title">Simulation</div>

<label>Full journey in <select id="rate"><option value="60">1 minute</option><option value="120" selected>2 minutes</option><option value="300">5 minutes</option><option value="18000">5 hours (real speed)</option></select></label>

<label>Jump to <select id="jump"></select></label><button type="button" class="time-changer-btn" id="lock">Lock admin</button></div>

<div id="stops"><button type="button" class="time-changer-btn" id="toggle">Route &amp; Stops</button><div id="box" hidden><input id="search" type="search" placeholder="Search city or country" aria-label="Search stops"><div id="list"></div></div></div>

</div>

<script>

"use strict";

const S=[["Babylon, Iraq",32.54,44.42],["Bilbao, Spain",43.26,-2.93],["A Coruña, Spain",43.36,-8.41],["Zaragoza, Spain",41.65,-0.89],["Barcelona, Spain",41.39,2.17],["Ibiza, Spain",38.91,1.43],["Palma, Spain",39.57,2.65],["Valencia, Spain",39.47,-0.38],["Madrid, Spain",40.42,-3.7],["Murcia, Spain",37.99,-1.13],["Málaga, Spain",36.72,-4.42],["Seville, Spain",37.39,-5.98],["Cancún, Mexico",21.16,-86.85],["Tulum, Mexico",20.21,-87.47],["Chetumal, Mexico",18.5,-88.3],["Mérida, Mexico",20.97,-89.62],["Campeche, Mexico",19.83,-90.53],["Ciudad del Carmen, Mexico",18.65,-91.83],["Ciudad De Mexico, Mexico",19.43,-99.13],["Villahermosa, Mexico",17.99,-92.93],["Chilpancingo, Mexico",17.55,-99.5],["Puerto Escondido, Mexico",15.86,-97.07],["Belize City, Belize",17.5,-88.2],["Belmopan, Belize",17.25,-88.77],["Panama City, Panama",8.98,-79.52],["San Andrés, Colombia",12.58,-81.7],["Barranquilla, Colombia",10.96,-74.8],["Medellín, Colombia",6.24,-75.58],["Bogotá, Colombia",4.71,-74.07],["Cali, Colombia",3.45,-76.53],["Caracas, Venezuela",10.48,-66.9],["Maracaibo, Venezuela",10.65,-71.65],["São Filipe, Cabo Verde",14.9,-24.5],["Dakar, Senegal",14.69,-17.45],["Saint-Louis, Senegal",16.03,-16.49],["Banjul, The Gambia",13.45,-16.58],["Serekunda, The Gambia",13.44,-16.68],["Ziguinchor, Senegal",12.57,-16.27],["Bissau, Guinea-Bissau",11.86,-15.6],["Conakry, Guinea",9.64,-13.58],["Kankan, Guinea",10.39,-9.31],["Freetown, Sierra Leone",8.48,-13.23],["Bo, Sierra Leone",7.96,-11.74],["Monrovia, Liberia",6.3,-10.8],["Abidjan, Côte d’Ivoire",5.36,-4.01],["Yamoussoukro, Côte d’Ivoire",6.83,-5.29],["Kumasi, Ghana",6.69,-1.62],["Accra, Ghana",5.6,-0.19],["Lomé, Togo",6.13,1.22],["Porto-Novo, Benin",6.5,2.6],["Parakou, Benin",9.34,2.63],["Bamako, Mali",12.64,-8.0],["Timbuktu, Mali",16.77,-3.01],["Kiffa, Mauritania",16.62,-11.4],["Nouakchott, Mauritania",18.08,-15.98],["Atar, Mauritania",20.52,-13.05],["Taoudenni, Mali",22.68,-3.98],["In Salah, Algeria",27.19,2.48],["Tamanrasset, Algeria",22.79,5.52],["Djanet, Algeria",24.55,9.48],["Tripoli, Libya",32.89,13.19],["Sabhā, Libya",27.04,14.43],["Al-Jawf, Libya",24.2,23.29],["Benghazi, Libya",32.12,20.09],["Alexandria, Egypt",31.2,29.92],["Cairo, Egypt",30.04,31.24],["Luxor, Egypt",25.69,32.64],["Jerusalem",31.78,35.22],["Amman, Jordan",31.95,35.93],["Damascus, Syria",33.51,36.29],["Beirut, Lebanon",33.89,35.5],["Aleppo, Syria",36.2,37.13],["Erbil, Iraq",36.19,44.01],["Baghdad, Iraq",33.31,44.37],["Basrah, Iraq",30.51,47.78],["Kuwait City, Kuwait",29.38,47.99],["Riyadh, Saudi Arabia",24.71,46.68],["Babylon, Iraq",32.54,44.42]];

const SVG='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 78" role="img" aria-label="The Three Wise Men on camels"><g transform="translate(0,0)"><path d="M14 52v22M22 52v22M46 52v22M54 52v22" stroke="#a8804f" stroke-width="4"/><ellipse cx="33" cy="48" rx="25" ry="12" fill="#c19a6b"/><circle cx="28" cy="39" r="9" fill="#c19a6b"/><path d="M52 46L64 26" stroke="#c19a6b" stroke-width="8"/><ellipse cx="68" cy="25" rx="9" ry="6" fill="#c19a6b"/><circle cx="70" cy="23" r="1.5"/><path d="M22 42L30 20H40L46 42Z" fill="#8e1b1b"/><circle cx="35" cy="16" r="7" fill="#f1c9a5"/><path d="M30 18q5 12 11 0z" fill="#eee"/><path d="M28 11V1l4 5 3-6 3 6 4-5v10z" fill="#ffd700"/><rect x="42" y="30" width="9" height="9" fill="#ffd700" stroke="#fff"/></g><g transform="translate(80,0)"><path d="M14 52v22M22 52v22M46 52v22M54 52v22" stroke="#a8804f" stroke-width="4"/><ellipse cx="33" cy="48" rx="25" ry="12" fill="#c19a6b"/><circle cx="28" cy="39" r="9" fill="#c19a6b"/><path d="M52 46L64 26" stroke="#c19a6b" stroke-width="8"/><ellipse cx="68" cy="25" rx="9" ry="6" fill="#c19a6b"/><circle cx="70" cy="23" r="1.5"/><path d="M22 42L30 20H40L46 42Z" fill="#1f4e9c"/><circle cx="35" cy="16" r="7" fill="#d9a066"/><path d="M30 18q5 12 11 0z" fill="#8a4b22"/><path d="M28 11V1l4 5 3-6 3 6 4-5v10z" fill="#ffd700"/><rect x="42" y="30" width="9" height="9" fill="#b5651d" stroke="#fff"/></g><g transform="translate(160,0)"><path d="M14 52v22M22 52v22M46 52v22M54 52v22" stroke="#a8804f" stroke-width="4"/><ellipse cx="33" cy="48" rx="25" ry="12" fill="#c19a6b"/><circle cx="28" cy="39" r="9" fill="#c19a6b"/><path d="M52 46L64 26" stroke="#c19a6b" stroke-width="8"/><ellipse cx="68" cy="25" rx="9" ry="6" fill="#c19a6b"/><circle cx="70" cy="23" r="1.5"/><path d="M22 42L30 20H40L46 42Z" fill="#1e7a46"/><circle cx="35" cy="16" r="7" fill="#6b4226"/><path d="M30 18q5 12 11 0z" fill="#1a1a1a"/><path d="M28 11V1l4 5 3-6 3 6 4-5v10z" fill="#ffd700"/><rect x="42" y="30" width="9" height="9" fill="#59b7d6" stroke="#fff"/></g></svg>';

// Journey: starts when the cabalgata ends (5 January, 21:00 Spain time = 20:00 UTC) and lasts HOURS.

const HOURS=5,H=3600000;

const $=id=>document.getElementById(id);

if(/iPhone|iPod/.test(navigator.userAgent))document.documentElement.classList.add("ios");

function hash(t){let x=5381;for(let i=0;i<t.length;i++)x=(Math.imul(x,33)+t.charCodeAt(i))>>>0;return x}

const HASH=2555774058;

let admin=false,sim=null,playing=false,follow=true;

try{admin=localStorage.getItem("wmAdmin")===String(HASH)}catch(e){}

const map=L.map("map",{zoomControl:false,worldCopyJump:true}).setView([32.54,44.42],4);

L.tileLayer("https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}",{subdomains:"0123",maxZoom:18,keepBuffer:4,updateWhenIdle:false,attribution:"© Google"}).addTo(map);

L.polyline(S.map(s=>[s[1],s[2]]),{color:"#f5d76e",weight:2,dashArray:"6 6"}).addTo(map);

const marker=L.marker([S[0][1],S[0][2]],{icon:L.divIcon({className:"wm",html:SVG,iconSize:[150,49],iconAnchor:[75,45]})}).addTo(map);

map.on("dragstart",()=>follow=false);marker.on("click",()=>follow=true);

const km=(a,b)=>{const R=Math.PI/180,q=Math.sin((b[1]-a[1])*R/2)**2+Math.cos(a[1]*R)*Math.cos(b[1]*R)*Math.sin((b[2]-a[2])*R/2)**2;return 12742*Math.asin(Math.sqrt(q))};

const D=[0];for(let i=1;i<S.length;i++)D[i]=D[i-1]+km(S[i-1],S[i]);

function times(){let y=new Date().getFullYear(),a=Date.UTC(y,0,5,20);if(Date.now()>a+48*H)a=Date.UTC(y+1,0,5,20);return[a,a+HOURS*H]}

const rows=S.map((s,i)=>{const d=document.createElement("div");d.textContent=(i+1)+". "+s[0];d.onclick=()=>{follow=false;map.setView([s[1],s[2]],8)};$("list").appendChild(d);return d});

const norm=t=>t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");

$("search").oninput=e=>{const q=norm(e.target.value);rows.forEach((r,i)=>r.hidden=!norm(S[i][0]).includes(q))};

const clock=ms=>{const s=Math.max(0,ms/1000|0);return(s>=86400?(s/86400|0)+"d ":"")+(s%86400/3600|0)+"h "+(s%3600/60|0)+"m "+s%60+"s"};

let early=false;

try{early=localStorage.getItem("wmEarly")==="1"}catch(e){}

$("early").onclick=()=>{early=!early;try{localStorage.setItem("wmEarly",early?"1":"0")}catch(e){}follow=true;update()};

function update(){

const[a,b]=times();

if(playing){sim=Math.min(b,sim+(b-a)/(+$("rate").value*10));if(sim>=b)playing=false;$("range").value=(sim-a)/(b-a)*1000}

const now=sim===null?Date.now():sim,live=now>=a&&now<b,done=now>=b,leg=(b-a)/(S.length-1);

const p=Math.max(0,Math.min(S.length-1,(now-a)/leg)),i=Math.min(S.length-2,Math.floor(p)),f=p-i,u=S[i],v=S[i+1];

const pos=[u[1]+(v[1]-u[1])*f,u[2]+(v[2]-u[2])*f],show=admin||early||live||done;

$("early").hidden=admin||live||done;$("early").textContent=early?"Hide map":"Show map early";

document.body.classList.toggle("admin",admin);

$("map").style.visibility=show?"visible":"hidden";$("stops").hidden=!(admin||live);$("locked").hidden=admin;$("admin").hidden=!admin;$("play").textContent=playing?"Pause":"Play";

marker.setLatLng(pos);if(follow&&show)map.setView(pos,map.getZoom(),{animate:false});

$("status").textContent=(sim===null?"":"Simulation: ")+(live?"On their way":done?"Back in Babylon":"They set off in "+clock(a-now));

$("next").textContent=done?"-":live?v[0]:S[1][0];$("eta").textContent=live?clock(a+(i+1)*leg-now):"-";$("last").textContent=live?u[0]:done?S[S.length-1][0]:"-";

$("gifts").textContent=Math.floor(p/(S.length-1)*8e7).toLocaleString();

$("lat").textContent=Math.abs(pos[0]).toFixed(4)+"° "+(pos[0]<0?"S":"N");$("lon").textContent=Math.abs(pos[1]).toFixed(4)+"° "+(pos[1]<0?"W":"E");

$("speed").textContent=(live?Math.round((D[i+1]-D[i])/(leg/H)):0).toLocaleString()+" km/h";

$("dist").textContent=Math.round(D[i]+(D[i+1]-D[i])*f).toLocaleString()+" km";$("count").textContent=(done?S.length-1:Math.floor(p))+" / "+(S.length-1);

}

$("unlock").onclick=()=>{if(hash($("code").value)!==HASH){$("code").value="";$("code").placeholder="Wrong passcode";return}admin=true;$("code").value="";try{localStorage.setItem("wmAdmin",String(HASH))}catch(e){}update()};

$("lock").onclick=()=>{admin=false;sim=null;playing=false;try{localStorage.removeItem("wmAdmin")}catch(e){}update()};

$("range").oninput=e=>{const[a,b]=times();playing=false;sim=a+(b-a)*e.target.value/1000;follow=true;update()};

$("play").onclick=()=>{const[a,b]=times();if(sim===null||sim>=b)sim=a;playing=!playing;follow=true;update()};

$("live").onclick=()=>{sim=null;playing=false;follow=true;update()};

$("gear").onclick=()=>$("panel").hidden=!$("panel").hidden;

S.forEach((s,i)=>$("jump").add(new Option((i+1)+". "+s[0],i)));

$("jump").onchange=e=>{const[a,b]=times();playing=false;sim=a+(b-a)*e.target.value/(S.length-1);$("range").value=e.target.value/(S.length-1)*1000;follow=true;update()};

$("toggle").onclick=()=>$("box").hidden=!$("box").hidden;

update();setInterval(update,100);

</script></body></html>

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://three-wise-men-tracker.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/4bace55a-888b-4fbf-8acf-beaf0813ebab).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
