/* Acomptes, soldes et accessoires (interface atelier) */
const PAIE=(()=>{
const M={especes:"Espèces",wave:"Wave",orange:"Orange Money",mtn:"MTN MoMo",moov:"Moov Money"};
const f=n=>new Intl.NumberFormat("fr-FR").format(n||0)+" F";
let list=[];
const opts=Object.entries(M).map(([k,v])=>`<option value="${k}">${v}</option>`).join("");
function box(r){
  if(!r.pay_tracked)return "";
  if(r.status==="annule")return `<div class="pay">Annulée · remboursement enregistré, solde encaissé ${f(r.paid)}</div>`;
  const state=r.price==null?"Prix à fixer":r.rest?"Reste "+f(r.rest):"Soldé";
  return `<div class="pay ${r.price!=null&&!r.rest?"ok":""}"><span><b>${state}</b> · Total ${f(r.due)} · Payé ${f(r.paid)}${r.acc_list?"<br><small>Accessoires : "+esc(r.acc_list)+"</small>":""}</span>
  ${r.status!=="livre"&&(r.rest||r.price==null)?`<button type="button" class="mini" data-pay="${r.id}">Encaisser</button>`:""}</div>`}
/* avant la remise ou l'annulation : renvoie les champs à ajouter, ou null si on abandonne */
function check(r,status){
  if(!r.pay_tracked)return {};
  if(status==="livre"&&r.rest>0){
    if(confirm("Reste à payer : "+f(r.rest)+".\nOK = le client a payé ce solde."))return {collect:true};
    if(ME.role==="super"&&confirm("Remettre le téléphone À CRÉDIT (reste impayé "+f(r.rest)+") ?"))return {credit:true};
    return null}
  if(status==="annule"&&r.paid>0)
    return {refund:confirm("Le client a versé "+f(r.paid)+".\nOK = vous le remboursez.\nAnnuler = vous gardez l’acompte.")};
  return {}}
function dlg(html){let d=$("pd");if(!d){d=document.createElement("dialog");d.id="pd";document.body.append(d)}
  d.innerHTML=html+'<p class="err" id="pe" role="alert"></p><button type="button" class="mini" id="px">Fermer</button>';
  $("px").onclick=()=>d.close();if(!d.open)d.showModal();return d}
const ERR={amount:"Montant invalide ou supérieur au reste.",stock:"Stock insuffisant.",code:"Code introuvable ou dossier déjà clos.",invalid:"Vérifiez les champs."};
function submit(form,action,data,done){form.onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;
  try{await api(action,data());await done()}catch(x){$("pe").textContent=ERR[x.message]||"Échec ("+x.message+")."}b.disabled=false}}
function payOpen(r){
  dlg(`<h3>${esc(r.code)} · ${r.price==null?"acompte":"reste "+f(r.rest)}</h3><form class="g" id="pf">
  <label>Montant reçu (F)<input id="pa" type="number" min="1" inputmode="numeric" required value="${r.price!=null?r.rest:""}"></label>
  <label>Moyen<select id="pm">${opts}</select></label><button class="btn">Encaisser</button></form>`);
  submit($("pf"),"pay_add",()=>({id:r.id,amount:$("pa").value,method:$("pm").value}),async()=>{$("pd").close();toast("Paiement enregistré");await load()})}
async function accOpen(){
  list=(await api("acc_list")).rows;
  const low=list.filter(a=>a.qty<=2);
  dlg(`<h3>Accessoires</h3>${low.length?`<p class="err">Stock bas : ${low.map(a=>esc(a.name)+" ("+a.qty+")").join(", ")}</p>`:""}
  <form class="g" id="sf"><label>Article<select id="sa">${list.map(a=>`<option value="${a.id}"${a.qty?"":" disabled"}>${esc(a.name)} · ${f(a.price)} · stock ${a.qty}</option>`).join("")}</select></label>
  <label>Quantité<input id="sq" type="number" min="1" value="1"></label>
  <label>Code réparation (vide = vente au comptoir)<input id="sc" list="scl" placeholder="PM-000000"></label>
  <datalist id="scl">${rows.filter(r=>r.pay_tracked&&!archived(r)).map(r=>`<option value="${esc(r.code)}">${esc([r.name,r.model].filter(Boolean).join(" · "))}</option>`).join("")}</datalist>
  <label><span><input id="so" type="checkbox"> Offert (ex. avec un changement d’écran)</span></label>
  <button class="btn"${list.some(a=>a.qty)?"":" disabled"}>Valider la sortie</button></form>
  ${can("stock")?`<details><summary>Ajouter ou réapprovisionner un article</summary><form class="g" id="af">
  <label>Nom<input id="an" required maxlength="80" list="anl"></label><datalist id="anl">${list.map(a=>`<option value="${esc(a.name)}">`).join("")}</datalist>
  <label>Prix de vente (F)<input id="ap2" type="number" min="0" required></label>
  <label${can("cost")?"":" hidden"}>Prix d’achat (F)<input id="ac" type="number" min="0"></label>
  <label>Quantité reçue<input id="aq" type="number" min="0" value="1"></label><button class="btn">Enregistrer</button></form></details>`:""}`);
  submit($("sf"),"acc_sell",()=>({id:$("sa").value,qty:$("sq").value,code:$("sc").value,free:$("so").checked}),async()=>{toast("Sortie enregistrée");await load();await accOpen()});
  if($("af")){$("an").onchange=()=>{const a=list.find(x=>x.name.toLowerCase()===$("an").value.trim().toLowerCase());if(a){$("ap2").value=a.price;$("ac").value=a.cost??"";$("aq").value=0}};
    submit($("af"),"acc_save",()=>({name:$("an").value,price:$("ap2").value,cost:$("ac").value,qty:$("aq").value}),async()=>{toast("Article enregistré");await accOpen()})}}
document.addEventListener("click",e=>{const p=e.target.closest("[data-pay]");if(p)payOpen(rows.find(r=>r.id===Number(p.dataset.pay)));
  if(e.target.closest("#accb"))accOpen().catch(()=>toast("Accessoires indisponibles"))});
return {box,check,opts}
})();
