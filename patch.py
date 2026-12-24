def sub(f,old,new,c=1):
    s=open(f).read(); assert s.count(old)>=1,(f,old); open(f,'w').write(s.replace(old,new,c))
a='api/admin.js'
sub(a,'const { sendReport,','const paie = require("./_paie");\nconst { sendReport,')
sub(a,'      create: ["create"],','      pay_add: ["create", "update"], acc_list: ["create", "stock"], acc_sell: ["create", "stock"], acc_save: ["stock"],\n      create: ["create"],')
sub(a,'    if (b.action === "me")','    await paie.ensure(q);\n    if (["pay_add", "acc_list", "acc_save", "acc_sell"].includes(b.action)) {\n      const [code, out] = await paie.handle(q, b, me, can, logAct);\n      return res.status(code).json(out);\n    }\n    if (b.action === "me")')
sub(a,'rows: rows.map(clean)','rows: (await paie.attach(q, rows)).map(clean)')
sub(a,'      const rows = await q`update repairs set status = ${status}','''      /* pas de remise sans solde ; remboursement de l'acompte si annulation */
      const money = (await paie.attach(q, [{ ...cur, price }]))[0];
      if (status === "livre" && cur.status !== "livre" && cur.pay_tracked && money.rest > 0) {
        if (b.collect) await paie.pay(q, id, money.rest, b.method, me.name);
        else if (!(b.credit && isSuper)) return res.status(400).json({ ok: false, error: "balance" });
        else await logAct("Remise à crédit", `${cur.code} · reste ${money.rest} F`);
      }
      if (status === "annule" && cur.status !== "annule" && b.refund && money.paid > 0) {
        await paie.pay(q, id, -money.paid, b.method, me.name);
        await logAct("Acompte remboursé", `${cur.code} · ${money.paid} F`);
      }
      const rows = await q`update repairs set status = ${status}''')
sub(a,'      let mail = "none";\n      if (row.email','      row = (await paie.attach(q, [row]))[0];\n      let mail = "none";\n      if (row.email')
sub(a,'const row = (await q`update repairs set qc = ${qc}, updated_at = now() where id = ${id} returning *`)[0];','const row = (await paie.attach(q, await q`update repairs set qc = ${qc}, updated_at = now() where id = ${id} returning *`))[0];')
sub(a,'      let added = [];\n','''      const deposit = items.length ? Math.min(paie.n0(b.deposit), sale) : paie.n0(b.deposit);
      if (deposit) {
        const { id } = (await q`select id from repairs where code = ${code}`)[0];
        await paie.pay(q, id, deposit, b.method, me.name);
      }
      let added = [];
''')
sub(a,'const price = r.price ? `Prix convenu : ${new Intl.NumberFormat("fr-FR").format(r.price)} F` : "";','const price = r.price ? `Prix convenu : ${new Intl.NumberFormat("fr-FR").format(r.price)} F` + (r.paid ? ` · Déjà payé : ${fr(r.paid)} · Reste : ${fr(r.rest)}` : "") : "";')
r='api/_rapport.js'
sub(r,'const { db, sendMail } = require("./_lib");','const { db, sendMail } = require("./_lib");\nconst paie = require("./_paie");')
sub(r,'  let rows, outs;\n','  await paie.ensure(q);\n  let rows, outs;\n')
sub(r,'  const sales = live.reduce((s, r) => s + (r.price || 0), 0);\n  const cost = live.reduce((s, r) => s + (r.cost || 0), 0);\n','''  /* encaissements de la période (acomptes, soldes, accessoires au comptoir) */
  const month = period !== "day";
  const [m] = await q`with k as (select date_trunc(${month ? "month" : "day"}, coalesce(${D}::timestamp, now() at time zone 'Africa/Abidjan')) d)
    select
    (select coalesce(sum(amount),0) from payments, k where date_trunc(${month ? "month" : "day"}, created_at at time zone 'Africa/Abidjan') = k.d)::int pay,
    (select coalesce(sum(price*qty),0) from acc_sales, k where repair_id is null and date_trunc(${month ? "month" : "day"}, created_at at time zone 'Africa/Abidjan') = k.d)::int acc,
    (select coalesce(sum(cost*qty),0) from acc_sales, k where date_trunc(${month ? "month" : "day"}, created_at at time zone 'Africa/Abidjan') = k.d)::int acost`;
  /* anciens dossiers (sans suivi des paiements) : comptés au prix, comme avant */
  const sales = live.reduce((s, r) => s + (r.pay_tracked ? 0 : r.price || 0), 0) + m.pay + m.acc;
  const cost = live.reduce((s, r) => s + (r.cost || 0), 0) + m.acost;
''')
h='admin.html'
sub(h,'<script src="/etat.js"></script>','<script src="/etat.js"></script>\n<script src="/paie.js"></script>')
sub(h,'  <button class="btn o" id="rf"','  <button class="btn o" id="accb" type="button">Accessoires</button>\n  <button class="btn o" id="rf"')
sub(h,'  <details><summary>Détails</summary>\n   <div class="rc">','  ${PAIE.box(r)}\n  <details><summary>Détails</summary>\n   <div class="rc">')
sub(h,' const id=Number(art.dataset.id),val=t.value,cur=rows.find(r=>r.id===id);\n',' const id=Number(art.dataset.id),val=t.value,cur=rows.find(r=>r.id===id);\n let extra={};\n')
sub(h,'  try{const j=await api("update",{id,[f]:val});','  if(f==="status"&&cur){extra=PAIE.check(cur,val);if(!extra){t.value=cur.status;return}}\n  try{const j=await api("update",{id,[f]:val,...extra});')
sub(h,'if(i>-1)rows[i]=j.row;\n   let msg','if(i>-1)rows[i]=j.row;\n   if(f==="price"||extra.collect||extra.refund)render();\n   let msg')
sub(h,'items,issue:$("ni").value,','items,deposit:$("dep").value,method:$("depm").value,issue:$("ni").value,')
sub(h,'   <p class="err" id="ne" role="alert"></p>','   <label>Acompte versé par le client (F)<input id="dep" type="number" min="0" inputmode="numeric" placeholder="0"></label>\n   <label>Moyen de paiement<select id="depm"><option value="especes">Espèces</option><option value="wave">Wave</option><option value="orange">Orange Money</option><option value="mtn">MTN MoMo</option><option value="moov">Moov Money</option></select></label>\n   <p class="err" id="ne" role="alert"></p>')
sub(h,'</style>','.pay{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin:8px 0;padding:8px 10px;border-radius:10px;background:#fff4e0;color:#6b4100}.pay.ok{background:#e5f5ec;color:#0a5a32}\n</style>')
