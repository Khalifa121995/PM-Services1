/* Système (super admin) : journal des erreurs, sauvegarde, réinitialisation ; retour de stock. */
const { cleanSettings, same, loginLocked, loginFailed } = require("./_lib");

/* annulation / suppression : les pièces retirées automatiquement reviennent au stock (et repartent si on rouvre) */
async function syncStock(q, code, cancelled) {
  const out = "Réparation " + code, back = "Retour " + code;
  const moves = await q`select stock_id, max(label) as label, sum(delta)::int as net,
    coalesce(sum(-delta) filter (where note = ${out}), 0)::int as used
    from stock_moves where note in (${out}, ${back}) group by stock_id`;
  for (const m of moves) {
    const delta = cancelled ? -Math.min(m.net, 0) : m.net === 0 && m.used > 0 ? -1 : 0;
    if (!delta) continue;
    const r = await q`update stock set qty = qty + ${delta}, updated_at = now() where id = ${m.stock_id} and qty + ${delta} >= 0 returning id`;
    if (r.length) await q`insert into stock_moves (stock_id, delta, label, note) values (${m.stock_id}, ${delta}, ${m.label}, ${cancelled ? back : out})`;
  }
}

async function backup(q) {
  return {
    date: new Date().toISOString(),
    repairs: await q`select * from repairs order by id`,
    payments: await q`select * from payments order by id`,
    acc_sales: await q`select * from acc_sales order by id`,
    cash_out: await q`select * from cash_out order by id`,
    stock: await q`select * from stock order by id`,
    stock_moves: await q`select * from stock_moves order by id`,
    accessories: await q`select * from accessories order by id`,
    prices: await q`select * from prices order by id`,
    compat: await q`select * from compat order by id`,
    settings: await q`select * from settings`,
    visits: (await q`select count(*)::int as n from visits`)[0].n,
  };
}

async function handle(q, req, b, log) {
  if (b.action === "error_list") return [200, { ok: true, rows: await q`select * from error_log order by last_seen desc limit 100` }];
  if (b.action === "error_clear") {
    await q`delete from error_log`;
    return [200, { ok: true }];
  }
  if (b.action === "backup") return [200, { ok: true, data: await backup(q) }];

  /* réinitialisation : mot de passe admin + mot de confirmation obligatoires */
  if (await loginLocked(q, req)) return [429, { ok: false, error: "locked" }];
  if (typeof b.password !== "string" || !same(b.password, process.env.ADMIN_PASSWORD)) {
    await loginFailed(q, req);
    return [400, { ok: false, error: "password" }];
  }
  if (b.confirm !== "REINITIALISER") return [400, { ok: false, error: "confirm" }];
  const has = (k) => Array.isArray(b.scopes) && b.scopes.includes(k);
  const jobs = [], done = [];
  if (has("reglages")) {
    const s = JSON.stringify(cleanSettings({ promo: { active: false } })); // réglages d'origine, promotion arrêtée
    jobs.push(q`insert into settings (key, value, updated_at) values ('site', ${s}, now()) on conflict (key) do update set value = excluded.value, updated_at = now()`);
    done.push("réglages");
  }
  if (has("bannieres")) { jobs.push(q`delete from banners`); done.push("bannières"); }
  if (has("visites")) { jobs.push(q`delete from visits`); done.push("visites"); }
  if (has("erreurs")) { jobs.push(q`delete from error_log`); done.push("journal des erreurs"); }
  if (has("activite")) {
    /* dossiers et caisse ; le stock, les prix, les accessoires et les comptes sont conservés */
    jobs.push(q`delete from acc_sales`, q`delete from payments`, q`delete from repair_photos`, q`delete from repairs`, q`delete from cash_out`, q`delete from stock_moves`);
    done.push("réparations et caisse");
  }
  if (!jobs.length) return [400, { ok: false, error: "invalid" }];
  await q.transaction(jobs); // tout ou rien
  await log("RÉINITIALISATION", done.join(", "));
  return [200, { ok: true, done }];
}

module.exports = { handle, syncStock };
