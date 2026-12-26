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
function dlg(html){let d=$("pz_pd");if(!d){d=document.createElement("dialog");d.id="pz_pd";document.body.append(d)}
  d.className="";d.innerHTML=html+'<p class="err" id="pz_pe" role="alert"></p><button type="button" class="mini" id="pz_px">Fermer</button>';
  $("pz_px").onclick=()=>d.close();if(!d.open)d.showModal();return d}
const ERR={wait:"Cet article vient d’être vendu. Patientez 1 minute.",amount:"Montant invalide ou supérieur au reste.",stock:"Stock insuffisant.",code:"Code introuvable ou dossier déjà clos.",invalid:"Vérifiez les champs."};
function submit(form,action,data,done){form.onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;
  try{await api(action,data());await done()}catch(x){$("pz_pe").textContent=ERR[x.message]||"Échec ("+x.message+")."}b.disabled=false}}
function payOpen(r){
  dlg(`<h3>${esc(r.code)} · ${r.price==null?"acompte":"reste "+f(r.rest)}</h3><form class="g" id="pz_pf">
  <label>Montant reçu (F)<input id="pz_pa" type="number" min="1" inputmode="numeric" required value="${r.price!=null?r.rest:""}"></label>
  <label>Moyen<select id="pz_pm">${opts}</select></label><button class="btn">Encaisser</button></form>`);
  submit($("pz_pf"),"pay_add",()=>({id:r.id,amount:$("pz_pa").value,method:$("pz_pm").value}),async()=>{$("pz_pd").close();toast("Paiement enregistré");await load()})}
const CATS=["Écouteurs","Chargeurs","Casques Bluetooth","Câbles Type C","Autres câbles","Autres"];
/* articles sans catégorie : classement d'après le nom */
const catOf=a=>{if(a.category)return a.category;const n=a.name.toLowerCase();
  return /casque|bluetooth|blootooth/.test(n)?CATS[2]:/[ée]couteur|airpod/.test(n)?CATS[0]:/c[aâ]ble|cordon/.test(n)?(/type.?c|usb.?c/.test(n)?CATS[3]:CATS[4]):/charg/.test(n)?CATS[1]:CATS[5]};
document.head.insertAdjacentHTML("beforeend",`<style>#pz_pd.wide{width:min(760px,94vw);max-height:90vh;margin:auto}.chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.chips button[aria-pressed=true]{background:var(--navy);color:#fff}.arts{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin:10px 0}.art{border:1px solid #8886;border-radius:10px;padding:10px;display:grid;gap:4px;align-content:space-between}.art.low{border-color:#d97706}.inv{width:100%;border-collapse:collapse;margin:10px 0}.inv td,.inv th{padding:6px 4px;border-bottom:1px solid #8884;text-align:left}.inv input{width:72px}#pz_pd .arts button{min-height:44px;width:100%}#pz_pd .art b{overflow-wrap:anywhere}#pz_sf{border:2px solid var(--navy);border-radius:12px;padding:12px;margin-bottom:12px}#pz_sf[hidden]{display:none}@media(max-width:600px){#pz_pd.wide{width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;margin:0;border-radius:0}.arts{grid-template-columns:repeat(2,minmax(0,1fr))}.inv input{width:56px}}#pz_pd .pos{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;align-items:start}#pz_pd .side{position:sticky;top:0}@media(min-width:700px){#pz_pd.wide{width:min(1040px,94vw)}}@media(max-width:699px){#pz_pd .pos{grid-template-columns:1fr}#pz_pd .side{position:static;order:-1}}</style>`);
const wide=html=>{const d=dlg(html);d.className="wide";return d};
let cat="",timer;
async function accOpen(){
  list=(await api("acc_list")).rows;
  wide(`<h3>Accessoires</h3><div class="pos"><div><input id="pz_as" type="search" autocomplete="off" placeholder="Chercher un article" aria-label="Chercher un article">
  <div class="chips" id="pz_ach">${["",...CATS].map(c=>`<button type="button" class="mini" data-c="${c}" aria-pressed="${c===cat}">${c||"Tout"}</button>`).join("")}</div>
  
  <div class="arts" id="pz_al"></div></div>
  <div class="side"><p>Touchez « Vendre » sur un article.</p><form class="g" id="pz_sf" hidden><b id="pz_sn"></b><label>Quantité<input id="pz_sq" type="number" min="1" value="1" required></label>
  <label>Code réparation (vide = vente au comptoir)<input id="pz_sc" list="pz_scl" autocomplete="off" placeholder="PM-000000"></label>
  <datalist id="pz_scl">${rows.filter(r=>r.pay_tracked&&!archived(r)).map(r=>`<option value="${esc(r.code)}">${esc([r.name,r.model].filter(Boolean).join(" · "))}</option>`).join("")}</datalist>
  <label>Moyen de paiement<select id="pz_sp">${opts}</select></label><label><span><input id="pz_so" type="checkbox"> Offert</span></label><button class="btn" id="pz_st">Vendre</button></form>
  
  ${can("stock")?`<details id="pz_ad"><summary>Ajouter ou réapprovisionner un article</summary><form class="g" id="pz_af">
  <label>Nom<input id="pz_an" required maxlength="80" list="pz_anl" placeholder="Câble Type C 1 m"></label><datalist id="pz_anl">${list.map(a=>`<option value="${esc(a.name)}">`).join("")}</datalist>
  <label>Catégorie<select id="pz_ag">${CATS.map(c=>`<option>${c}</option>`).join("")}</select></label>
  <label>Prix de vente (F)<input id="pz_ap2" type="number" min="0" required></label>
  <label${can("cost")?"":" hidden"}>Prix d’achat (F)<input id="pz_ac" type="number" min="0"></label>
  <label>Quantité reçue<input id="pz_aq" type="number" min="0" value="1"></label><button class="btn">Enregistrer</button></form></details>`:""}</div></div>`);
  let sel=null;
  const draw=()=>{const t=$("pz_as").value.trim().toLowerCase(),l=list.filter(a=>(!cat||catOf(a)===cat)&&a.name.toLowerCase().includes(t));
    $("pz_al").innerHTML=l.length?l.map(a=>`<div class="art${a.qty<=2?" low":""}"><b>${esc(a.name)}</b><span>${f(a.price)}</span><small>${a.qty?"Stock : "+a.qty+(a.qty<=2?" (bas)":""):"Rupture"}</small><button type="button" class="mini" data-a="${a.id}"${a.qty?"":" disabled"}>Vendre</button></div>`).join(""):"<p>Aucun article ici.</p>";setTimeout(()=>tick())};
  const total=()=>{if(sel)$("pz_st").textContent=($("pz_sc").value?"Ajouter à la réparation : ":"Encaisser ")+f($("pz_so").checked?0:sel.price*(Number($("pz_sq").value)||0))};
  draw();$("pz_as").oninput=draw;$("pz_sq").oninput=$("pz_so").onchange=$("pz_sc").oninput=total;
  const until={};list.forEach(a=>{if(a.wait)until[a.id]=Date.now()+a.wait*1000});
  const tick=()=>{document.querySelectorAll("#pz_al [data-a]").forEach(b=>{const a=list.find(x=>x.id===Number(b.dataset.a)),s=Math.ceil(((until[a.id]||0)-Date.now())/1000);b.disabled=s>0||!a.qty;b.textContent=s>0?"Patientez "+s+" s":"Vendre"})};
  clearInterval(timer);timer=setInterval(()=>{if(!$("pz_al")||!$("pz_pd").open)clearInterval(timer);else tick()},1000);
  $("pz_ach").onclick=e=>{const b=e.target.closest("[data-c]");if(!b)return;cat=b.dataset.c;[...$("pz_ach").children].forEach(x=>x.setAttribute("aria-pressed",x===b));draw()};
  $("pz_al").onclick=e=>{const b=e.target.closest("[data-a]");if(!b)return;sel=list.find(a=>a.id===Number(b.dataset.a));$("pz_sf").hidden=false;$("pz_sn").textContent=sel.name;$("pz_sq").max=sel.qty;$("pz_sq").value=1;total();$("pz_sf").scrollIntoView({block:"nearest"})};
  submit($("pz_sf"),"acc_sell",()=>({id:sel.id,qty:$("pz_sq").value,code:$("pz_sc").value,method:$("pz_sp").value,free:$("pz_so").checked}),async()=>{toast($("pz_sc").value?"Ajouté à la réparation":"Vente enregistrée à la caisse");$("pz_sf").hidden=true;await load();if(tab===3)await loadCash();await accOpen()});
  if($("pz_af")){if(cat)$("pz_ag").value=cat;
    $("pz_an").onchange=()=>{const a=list.find(x=>x.name.toLowerCase()===$("pz_an").value.trim().toLowerCase());if(a){$("pz_ag").value=catOf(a);$("pz_ap2").value=a.price;$("pz_ac").value=a.cost??"";$("pz_aq").value=0}};
    submit($("pz_af"),"acc_save",()=>({name:$("pz_an").value,category:$("pz_ag").value,price:$("pz_ap2").value,cost:$("pz_ac").value,qty:$("pz_aq").value}),async()=>{toast("Article enregistré");await accOpen()})}}
async function invOpen(){
  const [a,s]=await Promise.all([api("acc_list"),api("stock_list")]);
  const all=[...s.rows.map(r=>({kind:"part",id:r.id,cat:"Pièces",name:r.piece+" "+r.brand+" "+r.model,qty:r.qty})),
    ...a.rows.map(r=>({kind:"acc",id:r.id,cat:catOf(r),name:r.name,qty:r.qty,price:r.price,cost:r.cost}))];
  const sum=k=>a.rows.reduce((t,r)=>t+r.qty*(r[k]||0),0),edit=can("stock");
  wide(`<h3>Inventaire de l’atelier</h3><p>Pièces : <b>${s.rows.reduce((t,r)=>t+r.qty,0)}</b> · Accessoires : <b>${a.rows.reduce((t,r)=>t+r.qty,0)}</b> · Valeur de vente des accessoires : <b>${f(sum("price"))}</b>${can("cost")?` · Valeur d’achat : <b>${f(sum("cost"))}</b>`:""}</p>
  <input id="pz_is" type="search" placeholder="Chercher une pièce ou un article" aria-label="Chercher dans l’inventaire">
  <form id="pz_if"><table class="inv"><thead><tr><th>Article</th><th>Enregistré</th>${edit?"<th>Compté</th><th>Écart</th>":""}</tr></thead><tbody>${all.map((r,i)=>`<tr><td>${esc(r.name)}<br><small>${r.cat}</small></td><td>${r.qty}</td>${edit?`<td><input type="number" min="0" inputmode="numeric" data-i="${i}" aria-label="Quantité comptée"></td><td></td>`:""}</tr>`).join("")||'<tr><td colspan="4">Aucun article en stock.</td></tr>'}</tbody></table>
  ${edit?'<button class="btn">Valider les corrections</button> ':""}<button type="button" class="mini" id="pz_ix">Télécharger (Excel / CSV)</button></form>`);
  const inputs=[...document.querySelectorAll("#pz_if [data-i]")];
  $("pz_is").oninput=()=>{const t=$("pz_is").value.toLowerCase();document.querySelectorAll("#pz_if tbody tr").forEach(tr=>tr.hidden=!tr.cells[0].textContent.toLowerCase().includes(t))};
  $("pz_if").oninput=e=>{const x=e.target;if(x.dataset.i==null)return;const d=x.value===""?0:Number(x.value)-all[x.dataset.i].qty;x.closest("tr").cells[3].textContent=d>0?"+"+d:d||""};
  $("pz_ix").onclick=()=>{const c=v=>'"'+String(v??"").replace(/^[=+\-@]/,"'$&").replace(/"/g,'""')+'"',l=document.createElement("a");
    l.href=URL.createObjectURL(new Blob(["\ufeff"+[["Catégorie","Article","Quantité","Prix de vente","Compté"],...all.map((r,i)=>[r.cat,r.name,r.qty,r.price,inputs[i]?.value])].map(x=>x.map(c).join(";")).join("\r\n")],{type:"text/csv"}));
    l.download="inventaire-"+new Date().toISOString().slice(0,10)+".csv";l.click();URL.revokeObjectURL(l.href)};
  $("pz_if").onsubmit=async e=>{e.preventDefault();
    const lines=inputs.filter(x=>x.value!==""&&Number(x.value)!==all[x.dataset.i].qty).map(x=>{const r=all[x.dataset.i];return {kind:r.kind,id:r.id,expected:r.qty,counted:x.value}});
    if(!lines.length){$("pz_pe").textContent="Aucun écart à corriger.";return}
    if(!confirm("Corriger "+lines.length+" ligne(s) du stock ?"))return;
    const b=e.submitter;b.disabled=true;
    try{const j=await api("inv_apply",{lines}),x=await api("stock_list");stock=x.rows;stockMoves=x.moves;if(!$("v5").hidden)renderStock();
      toast(j.done+" ligne(s) corrigée(s)"+(j.skipped?", "+j.skipped+" à recompter (stock modifié entre-temps)":""));await invOpen()}
    catch(x){$("pz_pe").textContent="Échec ("+x.message+").";b.disabled=false}}}
document.addEventListener("click",e=>{const p=e.target.closest("[data-pay]");if(p)payOpen(rows.find(r=>r.id===Number(p.dataset.pay)));
  if(e.target.closest("#accb"))accOpen().catch(()=>toast("Accessoires indisponibles"));
  if(e.target.closest("#invb"))invOpen().catch(()=>toast("Inventaire indisponible"))});
function sales(l){return `<h3 style="margin-top:14px;color:var(--navy)">Ventes d’accessoires (${f(l.reduce((t,s)=>t+s.total,0))})</h3>`+(l.length?l.map(s=>`<div class="co" style="grid-template-columns:1fr auto"><div><b>${esc(s.name)} × ${s.qty}</b><small>${esc(fmt(s.created_at))} · ${esc(s.by_name||"")} · ${s.repair_id?"ajouté à une réparation (encaissé avec elle)":s.total?M[s.method]||"Espèces":"offert"}</small></div><b>${f(s.total)}</b></div>`).join(""):"<p>Aucune vente.</p>")}
return {box,check,opts,sales}
})();
