(()=>{
const LIST=["Écran cassé ou fissuré","Lignes ou taches à l’écran","Tactile défaillant","Vitre arrière cassée","Châssis rayé ou tordu","Batterie gonflée","Ne s’allume pas","Ne charge pas","Face ID ne fonctionne pas","Empreinte ne fonctionne pas","Caméra défaillante","Son ou micro défaillant","Boutons bloqués","Réseau ou Wi-Fi défaillant","Trace d’eau","Déjà ouvert ailleurs","Rien à signaler"];
const el=(t,p,...c)=>{const e=Object.assign(document.createElement(t),p);e.append(...c);return e};
const css=el("style",{textContent:".etat{border:1px solid #d4e0f2;border-radius:12px;padding:12px;margin:12px 0;grid-column:1/-1;min-width:0;text-align:left}.etat legend{font-weight:700}.etat .cks{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:6px;margin:8px 0}.etat .cks label{display:flex;gap:8px;align-items:center;font-weight:400;margin:0}.etat .cks input{width:18px;height:18px;flex:none;margin:0}.etph{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.etph img{width:96px;height:96px;object-fit:cover;border-radius:8px;cursor:pointer}#etd{border:0;border-radius:16px;padding:18px;width:min(560px,94vw);max-height:90vh;background:#fff;color:#0a1b3d}"});
const small=f=>new Promise((ok,ko)=>{const i=new Image,u=URL.createObjectURL(f);i.onload=()=>{const k=Math.min(1,1000/Math.max(i.width,i.height)),c=el("canvas",{width:i.width*k,height:i.height*k});c.getContext("2d").drawImage(i,0,0,c.width,c.height);URL.revokeObjectURL(u);ok(c.toDataURL("image/jpeg",.65))};i.onerror=ko;i.src=u});
const thumbs=a=>el("div",{className:"etph"},...a.map(s=>el("img",{src:s,alt:"Photo du téléphone, toucher pour agrandir",onclick(){const w=this.style.width;this.style.width=this.style.height=w?"":"100%"}})));
function make(title){
 let photos=[],busy=Promise.resolve();
 const boxes=LIST.map(x=>el("input",{type:"checkbox",value:x}));
 const note=el("input",{placeholder:"Autre remarque (rayures, accessoires remis…)",maxLength:300});
 const prev=el("div",{className:"etph"});
 const show=()=>prev.replaceChildren(...photos.map((s,n)=>el("img",{src:s,alt:"Toucher pour retirer",title:"Toucher pour retirer",onclick(){photos.splice(n,1);show()}})));
 const file=el("input",{type:"file",accept:"image/*",multiple:true,onchange(){const fs=[...this.files];this.value="";busy=busy.then(async()=>{for(const f of fs){if(photos.length>=3)break;try{photos.push(await small(f))}catch{}}show()})}});
 const node=el("fieldset",{className:"etat"},el("legend",{textContent:title}),el("div",{className:"cks"},...boxes.map(b=>el("label",{},b,b.value))),note,el("label",{},"Photos (3 au maximum, toucher une photo pour la retirer)",file),prev);
 return{node,get:()=>({checks:boxes.filter(b=>b.checked).map(b=>b.value),note:note.value,photos}),
  set(v){boxes.forEach(b=>b.checked=!!v.checks?.includes(b.value));note.value=v.note||""},
  reset(){photos=[];show();boxes.forEach(b=>b.checked=false);note.value=""},ready:()=>busy}}
const forms=new Map;
const parse=s=>{try{return JSON.parse(s||"null")}catch{return null}};
const text=v=>v?[...(v.checks||[]),v.note].filter(Boolean).join(", "):"";
window.ETAT={
 read:async f=>{const w=forms.get(f);if(!w)return;await w.ready();return w.get()},
 summary:r=>{const a=text(parse(r.etat_atelier)),c=text(parse(r.etat_client));return [a&&"Atelier : "+a,c&&"Client : "+c].filter(Boolean).join(" | ")},
 view:(v,photos)=>el("div",{},el("p",{textContent:"État à la réception : "+(text(v)||"voir les photos")}),thumbs(photos||[])),
 async open(r,api,toast,done){
  let j;try{j=await api("etat_get",{id:r.id})}catch{toast("Impossible de charger l’état");return}
  const w=make("Constat de l’atelier"),a=parse(r.etat_atelier),c=parse(r.etat_client),of=s=>j.photos.filter(p=>p.side===s).map(p=>p.data);
  if(a)w.set(a);
  const d=el("dialog",{id:"etd",onclose(){d.remove()}});
  const save=el("button",{className:"btn",type:"button",textContent:"Enregistrer",async onclick(){save.disabled=true;await w.ready();
   try{const x=await api("etat_save",{id:r.id,etat:w.get()});r.etat_atelier=x.etat||r.etat_atelier;d.close();toast("État enregistré");done()}catch{save.disabled=false;toast("Échec de l’enregistrement")}}});
  d.append(el("h3",{textContent:"État à la réception – "+r.code}),el("p",{textContent:"Déclaré par le client : "+(text(c)||"rien")}),thumbs(of("client")),el("p",{textContent:"Photos déjà prises à l’atelier :"}),thumbs(of("atelier")),w.node,save," ",el("button",{className:"btn o",type:"button",textContent:"Fermer",onclick(){d.close()}}));
  document.body.append(d);d.showModal()}};
document.addEventListener("DOMContentLoaded",()=>{document.head.append(css);
 for(const[id,title]of[["ri","État actuel du téléphone"],["di","État actuel du téléphone"],["ni","Contrôle à la réception"]]){
  const t=document.getElementById(id);if(!t)continue;const w=make(title),f=t.closest("form");t.closest("label").after(w.node);forms.set(f,w);f.addEventListener("reset",()=>w.reset())}});
})();
