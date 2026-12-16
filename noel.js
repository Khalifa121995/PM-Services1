/* PM Services – animations de Noël.
   Actif du 1er décembre au 6 janvier. Forcer : ?noel=1  |  Désactiver : ?noel=0 */
(function(){
"use strict";
var d=new Date(),mo=d.getMonth(),dy=d.getDate(),qs=location.search;
if(/[?&]noel=0\b/.test(qs))return;
if(!((mo===11)||(mo===0&&dy<=6))&&!/[?&]noel=1\b/.test(qs))return;

var root=document.documentElement,
    reduce=matchMedia("(prefers-reduced-motion:reduce)").matches,
    off=false;
try{off=localStorage.getItem("pm_noel")==="off"}catch(e){}
root.classList.add("nl-on");
if(off)root.classList.add("nl-off");

function ready(f){document.readyState==="loading"?document.addEventListener("DOMContentLoaded",f):f()}

ready(function(){
var body=document.body;

/* ---------- 1. guirlande lumineuse sous l'en-tête ---------- */
var hd=document.querySelector("header");
if(hd){var g=document.createElement("div");g.className="nl-lights";g.setAttribute("aria-hidden","true");hd.insertBefore(g,hd.firstChild)}

/* ---------- 2. message de fêtes sur l'accueil + pied de page ---------- */
var hat='<svg viewBox="0 0 40 36" aria-hidden="true"><path d="M4 28C6 12 16 3 30 6c-5 3-6 8-5 14l9 8z" fill="#c8102e"/><path d="M2 26q18-6 34 3l-1 6q-16-8-32-2z" fill="#fff" stroke="#d9dfe9" stroke-width=".8"/><circle cx="31" cy="6" r="4.6" fill="#fff" stroke="#d9dfe9" stroke-width=".8"/></svg>';
var find=document.getElementById("hs");
if(find&&find.parentNode){
  var gr=document.createElement("div");gr.className="nl-greet";gr.setAttribute("role","note");
  gr.innerHTML=hat+'<span>Joyeuses fêtes de fin d’année !<small>Toute l’équipe PM Services vous souhaite un très beau Noël.</small></span>'+hat;
  find.parentNode.appendChild(gr);
}
var fg=document.querySelector("footer .fg");
if(fg){var ft=document.createElement("small");ft.className="nl-foot";ft.textContent="Joyeux Noël et bonne année de la part de PM Services";fg.parentNode.insertBefore(ft,fg.nextSibling)}

/* ---------- 3. traîneau du Père Noël ---------- */
var fly=document.createElement("div");fly.id="nl-fly";fly.setAttribute("aria-hidden","true");
fly.innerHTML='<div class="trail"></div>'+
'<svg viewBox="-4 -12 368 126" xmlns="http://www.w3.org/2000/svg">'+
'<defs><g id="nl-d">'+
 '<g stroke="#6b4226" stroke-width="4.2" stroke-linecap="round" fill="none"><path d="M58 44L76 49"/><path d="M54 46L68 58"/><path d="M24 44L8 50"/><path d="M28 46L14 58"/></g>'+
 '<ellipse cx="40" cy="36" rx="27" ry="12" fill="#8a5a36"/><ellipse cx="40" cy="42" rx="22" ry="6" fill="#b98757" opacity=".55"/>'+
 '<path d="M60 32L72 18" stroke="#8a5a36" stroke-width="10" stroke-linecap="round"/>'+
 '<ellipse cx="77" cy="15" rx="10" ry="6.5" fill="#8a5a36" transform="rotate(-18 77 15)"/>'+
 '<circle cx="75" cy="12" r="1.3" fill="#1b0f07"/><circle cx="63" cy="29" r="2.4" fill="#e8b94a"/>'+
 '<path d="M71 10L69 0M69 5L63 2M73 9L79 1M76 5L82 3" stroke="#5a3a1d" stroke-width="2" stroke-linecap="round" fill="none"/>'+
 '<circle cx="13" cy="33" r="4" fill="#f4ede4"/>'+
'</g></defs>'+
/* harnais */
'<path d="M146 56L170 58M232 52L262 46" stroke="#e8b94a" stroke-width="1.6" fill="none"/>'+
/* traîneau */
'<g transform="translate(0,20)">'+
 '<ellipse cx="30" cy="24" rx="20" ry="19" fill="#a9753c"/><path d="M22 8q8-6 16 0" stroke="#7b5226" stroke-width="3" fill="none" stroke-linecap="round"/>'+
 '<rect x="46" y="24" width="18" height="16" rx="2" fill="#2e7dd1"/><path d="M55 24v16M46 32h18" stroke="#e8b94a" stroke-width="2.4"/>'+
 '<path d="M80 40Q82 18 100 18Q112 20 112 40Z" fill="#d6001c"/>'+
 '<path d="M108 28L128 38" stroke="#d6001c" stroke-width="6" stroke-linecap="round"/><circle cx="130" cy="39" r="3.4" fill="#fff"/>'+
 '<circle cx="98" cy="12" r="8" fill="#f1c9a5"/><path d="M90 14Q98 36 108 14Q98 21 90 14Z" fill="#fff"/><ellipse cx="99" cy="13.5" rx="5" ry="2" fill="#fff"/><circle cx="102" cy="9.5" r="1.1" fill="#2b1a0e"/>'+
 '<path d="M89 9Q92 -6 106 -3Q100 2 107 9Z" fill="#d6001c"/><path d="M88 9Q98 13 108 9L108 6Q98 10 88 6Z" fill="#fff"/><circle cx="106" cy="-3" r="3.4" fill="#fff"/>'+
 '<path d="M10 58L16 34Q70 46 138 26Q146 48 128 62Z" fill="#c8102e"/>'+
 '<path d="M16 42Q70 52 140 32" stroke="#e8b94a" stroke-width="3" fill="none"/>'+
 '<path d="M4 72Q-2 64 8 64L120 68Q148 66 150 48" stroke="#e8b94a" stroke-width="4" fill="none" stroke-linecap="round"/>'+
 '<path d="M34 62L36 68M100 64L102 68" stroke="#e8b94a" stroke-width="3" stroke-linecap="round"/>'+
'</g>'+
/* rennes */
'<use href="#nl-d" transform="translate(158,24)"/>'+
'<use href="#nl-d" transform="translate(250,14)"/>'+
'<circle class="nose" cx="335" cy="30" r="3.6" fill="#ff2a2a"/>'+
'</svg>';
body.appendChild(fly);

function onHome(){var h=location.hash.slice(1);return h===""||h==="accueil"}
function sleigh(){
  if(root.classList.contains("nl-off")||reduce||document.hidden||!onHome()||fly.classList.contains("go"))return;
  fly.classList.remove("go");void fly.offsetWidth;fly.classList.add("go");
}
fly.addEventListener("animationend",function(e){if(e.animationName==="nlfly")fly.classList.remove("go")});
setTimeout(sleigh,4000);
setInterval(sleigh,38000);

/* ---------- 4. neige (canvas léger, ~44 flocons, 26 sur mobile) ---------- */
var cv=document.createElement("canvas");cv.id="nl-snow";cv.setAttribute("aria-hidden","true");body.appendChild(cv);
var cx=cv.getContext("2d"),W=0,H=0,fl=[],raf=0;
function mk(init){var big=Math.random()<.22;
  return{x:Math.random()*W,y:init?Math.random()*H:-12,r:big?4+Math.random()*3:1.2+Math.random()*2,
    v:.35+Math.random()*.8,s:Math.random()*6.28,w:.4+Math.random()*.8,big:big,a:Math.random()*6.28,ra:(Math.random()-.5)*.02}}
function size(){
  var dpr=Math.min(window.devicePixelRatio||1,2);W=innerWidth;H=innerHeight;
  cv.width=W*dpr;cv.height=H*dpr;cx.setTransform(dpr,0,0,dpr,0,0);
  var n=W<700?26:44;while(fl.length<n)fl.push(mk(true));fl.length=n}
function flake(f){
  cx.save();cx.translate(f.x,f.y);cx.rotate(f.a);cx.strokeStyle="rgba(255,255,255,.96)";cx.lineWidth=1.3;cx.lineCap="round";
  for(var i=0;i<3;i++){cx.rotate(Math.PI/3);cx.beginPath();cx.moveTo(-f.r,0);cx.lineTo(f.r,0);
    cx.moveTo(f.r*.55,0);cx.lineTo(f.r*.8,-f.r*.3);cx.moveTo(f.r*.55,0);cx.lineTo(f.r*.8,f.r*.3);
    cx.moveTo(-f.r*.55,0);cx.lineTo(-f.r*.8,-f.r*.3);cx.moveTo(-f.r*.55,0);cx.lineTo(-f.r*.8,f.r*.3);cx.stroke()}
  cx.restore()}
function frame(){
  cx.clearRect(0,0,W,H);
  cx.shadowColor="rgba(29,79,191,.5)";cx.shadowBlur=4;cx.fillStyle="rgba(255,255,255,.95)";
  for(var i=0;i<fl.length;i++){var f=fl[i];
    f.s+=.012;f.x+=Math.sin(f.s)*f.w*.5+.12;f.y+=f.v*(f.big?.8:1);f.a+=f.ra;
    if(f.y>H+14||f.x>W+14){fl[i]=f=mk(false);f.x=Math.random()*W}
    if(f.big)flake(f);else{cx.beginPath();cx.arc(f.x,f.y,f.r,0,6.283);cx.fill()}}
  raf=requestAnimationFrame(frame)}
function snowOn(){if(raf||reduce||root.classList.contains("nl-off")||document.hidden)return;raf=requestAnimationFrame(frame)}
function snowOff(){cancelAnimationFrame(raf);raf=0}
size();snowOn();
var rt;addEventListener("resize",function(){clearTimeout(rt);rt=setTimeout(size,150)});
document.addEventListener("visibilitychange",function(){document.hidden?snowOff():snowOn()});

/* ---------- 5. bouton pour couper l'ambiance ---------- */
var tg=document.createElement("button");tg.id="nl-tg";tg.type="button";
function paint(){var on=!root.classList.contains("nl-off");tg.setAttribute("aria-pressed",on);
  tg.innerHTML="<span aria-hidden=\"true\">❄</span><span class=\"nl-lb\">"+(on?"Ambiance de Noël":"Activer l’ambiance")+"</span>";
  tg.setAttribute("aria-label",on?"Désactiver les animations de Noël":"Activer les animations de Noël")}
tg.onclick=function(){
  var nowOff=root.classList.toggle("nl-off");
  try{localStorage.setItem("pm_noel",nowOff?"off":"on")}catch(e){}
  if(nowOff){snowOff();fly.classList.remove("go")}else{snowOn();setTimeout(sleigh,600)}
  paint()};
paint();body.appendChild(tg);
});
})();
