/* Acomptes, soldes et accessoires */
let ready;
const n0 = (v) => Math.max(0, Math.round(Number(v)) || 0);
const txt = (s, n = 80) => String(s ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, n);
const CATS = ["Écouteurs", "Chargeurs", "Casques Bluetooth", "Câbles Type C", "Autres câbles", "Autres"];
const METHODS = ["especes", "wave", "orange", "mtn", "moov"];

function ensure(q) {
  return (ready = ready || (async () => {
    /* les anciens dossiers restent à false : leur comptage en caisse ne change pas */
    await q`alter table repairs add column if not exists pay_tracked boolean not null default false`;
    await q`alter table repairs alter column pay_tracked set default true`;
    await q`create table if not exists payments (id serial primary key,
      repair_id integer not null references repairs(id) on delete cascade, amount integer not null,
      method text not null default 'especes', by_name text, created_at timestamptz not null default now())`;
    await q`create table if not exists accessories (id serial primary key, name text not null,
      price integer not null, cost integer not null default 0, qty integer not null default 0)`;
    await q`create table if not exists acc_sales (id serial primary key, accessory_id integer,
      name text not null, qty integer not null, price integer not null, cost integer not null default 0,
      repair_id integer references repairs(id) on delete cascade, by_name text,
      created_at timestamptz not null default now())`;
    await q`alter table accessories add column if not exists category text not null default ''`;
    await q`alter table accessories add column if not exists last_sold_at timestamptz`;
    await q`alter table acc_sales add column if not exists method text`;
  })().catch((e) => { ready = null; throw e; }));
}

/* total dû, payé et reste d'une ou plusieurs réparations */
async function attach(q, rows) {
  await ensure(q);
  const ids = rows.map((r) => r.id);
  const p = await q`select repair_id, sum(amount)::int s from payments where repair_id = any(${ids}) group by repair_id`;
  const a = await q`select repair_id, sum(price * qty)::int s, string_agg(name || ' x' || qty, ', ') l from acc_sales where repair_id = any(${ids}) group by repair_id`;
  return rows.map((r) => {
    const paid = (p.find((x) => x.repair_id === r.id) || {}).s || 0;
    const acc = a.find((x) => x.repair_id === r.id) || {};
    const due = (r.price || 0) + (acc.s || 0);
    return { ...r, paid, acc: acc.s || 0, acc_list: acc.l || "", due, rest: Math.max(0, due - paid) };
  });
}

async function pay(q, id, amount, method, by) {
  await q`insert into payments (repair_id, amount, method, by_name)
    values (${id}, ${amount}, ${METHODS.includes(method) ? method : "especes"}, ${by || null})`;
}

/* actions de l'API admin ; renvoie [statut, réponse] */
async function handle(q, b, me, can, log) {
  await ensure(q);
  if (b.action === "pay_add") {
    const r = (await q`select * from repairs where id = ${Number(b.id) || 0}`)[0];
    if (!r || !r.pay_tracked || r.status === "annule") return [400, { ok: false, error: "invalid" }];
    const x = (await attach(q, [r]))[0], amount = n0(b.amount);
    if (!amount || (r.price != null && amount > x.rest)) return [400, { ok: false, error: "amount" }];
    const twin = await q`select 1 from payments where repair_id = ${r.id} and amount = ${amount} and created_at > now() - interval '10 seconds' limit 1`;
    if (twin.length) return [400, { ok: false, error: "wait" }];
    await pay(q, r.id, amount, b.method, me.name);
    await log("Paiement reçu", `${r.code} · ${amount} F`);
    return [200, { ok: true }];
  }
  if (b.action === "acc_list") {
    const rows = await q`select *, greatest(0, ceil(60 - extract(epoch from now() - coalesce(last_sold_at, now() - interval '1 hour'))))::int as wait from accessories order by name`;
    return [200, { ok: true, rows: can("cost") ? rows : rows.map((r) => ({ ...r, cost: null })) }];
  }
  if (b.action === "acc_save") {
    const name = txt(b.name), price = n0(b.price), qty = n0(b.qty);
    if (!name) return [400, { ok: false, error: "invalid" }];
    const cur = (await q`select * from accessories where lower(name) = lower(${name})`)[0];
    const cost = can("cost") && b.cost !== "" && b.cost != null ? n0(b.cost) : cur ? cur.cost : 0;
    const category = CATS.includes(b.category) ? b.category : cur ? cur.category : "";
    /* même nom = mise à jour du prix et ajout de la quantité reçue */
    if (cur) await q`update accessories set price = ${price}, cost = ${cost}, qty = qty + ${qty}, category = ${category} where id = ${cur.id}`;
    else await q`insert into accessories (name, price, cost, qty, category) values (${name}, ${price}, ${cost}, ${qty}, ${category})`;
    await log("Accessoire enregistré", `${name} · +${qty}`);
    return [200, { ok: true }];
  }
  if (b.action === "inv_apply") {
    /* la ligne n'est corrigée que si la quantité n'a pas changé depuis l'ouverture de l'inventaire */
    let done = 0, skipped = 0;
    for (const l of (Array.isArray(b.lines) ? b.lines : []).slice(0, 500)) {
      const id = Number(l.id) || 0, was = n0(l.expected), now = n0(l.counted), d = now - was;
      if (!d) continue;
      let name;
      if (l.kind === "part") {
        const r = (await q`update stock set qty = ${now}, updated_at = now() where id = ${id} and qty = ${was} returning *`)[0];
        if (r) {
          name = `${r.piece} ${r.brand} ${r.model}`;
          await q`insert into stock_moves (stock_id, delta, label, note) values (${r.id}, ${d}, ${name}, ${"Inventaire"})`;
        }
      } else {
        const r = (await q`update accessories set qty = ${now} where id = ${id} and qty = ${was} returning *`)[0];
        if (r) name = r.name;
      }
      if (!name) { skipped++; continue; }
      done++;
      await log("Correction d'inventaire", `${name} : ${was} → ${now}`);
    }
    return [200, { ok: true, done, skipped }];
  }
  if (b.action === "acc_sell") {
    const qty = n0(b.qty) || 1, code = txt(b.code, 20).toUpperCase();
    let repair = null;
    if (code) {
      repair = (await q`select id, pay_tracked, status from repairs where code = ${code}`)[0];
      if (!repair || !repair.pay_tracked || ["livre", "annule"].includes(repair.status)) return [400, { ok: false, error: "code" }];
    }
    const id = Number(b.id) || 0, free = !!b.free, method = METHODS.includes(b.method) ? b.method : "especes";
    /* une seule requête : retrait du stock + écriture de la vente, bloqués 60 s par article (double clic, deux appareils) */
    const a = (await q`with a as (
        update accessories set qty = qty - ${qty}, last_sold_at = now()
        where id = ${id} and qty >= ${qty} and (last_sold_at is null or last_sold_at <= now() - interval '60 seconds')
        returning *),
      s as (insert into acc_sales (accessory_id, name, qty, price, cost, repair_id, by_name, method)
        select id, name, ${qty}::int, case when ${free}::boolean then 0 else price end, cost,
          ${repair ? repair.id : null}::int, ${me.name}::text, ${method}::text from a)
      select * from a`)[0];
    if (!a) {
      const c = (await q`select qty from accessories where id = ${id}`)[0];
      return [400, { ok: false, error: c && c.qty >= qty ? "wait" : "stock" }];
    }
    await log(b.free ? "Accessoire offert" : "Accessoire vendu", `${a.name} x${qty}${code ? " · " + code : ""}`);
    return [200, { ok: true, left: a.qty }];
  }
  return [400, { ok: false, error: "action" }];
}
module.exports = { ensure, attach, pay, handle, n0 };
