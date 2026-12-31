const crypto = require("crypto");
const { logError, QC_ITEMS, WARRANTY_DAYS, QUALITIES, addDays, STATUSES, EMAIL_RE, PERMS, PERM_KEYS, cleanPerms, parsePerms, hashPw, checkPw, DUMMY_HASH, getSession, db, createRepair, sendMail, same, token, cleanSettings, getSettings, todayAbj, loginLocked, loginFailed, loginOk } = require("./_lib");
const paie = require("./_paie");
const { sendReport, sendMonthReport, periodData } = require("./_rapport");
const systeme = require("./_systeme");
const rupture = require("./_rupture");

const one = (s, n = 200) => String(s ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, n);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MSG = {
  recu: "Nous avons bien reçu votre téléphone.",
  diagnostic: "Notre technicien est en train de diagnostiquer la panne.",
  piece: "Nous attendons une pièce. Nous vous tenons informé.",
  cours: "Votre téléphone est en cours de réparation.",
  pret: "Votre téléphone est prêt : vous pouvez venir le récupérer pendant nos horaires d’ouverture.",
  livre: "Votre téléphone vous a été remis. Merci de votre confiance !",
  annule: "Votre demande a été annulée. Contactez-nous si vous avez une question.",
};
const msgOf = (st, hours) =>
  st === "pret" && hours ? `Votre téléphone est prêt : vous pouvez venir le récupérer de ${hours.hours_open} à ${hours.hours_close}.` : MSG[st] || "";
/* e-mail envoyé au client quand l'état change */
function statusMail(r, host, hours) {
  const label = STATUSES[r.status] || r.status;
  const device = [r.brand, r.model].filter(Boolean).join(" ") || "votre téléphone";
  const link = host ? `https://${host}/#suivi` : "";
  const price = r.price ? `Prix convenu : ${new Intl.NumberFormat("fr-FR").format(r.price)} F` + (r.paid ? ` · Déjà payé : ${fr(r.paid)} · Reste : ${fr(r.rest)}` : "") : "";
  const text = `Bonjour ${r.name || ""},\n\nÉtat de votre réparation ${r.code} (${device}) : ${label}.\n${msgOf(r.status, hours)}\n${price}\n\n${link ? "Suivre ma réparation : " + link + "\n" : ""}PM Services`;
  const html = `<div style="font-family:Arial,sans-serif;color:#0a1b3d;max-width:520px">
    <h2 style="color:#0a2a6b;margin:0 0 10px">Votre réparation ${esc(r.code)}</h2>
    <p>Bonjour ${esc(r.name || "")},</p>
    <p>${esc(device)} – état actuel : <b style="color:#1d4fbf">${esc(label)}</b></p>
    <p>${esc(msgOf(r.status, hours))}</p>${price ? `<p><b>${esc(price)}</b></p>` : ""}
    ${link ? `<p><a href="${esc(link)}" style="background:#0a2a6b;color:#fff;padding:10px 16px;border-radius:20px;text-decoration:none">Suivre ma réparation</a></p>` : ""}
    <p style="color:#4a6288">PM Services</p></div>`;
  return { to: r.email, subject: `PM Services – Réparation ${r.code} : ${label}`, text, html };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* envoi garanti : une 2e tentative si la première échoue */
async function sendTry(m) {
  let r = await sendMail(m);
  if (!r.ok) { await sleep(700); r = await sendMail(m); }
  return r;
}
const fr = (n) => (n == null ? "—" : new Intl.NumberFormat("fr-FR").format(n) + " F");
/* e-mail d'alerte au propriétaire (NOTIFY_TO) à chaque suppression ou modification d'une réparation */
async function alertOwner(title, changes, r, who) {
  if (who && who.role === "staff") changes = [...changes, `Effectué par : ${who.name} (compte ${who.username})`];
  const to = (process.env.NOTIFY_TO || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!to.length) return "none";
  const when = new Date().toLocaleString("fr-FR", { timeZone: "Africa/Abidjan" });
  const info = [
    ["Code", r.code],
    ["Client", `${r.name || "—"} · ${r.phone}`],
    ["Appareil", [r.brand, r.model].filter(Boolean).join(" ") || "—"],
    ["Réparation", r.piece || "—"],
    ["Prix client", fr(r.price)],
    ["Achat", fr(r.cost)],
    ["État", STATUSES[r.status] || r.status],
  ];
  const td = "padding:6px;border:1px solid #d4e0f2;font-size:13px";
  const html = `<div style="font-family:Arial,sans-serif;color:#0a1b3d;max-width:560px">
    <h2 style="color:#b00020;margin:0 0 4px">${esc(title)}</h2><p style="margin:0 0 12px;color:#4a6288">${esc(when)}</p>
    ${changes.length ? `<ul>${changes.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}
    <table style="border-collapse:collapse;width:100%">${info.map(([k, v]) => `<tr><td style="${td};background:#eef3fb;font-weight:bold;width:34%">${esc(k)}</td><td style="${td}">${esc(v)}</td></tr>`).join("")}</table></div>`;
  const text = `${title}\n${when}\n\n${changes.join("\n")}\n\n` + info.map(([k, v]) => `${k} : ${v}`).join("\n");
  return (await sendTry({ to, subject: `${title} – ${r.code}`, html, text })).ok ? "sent" : "failed";
}
/* alerte propriétaire pour la caisse (sortie supprimée) */
async function alertCash(title, o) {
  const to = (process.env.NOTIFY_TO || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!to.length) return "none";
  const when = new Date().toLocaleString("fr-FR", { timeZone: "Africa/Abidjan" });
  const made = new Date(o.created_at).toLocaleString("fr-FR", { timeZone: "Africa/Abidjan" });
  const html = `<div style="font-family:Arial,sans-serif;color:#0a1b3d;max-width:560px">
    <h2 style="color:#b00020;margin:0 0 4px">${esc(title)}</h2><p style="margin:0 0 12px;color:#4a6288">${esc(when)}</p>
    <p><b>Motif :</b> ${esc(o.reason)}<br><b>Montant :</b> ${esc(fr(o.amount))}<br><b>Enregistrée le :</b> ${esc(made)}</p></div>`;
  const text = `${title}\n${when}\n\nMotif : ${o.reason}\nMontant : ${fr(o.amount)}\nEnregistrée le : ${made}`;
  return (await sendTry({ to, subject: `${title} – ${fr(o.amount)}`, html, text })).ok ? "sent" : "failed";
}

/* ---- ajout automatique des modèles inconnus dans la base des prix ---- */
const STRIP = /^(?:(?:galaxy|samsung|tecno|infinix|itel|xiaomi|huawei|oppo|vivo|realme|honor|apple|google)\s+)+/;
const nk = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim().replace(STRIP, "").replace(/ /g, "");
function modelKeys(r) {
  const seg = String(r.label).split("/").map((x) => x.trim()).filter(Boolean);
  const pre = ((seg[0] || "").match(/^\D*/) || [""])[0];
  const keys = seg.map((x) => nk(/^\d/.test(x) ? pre + x : x));
  String(r.models || "").split(",").forEach((x) => { if (x.trim()) keys.push(nk(x)); });
  return keys;
}
async function autoPrices(q, brand, model, items) {
  const added = [], mk = nk(model);
  if (!brand || !mk) return added;
  const all = await q`select piece, brand, label, models from prices`;
  const known = all.find((r) => r.brand.toLowerCase() === brand.toLowerCase());
  const b = known ? known.brand : brand;
  for (const it of items) {
    if (!(it.sale > 0) || !it.piece || it.piece.toLowerCase() === "autre") continue;
    const covered = all.some((r) => r.piece.toLowerCase() === it.piece.toLowerCase() &&
      (r.brand.toLowerCase() === b.toLowerCase() || r.brand === "Autres Android") && modelKeys(r).includes(mk));
    if (covered) continue;
    const ins = await q`insert into prices (piece, brand, label, quality, price, models)
      values (${it.piece}, ${b}, ${model}, null, ${it.sale}, null) on conflict do nothing returning id`;
    if (ins.length) { added.push(it.piece); all.push({ piece: it.piece, brand: b, label: model, models: null }); }
  }
  return added;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false });
  }
  let b = req.body;
  if (typeof b === "string") {
    try { b = JSON.parse(b); } catch { b = {}; }
  }
  b = b || {};
  if (!process.env.ADMIN_PASSWORD || !process.env.DATABASE_URL) {
    return res.status(500).json({ ok: false, error: "config" });
  }

  const cookie = (v, age) => `pm_admin=${v}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${age}`;
  const meOf = (u) => ({ role: u.role, name: u.name, username: u.username, perms: u.perms, labels: PERMS });

  /* ---- mot de passe oublié (staff) : code à 6 chiffres envoyé par e-mail, valable 15 min ---- */
  if (b.action === "forgot") {
    const uname = String(b.username || "").trim().toLowerCase();
    try {
      const q = await db();
      const u = uname && uname !== "admin" ? (await q`select * from staff where username = ${uname}`)[0] : null;
      const recent = u && u.reset_exp && new Date(u.reset_exp).getTime() > Date.now() + 14 * 60000; /* un seul envoi par minute */
      if (u && u.active && u.email && !recent) {
        const code = String(crypto.randomInt(100000, 1000000));
        await q`update staff set reset_hash = ${hashPw(code)}, reset_exp = now() + interval '15 minutes', reset_tries = 0 where id = ${u.id}`;
        const text = `Bonjour ${u.name},\n\nVotre code pour créer un nouveau mot de passe PM Services : ${code}\nIl est valable 15 minutes.\n\nSi vous n'avez rien demandé, ignorez ce message : votre mot de passe actuel reste valable.`;
        const html = `<div style="font-family:Arial,sans-serif;color:#0a1b3d;max-width:480px"><h2 style="color:#0a2a6b">Nouveau mot de passe</h2><p>Bonjour ${esc(u.name)},</p><p>Votre code :</p><p style="font-size:28px;letter-spacing:6px;font-weight:bold;color:#0a2a6b">${code}</p><p>Il est valable 15 minutes.</p><p style="color:#4a6288">Si vous n'avez rien demandé, ignorez ce message : votre mot de passe actuel reste valable.</p></div>`;
        await sendMail({ to: u.email, subject: "PM Services – Code pour votre mot de passe", html, text });
      }
    } catch (e) { await logError("forgot error", e); }
    await sleep(700);
    return res.status(200).json({ ok: true }); /* même réponse dans tous les cas : on ne révèle pas si le compte existe */
  }
  if (b.action === "reset") {
    const uname = String(b.username || "").trim().toLowerCase();
    const np = String(b.new_password || "");
    if (np.length < 6 || np.length > 100) return res.status(400).json({ ok: false, error: "weak" });
    try {
      const q = await db();
      const u = uname && uname !== "admin" ? (await q`select * from staff where username = ${uname}`)[0] : null;
      const live = u && u.reset_hash && u.reset_exp && new Date(u.reset_exp) > new Date() && (u.reset_tries || 0) < 5;
      if (!live) { await sleep(900); return res.status(400).json({ ok: false, error: "code" }); }
      if (!checkPw(String(b.code || "").trim(), u.reset_hash)) {
        await q`update staff set reset_tries = reset_tries + 1 where id = ${u.id}`;
        await sleep(900);
        return res.status(400).json({ ok: false, error: "code" });
      }
      await q`update staff set pass_hash = ${hashPw(np)}, reset_hash = null, reset_exp = null, reset_tries = 0, fails = 0, locked_until = null where id = ${u.id}`;
      await q`insert into staff_log (actor_id, actor_name, action, detail) values (${u.id}, ${u.name}, 'Mot de passe réinitialisé par e-mail', null)`;
      return res.status(200).json({ ok: true });
    } catch (e) {
      await logError("reset error", e);
      return res.status(500).json({ ok: false, error: "db" });
    }
  }
  if (b.action === "login") {
    const uname = String(b.username || "").trim().toLowerCase();
    const pw = typeof b.password === "string" ? b.password : "";
    /* super admin : identifiant vide ou "admin" + mot de passe défini sur Vercel */
    if (!uname || uname === "admin") {
      try {
        const q = await db();
        if (await loginLocked(q, req)) {
          await sleep(600);
          return res.status(429).json({ ok: false, error: "locked" });
        }
        if (pw && same(pw, process.env.ADMIN_PASSWORD)) {
          await loginOk(q, req);
          res.setHeader("Set-Cookie", cookie(token("super", 0), 43200));
          return res.status(200).json({ ok: true, me: meOf({ role: "super", name: "Super admin", username: "admin", perms: PERM_KEYS }) });
        }
        await loginFailed(q, req);
      } catch (e) {
        await logError("login super error", e);
        return res.status(500).json({ ok: false, error: "db" });
      }
      await sleep(900);
      return res.status(401).json({ ok: false, error: "password" });
    }
    /* compte staff */
    try {
      const q = await db();
      const u = (await q`select * from staff where username = ${uname}`)[0];
      if (u && u.locked_until && new Date(u.locked_until) > new Date()) {
        await sleep(600);
        return res.status(429).json({ ok: false, error: "locked" });
      }
      const good = checkPw(pw, u ? u.pass_hash : DUMMY_HASH) && !!u;
      if (!good) {
        if (u) {
          const f = (u.fails || 0) + 1;
          if (f >= 5) await q`update staff set fails = 0, locked_until = now() + interval '10 minutes' where id = ${u.id}`;
          else await q`update staff set fails = ${f} where id = ${u.id}`;
        }
        await sleep(900);
        return res.status(401).json({ ok: false, error: "password" });
      }
      if (!u.active) return res.status(403).json({ ok: false, error: "disabled" });
      await q`update staff set fails = 0, locked_until = null, last_login = now() where id = ${u.id}`;
      await q`insert into staff_log (actor_id, actor_name, action, detail) values (${u.id}, ${u.name}, 'Connexion', null)`;
      res.setHeader("Set-Cookie", cookie(token("staff", u.id), 43200));
      return res.status(200).json({ ok: true, me: meOf({ role: "staff", name: u.name, username: u.username, perms: parsePerms(u.perms) }) });
    } catch (e) {
      await logError("login error", e);
      return res.status(500).json({ ok: false, error: "db" });
    }
  }
  if (b.action === "logout") {
    res.setHeader("Set-Cookie", cookie("", 0));
    return res.status(200).json({ ok: true });
  }

  try {
    const q = await db();
    const me = await getSession(req, q);
    if (!me) return res.status(401).json({ ok: false, error: "auth" });
    const isSuper = me.role === "super";
    const can = (...p) => isSuper || p.some((k) => me.perms.includes(k));
    const deny = () => res.status(403).json({ ok: false, error: "forbidden" });
    const logAct = async (action, detail) => {
      try { await q`insert into staff_log (actor_id, actor_name, action, detail) values (${me.id || null}, ${me.name}, ${action}, ${detail || null})`; }
      catch (e) { await logError("journal", e); }
    };
    /* qui a le droit de faire quoi */
    const NEED = {
      pay_add: ["create", "update"], acc_list: ["create", "stock", "cash", "cash_out", "accessories"], acc_sell: ["create", "stock", "cash", "cash_out", "accessories"], ruptures: ["create", "stock", "cash", "cash_out", "accessories"], acc_save: ["stock"], inv_apply: ["stock"],
      create: ["create"], delete: ["delete"], report_now: ["reports"], report_month: ["reports"],
      cash_summary: ["cash"], cash_add: ["cash_out"],
      price_list: ["prices", "create"], price_save: ["prices"], price_delete: ["prices"],
      stock_list: ["stock", "create"], stock_move: ["stock"], stock_delete: ["stock"],
      update: ["update", "edit_price", "cost"],
      visits_stats: ["stats"],
      compat_list: ["compat", "create", "update", "stock", "prices"], compat_save: ["prices"], compat_delete: ["prices"],
      settings_get: ["settings"], settings_save: ["settings"],
      banner_list: ["banners"], banner_save: ["banners"], banner_delete: ["banners"], banner_order: ["banners"],
    };
    /* réservé au super admin : équipe, suppression d'une sortie de caisse, garanties */
    const SUPER_ONLY = ["staff_list", "staff_save", "staff_password", "staff_delete", "staff_log", "cash_delete", "warranty_get", "warranty_save", "warranty_list", "error_list", "error_clear", "backup", "site_reset"];
    if (SUPER_ONLY.includes(b.action) && !isSuper) return deny();
    if (NEED[b.action] && !can(...NEED[b.action])) return deny();
    /* le staff sans la permission « cost » ne voit jamais les prix d'achat */
    const clean = (r) => {
      const { warranty_start, warranty_end, ...rest } = r;
      r = { ...rest, ws: warranty_start ? String(warranty_start instanceof Date ? warranty_start.toISOString() : warranty_start).slice(0, 10) : null, we: warranty_end ? String(warranty_end instanceof Date ? warranty_end.toISOString() : warranty_end).slice(0, 10) : null };
      if (can("cost")) return r;
      let items = r.items;
      try { const a = JSON.parse(r.items || "null"); if (Array.isArray(a)) items = JSON.stringify(a.map((i) => ({ ...i, cost: null }))); } catch {}
      return { ...r, cost: null, items };
    };

    await paie.ensure(q);
    if (["error_list", "error_clear", "backup", "site_reset"].includes(b.action)) {
      const [code, out] = await systeme.handle(q, req, b, logAct);
      return res.status(code).json(out);
    }
    if (["pay_add", "acc_list", "acc_save", "acc_sell", "inv_apply"].includes(b.action)) {
      const [code, out] = await paie.handle(q, b, me, can, logAct);
      if (code === 200 && b.action !== "acc_list") await rupture.alertNew(q);
      return res.status(code).json(out);
    }
    if (b.action === "ruptures") return res.status(200).json({ ok: true, rows: await rupture.list(q) });
    if (b.action === "me") return res.status(200).json({ ok: true, me: meOf(me) });
    if (b.action === "change_password") {
      if (isSuper) return res.status(400).json({ ok: false, error: "super" });
      const np = String(b.new_password || "");
      if (np.length < 6 || np.length > 100) return res.status(400).json({ ok: false, error: "weak" });
      const u = (await q`select pass_hash from staff where id = ${me.id}`)[0];
      if (!u || !checkPw(String(b.old_password || ""), u.pass_hash)) { await sleep(900); return res.status(401).json({ ok: false, error: "password" }); }
      await q`update staff set pass_hash = ${hashPw(np)} where id = ${me.id}`;
      await logAct("Mot de passe changé", null);
      return res.status(200).json({ ok: true });
    }
    if (b.action === "list") {
      let rows = await q`select * from repairs order by created_at desc limit 2000`;
      if (!can("archives")) rows = rows.filter((r) => r.status !== "livre" && r.status !== "annule");
      return res.status(200).json({ ok: true, rows: (await paie.attach(q, rows)).map(clean) });
    }
    if (b.action === "update") {
      const id = Number(b.id);
      const cur = (await q`select * from repairs where id = ${id}`)[0];
      if (!cur) return res.status(404).json({ ok: false, error: "notfound" });
      if (!can("archives") && (cur.status === "livre" || cur.status === "annule")) return deny();
      const status = can("update") && b.status !== undefined && STATUSES[b.status] ? b.status : cur.status;
      const price =
        !can("edit_price") || b.price === undefined ? cur.price
        : b.price === "" || b.price === null ? null
        : Math.max(0, Math.round(Number(b.price)) || 0);
      const cost =
        !can("cost") || b.cost === undefined ? cur.cost
        : b.cost === "" || b.cost === null ? null
        : Math.max(0, Math.round(Number(b.cost)) || 0);
      const note = !can("update") || b.note === undefined ? cur.note : String(b.note).slice(0, 1000);
      const quality = !can("update") || b.part_quality === undefined ? cur.part_quality
        : QUALITIES[b.part_quality] ? b.part_quality : null;
      /* pas de remise sans solde ; remboursement de l'acompte si annulation */
      const money = (await paie.attach(q, [{ ...cur, price }]))[0];
      const collect = status === "livre" && cur.status !== "livre" && cur.pay_tracked && money.rest > 0;
      if (collect && !b.collect && !(b.credit && isSuper)) return res.status(400).json({ ok: false, error: "balance" });
      /* « and status = ancien état » : deux clics ou deux appareils ne peuvent pas encaisser deux fois */
      const rows = await q`update repairs set status = ${status}, price = ${price}, cost = ${cost}, note = ${note}, part_quality = ${quality}, updated_at = now()
        where id = ${id} and status = ${cur.status} returning *`;
      if (!rows[0]) return res.status(409).json({ ok: false, error: "conflict" });
      if (collect) {
        if (b.collect) await paie.pay(q, id, money.rest, b.method, me.name);
        else await logAct("Remise à crédit", `${cur.code} · reste ${money.rest} F`);
      }
      if (status === "annule" && cur.status !== "annule" && b.refund && money.paid > 0) {
        await paie.pay(q, id, -money.paid, b.method, me.name);
        await logAct("Acompte remboursé", `${cur.code} · ${money.paid} F`);
      }
      if ((status === "annule") !== (cur.status === "annule")) {
        try { await systeme.syncStock(q, cur.code, status === "annule"); } catch (e) { await logError("stock retour", e); }
      }
      let row = rows[0];
      /* garantie automatique : au passage à « Livrée », si aucune garantie n'est déjà fixée */
      let warranty = "none";
      if (row.status === "livre" && cur.status !== "livre" && !cur.warranty_end) {
        if (WARRANTY_DAYS[row.part_quality]) {
          const start = todayAbj(), end = addDays(start, WARRANTY_DAYS[row.part_quality]);
          row = (await q`update repairs set warranty_start = ${start}::date, warranty_end = ${end}::date where id = ${id} returning *`)[0];
          warranty = "set";
          await logAct("Garantie automatique", `${row.code} · pièce ${QUALITIES[row.part_quality].toLowerCase()} · ${WARRANTY_DAYS[row.part_quality]} jours · du ${start} au ${end}`);
        } else warranty = "no_quality";
      }
      row = (await paie.attach(q, [row]))[0];
      if ((row.status === "annule") !== (cur.status === "annule")) await rupture.alertNew(q);
      let mail = "none";
      if (row.email && row.status !== cur.status) {
        const host = req.headers["x-forwarded-host"] || req.headers.host;
        mail = (await sendMail(statusMail(row, host, await getSettings(q)))).ok ? "sent" : "failed";
      }
      const changes = [];
      if (row.status !== cur.status) changes.push(`État : ${STATUSES[cur.status] || cur.status} → ${STATUSES[row.status] || row.status}`);
      if ((row.part_quality || "") !== (cur.part_quality || "")) changes.push(`Qualité de la pièce : ${QUALITIES[cur.part_quality] || "non précisée"} → ${QUALITIES[row.part_quality] || "non précisée"}`);
      if (row.price !== cur.price) changes.push(`Prix client : ${fr(cur.price)} → ${fr(row.price)}`);
      if (row.cost !== cur.cost) changes.push(`Achat : ${fr(cur.cost)} → ${fr(row.cost)}`);
      if ((row.note || "") !== (cur.note || "")) changes.push(`Note interne : « ${cur.note || ""} » → « ${row.note || ""} »`);
      const alert = changes.length ? await alertOwner("Réparation modifiée", changes, row, me) : "none";
      if (changes.length) await logAct("Réparation modifiée", `${row.code} : ${changes.join(" ; ")}`.slice(0, 400));
      return res.status(200).json({ ok: true, row: clean(row), mail, alert, warranty });
    }
    /* ---- contrôle qualité avant remise : chaque point est OK, sans objet (na) ou en échec (ko) ---- */
    if (b.action === "qc_save") {
      if (!can("update")) return deny();
      const id = Number(b.id);
      const cur = (await q`select id, code, status from repairs where id = ${id}`)[0];
      if (!cur) return res.status(404).json({ ok: false, error: "notfound" });
      const checks = {};
      for (const k of Object.keys(QC_ITEMS)) {
        const v = b.checks && b.checks[k];
        checks[k] = v === "ok" || v === "na" || v === "ko" ? v : "";
      }
      const note = one(b.note, 300);
      const done = Object.values(checks).every((v) => v === "ok" || v === "na");
      const ko = Object.keys(checks).filter((k) => checks[k] === "ko");
      const qc = JSON.stringify({ checks, note, by: me.name || "Admin", at: new Date().toISOString(), done });
      const row = (await paie.attach(q, await q`update repairs set qc = ${qc}, updated_at = now() where id = ${id} returning *`))[0];
      await logAct("Contrôle qualité", `${cur.code} · ${done ? "validé" : ko.length ? "ÉCHEC : " + ko.map((k) => QC_ITEMS[k]).join(", ") : "incomplet"}`.slice(0, 400));
      return res.status(200).json({ ok: true, row: clean(row), done });
    }
    if (b.action === "etat_get" || b.action === "etat_save") {
      if (!can("create") && !can("update")) return res.status(403).json({ ok: false });
      const id = Number(b.id);
      const r = Number.isInteger(id) && (await q`select code, status from repairs where id = ${id}`)[0];
      if (!r || (!can("archives") && ["livre", "annule"].includes(r.status))) return res.status(404).json({ ok: false });
      if (b.action === "etat_get") return res.status(200).json({ ok: true, photos: await q`select side, data from repair_photos where repair_id = ${id} order by id` });
      const etat = await require("./_etat").saveEtat(q, id, "atelier", b.etat, me.name || "Admin");
      await logAct("État à la réception", r.code);
      return res.status(200).json({ ok: true, etat });
    }
    if (b.action === "create") {
      const email = one(b.email, 120);
      const n0 = (v) => Math.max(0, Math.round(Number(v)) || 0);
      const items = (Array.isArray(b.items) ? b.items : []).slice(0, 10)
        .map((i) => ({ piece: one(i.piece, 60), sale: n0(i.sale), cost: can("cost") ? n0(i.cost) : 0 })).filter((i) => i.piece);
      const sale = items.reduce((s, i) => s + i.sale, 0), cost = items.reduce((s, i) => s + i.cost, 0);
      const d = { etat: b.etat, by: me.name || "Admin", kind: "atelier", source: "atelier", name: one(b.name, 80), phone: one(b.phone, 30), email: EMAIL_RE.test(email) ? email : "", brand: one(b.brand, 40),
        model: one(b.model, 80), piece: items.map((i) => i.piece).join(" + ").slice(0, 200), issue: one(b.issue, 800),
        part_quality: QUALITIES[b.part_quality] ? b.part_quality : null,
        price: items.length ? sale : null, cost: items.length && can("cost") ? cost : null, items: items.length ? JSON.stringify(items) : null };
      if (!d.phone || !d.model) return res.status(400).json({ ok: false, error: "invalid" });
      if (!b.etat || !Array.isArray(b.etat.checks) || !b.etat.checks.length) return res.status(400).json({ ok: false, error: "etat" });
      const code = await createRepair(d);
      const deposit = items.length ? Math.min(paie.n0(b.deposit), sale) : paie.n0(b.deposit);
      let depositError = false;
      if (deposit) {
        try {
          const { id } = (await q`select id from repairs where code = ${code}`)[0];
          await paie.pay(q, id, deposit, b.method, me.name);
        } catch (e) { depositError = true; await logError("acompte", e); } // le dossier existe : ne pas le faire créer deux fois
      }
      let added = [];
      try { added = await autoPrices(q, d.brand, d.model, items); } catch (e) { await logError("auto prix", e); }
      /* stock : chaque pièce réparée et disponible est retirée automatiquement (sauf si décochée) */
      const used = [];
      let stockError = false;
      try {
        const skip = new Set((Array.isArray(b.skip_stock) ? b.skip_stock : []).map(nk));
        const bare = (x) => x.replace(/^iphone/, "");
        const model = bare(nk(d.model));
        const stock = await q`select * from stock where qty > 0 and lower(brand) = lower(${d.brand}) order by id`;
        for (const it of items) {
          if (skip.has(nk(it.piece))) continue;
          const found = stock.find((s) => nk(s.piece) === nk(it.piece) && modelKeys({ label: s.model }).map(bare).includes(model));
          if (!found) continue;
          const r = (await q`update stock set qty = qty - 1, updated_at = now() where id = ${found.id} and qty > 0 returning *`)[0];
          if (!r) continue;
          used.push({ id: r.id, qty: r.qty, piece: r.piece });
          await q`insert into stock_moves (stock_id, delta, label, note) values (${r.id}, -1, ${r.piece + " " + r.brand + " " + r.model}, ${"Réparation " + code})`;
        }
      } catch (e) { stockError = true; await logError("stock use", e); }
      await rupture.alertNew(q);
      await logAct("Nouvelle réparation", `${code} · ${d.brand} ${d.model}`.slice(0, 200));
      return res.status(200).json({ ok: true, code, added, stock_used: used, stock_error: stockError, deposit_error: depositError });
    }
    if (b.action === "delete") {
      const id = Number(b.id);
      const cur = (await q`select * from repairs where id = ${id}`)[0];
      if (!cur) return res.status(404).json({ ok: false, error: "notfound" });
      await q`delete from repairs where id = ${id}`;
      if (cur.status !== "livre" && cur.status !== "annule") {
        try { await systeme.syncStock(q, cur.code, true); } catch (e) { await logError("stock retour", e); }
      }
      const alert = await alertOwner("Réparation SUPPRIMÉE", ["Cette réparation a été supprimée de l'espace atelier."], cur, me);
      await logAct("Réparation supprimée", `${cur.code} · ${cur.name || "client"}`);
      return res.status(200).json({ ok: true, alert });
    }
    if (b.action === "report_now") {
      const r = await sendReport();
      await logAct("Rapport du jour envoyé", null);
      return res.status(r.ok ? 200 : 502).json({ ok: r.ok, count: r.count, error: r.ok ? undefined : "mail_" + r.status });
    }
    if (b.action === "cash_summary") {
      const pub = (d) => ({ sales: d.sales, cost: d.cost, out: d.out, margin: d.margin, solde: d.solde, count: d.count, outs: d.outs, acc: d.accRows,
        rows: d.rows.map((r) => ({ code: r.code, name: r.name, brand: r.brand, model: r.model, piece: r.piece, price: r.price, cost: r.cost, status: r.status, created_at: r.created_at })) });
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || "")) ? String(b.date) : null;
      const day = await periodData("day", date);
      const month = await periodData("month", date);
      return res.status(200).json({ ok: true, date, day: pub(day), month: pub(month) });
    }
    if (b.action === "cash_add") {
      const amount = Math.round(Number(b.amount));
      const reason = one(b.reason, 120);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000 || !reason) return res.status(400).json({ ok: false, error: "invalid" });
      const row = (await q`insert into cash_out (amount, reason) values (${amount}, ${reason}) returning *`)[0];
      await logAct("Sortie de caisse", `${amount} F · ${reason}`);
      return res.status(200).json({ ok: true, row });
    }
    if (b.action === "cash_delete") {
      const id = Number(b.id);
      const cur = (await q`select * from cash_out where id = ${id}`)[0];
      if (!cur) return res.status(404).json({ ok: false, error: "notfound" });
      await q`delete from cash_out where id = ${id}`;
      const alert = await alertCash("Sortie de caisse SUPPRIMÉE", cur);
      await logAct("Sortie de caisse supprimée", `${cur.amount} F · ${cur.reason}`);
      return res.status(200).json({ ok: true, alert });
    }
    /* ---- garanties : seul l'admin les définit, à partir du code de la réparation ---- */
    const validDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s;
    if (b.action === "warranty_get") {
      const code = one(b.code, 20).toUpperCase();
      if (!/^PM-\d{6}$/.test(code)) return res.status(400).json({ ok: false, error: "code" });
      const r = (await q`select id, code, name, phone, brand, model, piece, status, to_char(warranty_start, 'YYYY-MM-DD') as ws, to_char(warranty_end, 'YYYY-MM-DD') as we from repairs where code = ${code}`)[0];
      if (!r) return res.status(404).json({ ok: false, error: "notfound" });
      return res.status(200).json({ ok: true, row: r });
    }
    if (b.action === "warranty_save") {
      const code = one(b.code, 20).toUpperCase();
      if (!/^PM-\d{6}$/.test(code)) return res.status(400).json({ ok: false, error: "code" });
      const cur = (await q`select id from repairs where code = ${code}`)[0];
      if (!cur) return res.status(404).json({ ok: false, error: "notfound" });
      if (b.clear) {
        await q`update repairs set warranty_start = null, warranty_end = null where id = ${cur.id}`;
        await logAct("Garantie retirée", code);
        return res.status(200).json({ ok: true });
      }
      const start = String(b.start || ""), end = String(b.end || "");
      if (!validDay(start) || !validDay(end)) return res.status(400).json({ ok: false, error: "dates" });
      if (end < start) return res.status(400).json({ ok: false, error: "order" });
      if (end > String(Number(start.slice(0, 4)) + 5) + start.slice(4)) return res.status(400).json({ ok: false, error: "toolong" });
      await q`update repairs set warranty_start = ${start}::date, warranty_end = ${end}::date where id = ${cur.id}`;
      await logAct("Garantie définie", `${code} · du ${start} au ${end}`);
      return res.status(200).json({ ok: true });
    }
    if (b.action === "warranty_list") {
      const rows = await q`select id, code, name, brand, model, piece, status, to_char(warranty_start, 'YYYY-MM-DD') as ws, to_char(warranty_end, 'YYYY-MM-DD') as we
        from repairs where warranty_end is not null order by warranty_end desc limit 500`;
      return res.status(200).json({ ok: true, rows });
    }
    if (b.action === "report_month") {
      const r = await sendMonthReport();
      await logAct("Rapport du mois envoyé", null);
      return res.status(r.ok ? 200 : 502).json({ ok: r.ok, count: r.count, error: r.ok ? undefined : "mail_" + r.status });
    }
    if (b.action === "price_list") {
      const rows = await q`select * from prices order by piece, brand, id`;
      return res.status(200).json({ ok: true, rows });
    }
    if (b.action === "price_save") {
      const p = { piece: one(b.piece, 40), brand: one(b.brand, 40), label: one(b.label, 120), quality: one(b.quality, 40) || null,
        models: String(b.models || "").trim().slice(0, 600) || null, price: Math.round(Number(b.price)) };
      if (!p.piece || !p.brand || !p.label || !Number.isFinite(p.price) || p.price < 0) {
        return res.status(400).json({ ok: false, error: "invalid" });
      }
      // prix minimum négociable (facultatif, interne) : vide = pas de limite
      const rawMin = b.min_price;
      p.min_price = rawMin === undefined || rawMin === null || String(rawMin).trim() === "" ? null : Math.round(Number(rawMin));
      if (p.min_price !== null && (!Number.isFinite(p.min_price) || p.min_price < 0)) {
        return res.status(400).json({ ok: false, error: "invalid" });
      }
      if (p.min_price !== null && p.min_price > p.price) {
        return res.status(400).json({ ok: false, error: "min_too_high" });
      }
      try {
        const id = Number(b.id);
        const rows = id
          ? await q`update prices set piece = ${p.piece}, brand = ${p.brand}, label = ${p.label}, quality = ${p.quality},
              price = ${p.price}, min_price = ${p.min_price}, models = ${p.models}, updated_at = now() where id = ${id} returning *`
          : await q`insert into prices (piece, brand, label, quality, price, min_price, models)
              values (${p.piece}, ${p.brand}, ${p.label}, ${p.quality}, ${p.price}, ${p.min_price}, ${p.models}) returning *`;
        if (!rows[0]) return res.status(404).json({ ok: false, error: "notfound" });
        await logAct("Prix enregistré", `${p.piece} ${p.label} : ${p.price} F` + (p.min_price !== null ? ` (minimum ${p.min_price} F)` : ""));
        return res.status(200).json({ ok: true, row: rows[0] });
      } catch (e) {
        if (e && e.code === "23505") return res.status(409).json({ ok: false, error: "exists" });
        throw e;
      }
    }
    if (b.action === "price_delete") {
      await q`delete from prices where id = ${Number(b.id)}`;
      await logAct("Prix supprimé", `id ${Number(b.id)}`);
      return res.status(200).json({ ok: true });
    }
    if (b.action === "stock_list") {
      const rows = await q`select * from stock order by piece, brand, model`;
      const moves = await q`select * from stock_moves order by id desc limit 40`;
      return res.status(200).json({ ok: true, rows, moves });
    }
    if (b.action === "stock_move") {
      const delta = Math.round(Number(b.delta));
      if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 999) return res.status(400).json({ ok: false, error: "invalid" });
      const note = one(b.note, 120) || (delta > 0 ? "Entrée" : "Sortie");
      let row;
      if (b.id) {
        const id = Number(b.id);
        row = (await q`update stock set qty = qty + ${delta}, updated_at = now() where id = ${id} and qty + ${delta} >= 0 returning *`)[0];
        if (!row) {
          const ex = (await q`select id from stock where id = ${id}`)[0];
          return res.status(ex ? 409 : 404).json({ ok: false, error: ex ? "insufficient" : "notfound" });
        }
      } else {
        const piece = one(b.piece, 40), brand = one(b.brand, 40), model = one(b.model, 80);
        if (!piece || !brand || !model || delta < 0) return res.status(400).json({ ok: false, error: "invalid" });
        row = (await q`insert into stock (piece, brand, model, qty) values (${piece}, ${brand}, ${model}, ${delta})
          on conflict (piece, lower(brand), lower(model)) do update set qty = stock.qty + excluded.qty, updated_at = now() returning *`)[0];
      }
      const move = (await q`insert into stock_moves (stock_id, delta, label, note) values (${row.id}, ${delta}, ${row.piece + " " + row.brand + " " + row.model}, ${note}) returning *`)[0];
      await logAct(delta > 0 ? "Entrée en stock" : "Sortie de stock", `${move.label} (${delta > 0 ? "+" : ""}${delta})`);
      await rupture.alertNew(q);
      return res.status(200).json({ ok: true, row, move });
    }
    if (b.action === "stock_delete") {
      await q`delete from stock where id = ${Number(b.id)}`;
      await logAct("Pièce supprimée du stock", `id ${Number(b.id)}`);
      return res.status(200).json({ ok: true });
    }
    /* ---------- compatibilité des écrans (liste du fournisseur) ---------- */
    if (b.action === "compat_list") {
      const rows = await q`select id, ref, brands, code, models, price, size, quality, updated_at from compat order by id`;
      return res.status(200).json({ ok: true, rows: rows.map((r) => ({ ...r, price: can("cost") && r.price != null ? Number(r.price) : null })) });
    }
    if (b.action === "compat_save") {
      const ref = one(b.ref, 40), brands = one(b.brands, 30).toUpperCase(), code = one(b.code, 30) || null;
      const size = one(b.size, 30) || null, quality = one(b.quality, 40) || "High Copy";
      const list = [...new Set(String(b.models || "").split(/[,\n]+/).map((x) => one(x, 80)).filter(Boolean))].slice(0, 150);
      const models = list.join(", ");
      if (!ref || !list.length || models.length > 4000) return res.status(400).json({ ok: false, error: "invalid" });
      let price = null;
      if (can("cost") && b.price !== "" && b.price != null) {
        price = Number(b.price);
        if (!Number.isFinite(price) || price < 0 || price > 10000) return res.status(400).json({ ok: false, error: "invalid" });
      }
      try {
        let row;
        if (b.id) {
          const id = Number(b.id);
          row = can("cost")
            ? (await q`update compat set ref = ${ref}, brands = ${brands}, code = ${code}, models = ${models}, price = ${price}, size = ${size}, quality = ${quality}, updated_at = now() where id = ${id} returning *`)[0]
            : (await q`update compat set ref = ${ref}, brands = ${brands}, code = ${code}, models = ${models}, size = ${size}, quality = ${quality}, updated_at = now() where id = ${id} returning *`)[0];
          if (!row) return res.status(404).json({ ok: false, error: "notfound" });
        } else {
          row = (await q`insert into compat (ref, brands, code, models, price, size, quality) values (${ref}, ${brands}, ${code}, ${models}, ${price}, ${size}, ${quality}) returning *`)[0];
        }
        await logAct(b.id ? "Compatibilité écran modifiée" : "Compatibilité écran ajoutée", ref);
        return res.status(200).json({ ok: true, row: { ...row, price: can("cost") && row.price != null ? Number(row.price) : null } });
      } catch (e) {
        if (e && e.code === "23505") return res.status(409).json({ ok: false, error: "exists" });
        throw e;
      }
    }
    if (b.action === "compat_delete") {
      const r = (await q`delete from compat where id = ${Number(b.id)} returning ref`)[0];
      if (!r) return res.status(404).json({ ok: false, error: "notfound" });
      await logAct("Compatibilité écran supprimée", r.ref);
      return res.status(200).json({ ok: true });
    }
    /* ---------- compteur de visites du site ---------- */
    if (b.action === "visits_stats") {
      const shift = (s, n) => { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
      const t = todayAbj(), y = shift(t, -1), d7 = shift(t, -6), d30 = shift(t, -29);
      const tot = (await q`select count(*) filter (where new_visit)::int as v, count(*)::int as p, count(distinct visitor)::int as u, min(created_at) as since from visits`)[0];
      const uq = (await q`select count(distinct visitor) filter (where day >= ${d7}::date)::int as u7, count(distinct visitor) filter (where day >= ${d30}::date)::int as u30,
        count(distinct visitor) filter (where day = ${t}::date)::int as u0, count(distinct visitor) filter (where day = ${y}::date)::int as u1 from visits where day >= ${d30}::date`)[0];
      const rows = await q`select day::text as d, count(*) filter (where new_visit)::int as v, count(*)::int as p, count(distinct visitor)::int as u
        from visits where day >= ${d30}::date group by day`;
      const by = Object.fromEntries(rows.map((r) => [r.d, r]));
      const series = [];
      for (let i = 0; i < 30; i++) { const d = shift(d30, i); series.push({ d, v: by[d]?.v || 0, u: by[d]?.u || 0, p: by[d]?.p || 0 }); }
      const sum = (from, k) => series.filter((x) => x.d >= from).reduce((a, x) => a + x[k], 0);
      const win = (from, u) => ({ v: sum(from, "v"), p: sum(from, "p"), u });
      const sources = await q`select source as name, count(*)::int as n from visits where new_visit and day >= ${d30}::date group by source order by n desc limit 8`;
      const devices = await q`select device as name, count(*)::int as n from visits where new_visit and day >= ${d30}::date group by device order by n desc`;
      return res.status(200).json({
        ok: true, since: tot.since, series, sources, devices,
        k: { today: win(t, uq.u0), yesterday: win(y, uq.u1), d7: win(d7, uq.u7), d30: win(d30, uq.u30), total: { v: tot.v, p: tot.p, u: tot.u } },
      });
    }
    /* ---------- réglages du site : promo, annonce, horaires… ---------- */
    if (b.action === "settings_get") {
      return res.status(200).json({ ok: true, s: await getSettings(q) });
    }
    if (b.action === "settings_save") {
      const old = await getSettings(q);
      const s = cleanSettings(b.s);
      await q`insert into settings (key, value, updated_at) values ('site', ${JSON.stringify(s)}, now())
        on conflict (key) do update set value = excluded.value, updated_at = now()`;
      const ch = [];
      if (JSON.stringify(old.promo) !== JSON.stringify(s.promo)) ch.push(s.promo.active ? `promo -${s.promo.pct} %` : "promo arrêtée");
      if (JSON.stringify(old.announce) !== JSON.stringify(s.announce)) ch.push(s.announce.active ? "annonce affichée" : "annonce masquée");
      if (old.hours_open !== s.hours_open || old.hours_close !== s.hours_close) ch.push("horaires");
      if (old.whatsapp !== s.whatsapp) ch.push("WhatsApp");
      if (old.delivery_fee !== s.delivery_fee) ch.push("frais de déplacement");
      if (old.screen_offer !== s.screen_offer || old.facebook !== s.facebook) ch.push("textes");
      await logAct("Réglages du site modifiés", ch.join(", ") || "aucun changement");
      return res.status(200).json({ ok: true, s });
    }
    /* ---------- bannières publicitaires ---------- */
    const okLink = (v) => { v = String(v || "").trim(); return /^#[a-z0-9-]{1,30}$/.test(v) || /^https:\/\/[^\s]{4,300}$/.test(v) ? v : ""; };
    const okDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : null);
    if (b.action === "banner_list") {
      const rows = await q`select id, alt, link, mime, active, pos, starts, ends, updated_at from banners order by pos, id`;
      return res.status(200).json({ ok: true, rows });
    }
    if (b.action === "banner_save") {
      const alt = one(b.alt, 200), link = okLink(b.link), active = b.active !== false, starts = okDate(b.starts), ends = okDate(b.ends);
      let mime = null, data = null;
      if (b.image) {
        const m = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.image));
        if (!m || m[2].length > 2200000) return res.status(400).json({ ok: false, error: "image" });
        mime = m[1]; data = m[2];
      }
      if (b.id) {
        const id = Number(b.id);
        const r = data
          ? await q`update banners set alt = ${alt}, link = ${link}, active = ${active}, starts = ${starts}, ends = ${ends}, mime = ${mime}, data = ${data}, updated_at = now() where id = ${id} returning id`
          : await q`update banners set alt = ${alt}, link = ${link}, active = ${active}, starts = ${starts}, ends = ${ends}, updated_at = now() where id = ${id} returning id`;
        if (!r[0]) return res.status(404).json({ ok: false, error: "notfound" });
        await logAct("Bannière modifiée", alt || `n° ${id}`);
        return res.status(200).json({ ok: true, id });
      }
      if (!data) return res.status(400).json({ ok: false, error: "image" });
      const pos = Number((await q`select coalesce(max(pos), 0) + 1 as p from banners`)[0].p);
      const r = (await q`insert into banners (alt, link, mime, data, active, pos, starts, ends) values (${alt}, ${link}, ${mime}, ${data}, ${active}, ${pos}, ${starts}, ${ends}) returning id`)[0];
      await logAct("Bannière ajoutée", alt || `n° ${r.id}`);
      return res.status(200).json({ ok: true, id: r.id });
    }
    if (b.action === "banner_order") {
      const ids = (Array.isArray(b.ids) ? b.ids : []).map(Number).filter(Number.isInteger).slice(0, 50);
      for (let i = 0; i < ids.length; i++) await q`update banners set pos = ${i + 1} where id = ${ids[i]}`;
      return res.status(200).json({ ok: true });
    }
    if (b.action === "banner_delete") {
      const r = (await q`delete from banners where id = ${Number(b.id)} returning alt, id`)[0];
      if (!r) return res.status(404).json({ ok: false, error: "notfound" });
      await logAct("Bannière supprimée", r.alt || `n° ${r.id}`);
      return res.status(200).json({ ok: true });
    }

    /* ---------- gestion de l'équipe (super admin seulement) ---------- */
    if (b.action === "staff_list") {
      const rows = await q`select id, username, name, email, perms, active, last_login, created_at from staff order by active desc, name`;
      return res.status(200).json({ ok: true, labels: PERMS, rows: rows.map((u) => ({ ...u, perms: parsePerms(u.perms) })) });
    }
    if (b.action === "staff_save") {
      const name = one(b.name, 60), perms = JSON.stringify(cleanPerms(b.perms)), active = b.active !== false;
      const em = one(b.email, 120).toLowerCase();
      if (em && !EMAIL_RE.test(em)) return res.status(400).json({ ok: false, error: "email" });
      const email = em || null;
      if (!name) return res.status(400).json({ ok: false, error: "invalid" });
      if (b.id) {
        const id = Number(b.id);
        const r = (await q`update staff set name = ${name}, perms = ${perms}, active = ${active}, email = ${email} where id = ${id} returning id, username`)[0];
        if (!r) return res.status(404).json({ ok: false, error: "notfound" });
        await logAct("Compte staff modifié", `${r.username} : ${active ? "actif" : "désactivé"}, ${cleanPerms(b.perms).length} autorisation(s)`);
        return res.status(200).json({ ok: true });
      }
      const username = String(b.username || "").trim().toLowerCase();
      const pw = String(b.password || "");
      if (!/^[a-z0-9._-]{3,30}$/.test(username) || username === "admin") return res.status(400).json({ ok: false, error: "username" });
      if (pw.length < 6 || pw.length > 100) return res.status(400).json({ ok: false, error: "weak" });
      try {
        await q`insert into staff (username, name, pass_hash, perms, active, email) values (${username}, ${name}, ${hashPw(pw)}, ${perms}, ${active}, ${email})`;
      } catch (e) {
        if (e && e.code === "23505") return res.status(409).json({ ok: false, error: "exists" });
        throw e;
      }
      await logAct("Compte staff créé", `${username} (${name})`);
      return res.status(200).json({ ok: true });
    }
    if (b.action === "staff_password") {
      const pw = String(b.password || "");
      if (pw.length < 6 || pw.length > 100) return res.status(400).json({ ok: false, error: "weak" });
      const r = (await q`update staff set pass_hash = ${hashPw(pw)}, fails = 0, locked_until = null where id = ${Number(b.id)} returning username`)[0];
      if (!r) return res.status(404).json({ ok: false, error: "notfound" });
      await logAct("Mot de passe staff réinitialisé", r.username);
      return res.status(200).json({ ok: true });
    }
    if (b.action === "staff_delete") {
      const r = (await q`delete from staff where id = ${Number(b.id)} returning username`)[0];
      if (!r) return res.status(404).json({ ok: false, error: "notfound" });
      await logAct("Compte staff supprimé", r.username);
      return res.status(200).json({ ok: true });
    }
    if (b.action === "staff_log") {
      const rows = await q`select * from staff_log order by id desc limit 120`;
      return res.status(200).json({ ok: true, rows });
    }
    return res.status(400).json({ ok: false, error: "action" });
  } catch (e) {
    await logError("admin error", e);
    return res.status(500).json({ ok: false, error: "db" });
  }
};
