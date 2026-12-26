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
  d.className="";d.innerHTML=html+'<p class="err" id="pe" role="alert"></p><button type="button" class="mini" id="px">Fermer</button>';
  $("px").onclick=()=>d.close();if(!d.open)d.showModal();return d}
const ERR={wait:"Cet article vient d’être vendu. Patientez 1 minute.",amount:"Montant invalide ou supérieur au reste.",stock:"Stock insuffisant.",code:"Code introuvable ou dossier déjà clos.",invalid:"Vérifiez les champs."};
function submit(form,action,data,done){form.onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;
  try{await api(action,data());await done()}catch(x){$("pe").textContent=ERR[x.message]||"Échec ("+x.message+")."}b.disabled=false}}
function payOpen(r){
  dlg(`<h3>${esc(r.code)} · ${r.price==null?"acompte":"reste "+f(r.rest)}</h3><form class="g" id="pf">
  <label>Montant reçu (F)<input id="pa" type="number" min="1" inputmode="numeric" required value="${r.price!=null?r.rest:""}"></label>
  <label>Moyen<select id="pm">${opts}</select></label><button class="btn">Encaisser</button></form>`);
  submit($("pf"),"pay_add",()=>({id:r.id,amount:$("pa").value,method:$("pm").value}),async()=>{$("pd").close();toast("Paiement enregistré");await load()})}
const CATS=["Écouteurs","Chargeurs","Casques Bluetooth","Câbles Type C","Autres câbles","Autres"];
/* articles sans catégorie : classement d'après le nom */
const catOf=a=>{if(a.category)return a.category;const n=a.name.toLowerCase();
  return /casque|bluetooth|blootooth/.test(n)?CATS[2]:/[ée]couteur|airpod/.test(n)?CATS[0]:/c[aâ]ble|cordon/.test(n)?(/type.?c|usb.?c/.test(n)?CATS[3]:CATS[4]):/charg/.test(n)?CATS[1]:CATS[5]};
document.head.insertAdjacentHTML("beforeend",`<style>#pd.wide{width:min(760px,94vw);max-height:90vh}.chips{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.chips button[aria-pressed=true]{background:var(--navy);color:#fff}.arts{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin:10px 0}.art{border:1px solid #8886;border-radius:10px;padding:10px;display:grid;gap:4px;align-content:space-between}.art.low{border-color:#d97706}.inv{width:100%;border-collapse:collapse;margin:10px 0}.inv td,.inv th{padding:6px 4px;border-bottom:1px solid #8884;text-align:left}.inv input{width:72px}#pd .arts button{min-height:44px;width:100%}#pd .art b{overflow-wrap:anywhere}#sf{border:2px solid var(--navy);border-radius:12px;padding:12px;margin-bottom:12px}#sf[hidden]{display:none}@media(max-width:600px){#pd.wide{width:100vw;max-width:100vw;height:100dvh;max-height:100dvh;margin:0;border-radius:0}.arts{grid-template-columns:repeat(2,minmax(0,1fr))}.inv input{width:56px}}</style>`);
const wide=html=>{const d=dlg(html);d.className="wide";return d};
let cat="",timer;
async function accOpen(){
  list=(await api("acc_list")).rows;
  wide(`<h3>Accessoires</h3><input id="as" type="search" placeholder="Chercher un article" aria-label="Chercher un article">
  <div class="chips" id="ach">${["",...CATS].map(c=>`<button type="button" class="mini" data-c="${c}" aria-pressed="${c===cat}">${c||"Tout"}</button>`).join("")}</div>
  <form class="g" id="sf" hidden><b id="sn"></b><label>Quantité<input id="sq" type="number" min="1" value="1" required></label>
  <label>Code réparation (vide = vente au comptoir)<input id="sc" list="scl" placeholder="PM-000000"></label>
  <datalist id="scl">${rows.filter(r=>r.pay_tracked&&!archived(r)).map(r=>`<option value="${esc(r.code)}">${esc([r.name,r.model].filter(Boolean).join(" · "))}</option>`).join("")}</datalist>
  <label>Moyen de paiement<select id="sp">${opts}</select></label><label><span><input id="so" type="checkbox"> Offert</span></label><button class="btn" id="st">Vendre</button></form>
  <div class="arts" id="al"></div>
  
  ${can("stock")?`<details id="ad"><summary>Ajouter ou réapprovisionner un article</summary><form class="g" id="af">
  <label>Nom<input id="an" required maxlength="80" list="anl" placeholder="Câble Type C 1 m"></label><datalist id="anl">${list.map(a=>`<option value="${esc(a.name)}">`).join("")}</datalist>
  <label>Catégorie<select id="ag">${CATS.map(c=>`<option>${c}</option>`).join("")}</select></label>
  <label>Prix de vente (F)<input id="ap2" type="number" min="0" required></label>
  <label${can("cost")?"":" hidden"}>Prix d’achat (F)<input id="ac" type="number" min="0"></label>
  <label>Quantité reçue<input id="aq" type="number" min="0" value="1"></label><button class="btn">Enregistrer</button></form></details>`:""}`);
  let sel=null;
  const draw=()=>{const t=$("as").value.trim().toLowerCase(),l=list.filter(a=>(!cat||catOf(a)===cat)&&a.name.toLowerCase().includes(t));
    $("al").innerHTML=l.length?l.map(a=>`<div class="art${a.qty<=2?" low":""}"><b>${esc(a.name)}</b><span>${f(a.price)}</span><small>${a.qty?"Stock : "+a.qty+(a.qty<=2?" (bas)":""):"Rupture"}</small><button type="button" class="mini" data-a="${a.id}"${a.qty?"":" disabled"}>Vendre</button></div>`).join(""):"<p>Aucun article ici.</p>";setTimeout(()=>tick())};
  const total=()=>{if(sel)$("st").textContent=($("sc").value?"Ajouter à la réparation : ":"Encaisser ")+f($("so").checked?0:sel.price*(Number($("sq").value)||0))};
  draw();$("as").oninput=draw;$("sq").oninput=$("so").onchange=$("sc").oninput=total;
  const until={};list.forEach(a=>{if(a.wait)until[a.id]=Date.now()+a.wait*1000});
  const tick=()=>{document.querySelectorAll("#al [data-a]").forEach(b=>{const a=list.find(x=>x.id===Number(b.dataset.a)),s=Math.ceil(((until[a.id]||0)-Date.now())/1000);b.disabled=s>0||!a.qty;b.textContent=s>0?"Patientez "+s+" s":"Vendre"})};
  clearInterval(timer);timer=setInterval(()=>{if(!$("al")||!$("pd").open)clearInterval(timer);else tick()},1000);
  $("ach").onclick=e=>{const b=e.target.closest("[data-c]");if(!b)return;cat=b.dataset.c;[...$("ach").children].forEach(x=>x.setAttribute("aria-pressed",x===b));draw()};
  $("al").onclick=e=>{const b=e.target.closest("[data-a]");if(!b)return;sel=list.find(a=>a.id===Number(b.dataset.a));$("sf").hidden=false;$("sn").textContent=sel.name;$("sq").max=sel.qty;$("sq").value=1;total();$("sf").scrollIntoView({block:"nearest"})};
  submit($("sf"),"acc_sell",()=>({id:sel.id,qty:$("sq").value,code:$("sc").value,method:$("sp").value,free:$("so").checked}),async()=>{toast($("sc").value?"Ajouté à la réparation":"Vente enregistrée à la caisse");$("sf").hidden=true;await load();if(tab===3)await loadCash();await accOpen()});
  if($("af")){if(cat)$("ag").value=cat;
    $("an").onchange=()=>{const a=list.find(x=>x.name.toLowerCase()===$("an").value.trim().toLowerCase());if(a){$("ag").value=catOf(a);$("ap2").value=a.price;$("ac").value=a.cost??"";$("aq").value=0}};
    submit($("af"),"acc_save",()=>({name:$("an").value,category:$("ag").value,price:$("ap2").value,cost:$("ac").value,qty:$("aq").value}),async()=>{toast("Article enregistré");await accOpen()})}}
async function invOpen(){
  const [a,s]=await Promise.all([api("acc_list"),api("stock_list")]);
  const all=[...s.rows.map(r=>({kind:"part",id:r.id,cat:"Pièces",name:r.piece+" "+r.brand+" "+r.model,qty:r.qty})),
    ...a.rows.map(r=>({kind:"acc",id:r.id,cat:catOf(r),name:r.name,qty:r.qty,price:r.price,cost:r.cost}))];
  const sum=k=>a.rows.reduce((t,r)=>t+r.qty*(r[k]||0),0),edit=can("stock");
  wide(`<h3>Inventaire de l’atelier</h3><p>Pièces : <b>${s.rows.reduce((t,r)=>t+r.qty,0)}</b> · Accessoires : <b>${a.rows.reduce((t,r)=>t+r.qty,0)}</b> · Valeur de vente des accessoires : <b>${f(sum("price"))}</b>${can("cost")?` · Valeur d’achat : <b>${f(sum("cost"))}</b>`:""}</p>
  <input id="is" type="search" placeholder="Chercher une pièce ou un article" aria-label="Chercher dans l’inventaire">
  <form id="if"><table class="inv"><thead><tr><th>Article</th><th>Enregistré</th>${edit?"<th>Compté</th><th>Écart</th>":""}</tr></thead><tbody>${all.map((r,i)=>`<tr><td>${esc(r.name)}<br><small>${r.cat}</small></td><td>${r.qty}</td>${edit?`<td><input type="number" min="0" inputmode="numeric" data-i="${i}" aria-label="Quantité comptée"></td><td></td>`:""}</tr>`).join("")||'<tr><td colspan="4">Aucun article en stock.</td></tr>'}</tbody></table>
  ${edit?'<button class="btn">Valider les corrections</button> ':""}<button type="button" class="mini" id="ix">Télécharger (Excel / CSV)</button></form>`);
  const inputs=[...document.querySelectorAll("#if [data-i]")];
  $("is").oninput=()=>{const t=$("is").value.toLowerCase();document.querySelectorAll("#if tbody tr").forEach(tr=>tr.hidden=!tr.cells[0].textContent.toLowerCase().includes(t))};
  $("if").oninput=e=>{const x=e.target;if(x.dataset.i==null)return;const d=x.value===""?0:Number(x.value)-all[x.dataset.i].qty;x.closest("tr").cells[3].textContent=d>0?"+"+d:d||""};
  $("ix").onclick=()=>{const c=v=>'"'+String(v??"").replace(/^[=+\-@]/,"'$&").replace(/"/g,'""')+'"',l=document.createElement("a");
    l.href=URL.createObjectURL(new Blob(["\ufeff"+[["Catégorie","Article","Quantité","Prix de vente","Compté"],...all.map((r,i)=>[r.cat,r.name,r.qty,r.price,inputs[i]?.value])].map(x=>x.map(c).join(";")).join("\r\n")],{type:"text/csv"}));
    l.download="inventaire-"+new Date().toISOString().slice(0,10)+".csv";l.click();URL.revokeObjectURL(l.href)};
  $("if").onsubmit=async e=>{e.preventDefault();
    const lines=inputs.filter(x=>x.value!==""&&Number(x.value)!==all[x.dataset.i].qty).map(x=>{const r=all[x.dataset.i];return {kind:r.kind,id:r.id,expected:r.qty,counted:x.value}});
    if(!lines.length){$("pe").textContent="Aucun écart à corriger.";return}
    if(!confirm("Corriger "+lines.length+" ligne(s) du stock ?"))return;
    const b=e.submitter;b.disabled=true;
    try{const j=await api("inv_apply",{lines}),x=await api("stock_list");stock=x.rows;stockMoves=x.moves;if(!$("v5").hidden)renderStock();
      toast(j.done+" ligne(s) corrigée(s)"+(j.skipped?", "+j.skipped+" à recompter (stock modifié entre-temps)":""));await invOpen()}
    catch(x){$("pe").textContent="Échec ("+x.message+").";b.disabled=false}}}
document.addEventListener("click",e=>{const p=e.target.closest("[data-pay]");if(p)payOpen(rows.find(r=>r.id===Number(p.dataset.pay)));
  if(e.target.closest("#accb"))accOpen().catch(()=>toast("Accessoires indisponibles"));
  if(e.target.closest("#invb"))invOpen().catch(()=>toast("Inventaire indisponible"))});
function sales(l){return `<h3 style="margin-top:14px;color:var(--navy)">Ventes d’accessoires (${f(l.reduce((t,s)=>t+s.total,0))})</h3>`+(l.length?l.map(s=>`<div class="co" style="grid-template-columns:1fr auto"><div><b>${esc(s.name)} × ${s.qty}</b><small>${esc(fmt(s.created_at))} · ${esc(s.by_name||"")} · ${s.repair_id?"ajouté à une réparation (encaissé avec elle)":s.total?M[s.method]||"Espèces":"offert"}</small></div><b>${f(s.total)}</b></div>`).join(""):"<p>Aucune vente.</p>")}
return {box,check,opts,sales}
})();
