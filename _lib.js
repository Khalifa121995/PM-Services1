const crypto = require("crypto");
const { neon } = require("@neondatabase/serverless");
const SEED = require("./_seed");
const COMPAT = require("./_compat_seed");

/* garantie automatique à la remise du téléphone : pièce originale 7 jours, copie 3 jours */
const WARRANTY_DAYS = { original: 7, copie: 3 };
const QC_ITEMS = {
  power: "Allume et démarre normalement", screen: "Affichage net (pas de tache ni de ligne)", touch: "Tactile réactif sur tout l’écran",
  charge: "Charge correctement", cam: "Caméras avant et arrière", audio: "Haut-parleur, écouteur et micro",
  btn: "Boutons (volume, power)", net: "Réseau, Wi-Fi et Bluetooth", bio: "Face ID / empreinte",
  sens: "Capteur de proximité et rotation auto", part: "Pièce posée conforme à la qualité annoncée", clean: "Téléphone nettoyé, aucune nouvelle rayure",
};
const QUALITIES = { original: "Originale", copie: "Copie" };
const addDays = (day, n) => new Date(new Date(day + "T00:00:00Z").getTime() + n * 86400000).toISOString().slice(0, 10);

const STATUSES = {
  recu: "Reçue",
  diagnostic: "En diagnostic",
  piece: "En attente de pièce",
  cours: "En réparation",
  pret: "Prête à récupérer",
  livre: "Livrée",
  annule: "Annulée",
};

let sqlFn = null;
let ready = null;

async function db() {
  if (!process.env.DATABASE_URL) throw new Error("no_db");
  sqlFn = sqlFn || neon(process.env.DATABASE_URL);
  const q = sqlFn;
  ready =
    ready ||
    (async () => {
      const had = (await q`select to_regclass('public.prices') as t`)[0].t;
      await q`create table if not exists repairs (
        id serial primary key,
        code text unique not null,
        kind text not null default 'atelier',
        name text, phone text not null, email text,
        brand text, model text, piece text, issue text,
        city text, address text, slot text,
        lat double precision, lng double precision,
        status text not null default 'recu',
        price integer, note text,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )`;
      await q`alter table repairs add column if not exists email text`;
      await q`alter table repairs add column if not exists cost integer`;
      await q`alter table repairs add column if not exists items text`;
      await q`alter table repairs add column if not exists source text`;
      await q`alter table repairs add column if not exists warranty_start date`;
      await q`alter table repairs add column if not exists warranty_end date`;
      await q`alter table repairs add column if not exists part_quality text`;
      await q`alter table repairs add column if not exists qc text`;
      await q`alter table repairs add column if not exists etat_client text`;
      await q`alter table repairs add column if not exists etat_atelier text`;
      await q`create table if not exists repair_photos (id serial primary key, repair_id integer not null references repairs(id) on delete cascade, side text not null, data text not null)`;
      // anciens dossiers : à domicile => commandé en ligne ; avec détail des pièces => saisi à l'atelier
      await q`update repairs set source = 'en_ligne' where source is null and kind = 'domicile'`;
      await q`update repairs set source = 'atelier' where source is null and items is not null`;
      await q`create table if not exists cash_out (
        id serial primary key,
        amount integer not null,
        reason text not null,
        created_at timestamptz not null default now()
      )`;
      await q`create table if not exists prices (
        id serial primary key,
        piece text not null, brand text not null, label text not null,
        quality text, price integer not null, models text,
        updated_at timestamptz not null default now()
      )`;
      await q`create unique index if not exists prices_u on prices (piece, brand, label, (coalesce(quality, '')))`;
      // prix minimum négociable : interne, jamais renvoyé par /api/prix
      await q`alter table prices add column if not exists min_price integer`;
      await q`create table if not exists stock (
        id serial primary key,
        piece text not null, brand text not null, model text not null,
        qty integer not null default 0,
        updated_at timestamptz not null default now()
      )`;
      await q`create unique index if not exists stock_u on stock (piece, lower(brand), lower(model))`;
      await q`create table if not exists stock_moves (
        id serial primary key,
        stock_id integer, delta integer not null, label text not null, note text,
        created_at timestamptz not null default now()
      )`;
      await q`create table if not exists staff (
        id serial primary key,
        username text unique not null,
        name text not null,
        pass_hash text not null,
        perms text not null default '[]',
        active boolean not null default true,
        fails integer not null default 0,
        locked_until timestamptz,
        last_login timestamptz,
        created_at timestamptz not null default now()
      )`;
      await q`alter table staff add column if not exists email text`;
      await q`alter table staff add column if not exists reset_hash text`;
      await q`alter table staff add column if not exists reset_exp timestamptz`;
      await q`alter table staff add column if not exists reset_tries integer not null default 0`;
      await q`create table if not exists staff_log (
        id serial primary key,
        actor_id integer, actor_name text not null,
        action text not null, detail text,
        created_at timestamptz not null default now()
      )`;
      await q`create table if not exists banners (
        id serial primary key,
        alt text not null default '',
        link text not null default '',
        mime text not null,
        data text not null,
        active boolean not null default true,
        pos integer not null default 0,
        starts date, ends date,
        updated_at timestamptz not null default now()
      )`;
      await q`create table if not exists login_fails (
        k text primary key,
        fails integer not null default 0,
        locked_until timestamptz,
        updated_at timestamptz not null default now()
      )`;
      await q`create table if not exists settings (
        key text primary key,
        value text not null,
        updated_at timestamptz not null default now()
      )`;
      await q`create table if not exists visits (
        id bigserial primary key,
        day date not null,
        visitor text,
        device text,
        source text,
        new_visit boolean not null default false,
        created_at timestamptz not null default now()
      )`;
      await q`create index if not exists visits_day on visits (day)`;
      await q`create table if not exists error_log (
        k text primary key, origin text not null, message text not null, detail text,
        count integer not null default 1,
        first_seen timestamptz not null default now(), last_seen timestamptz not null default now()
      )`;
      const hadCompat = (await q`select to_regclass('public.compat') as t`)[0].t;
      await q`create table if not exists compat (
        id serial primary key,
        ref text not null,
        brands text not null default '',
        code text,
        models text not null,
        price numeric(8,2),
        size text,
        quality text not null default 'High Copy',
        updated_at timestamptz not null default now()
      )`;
      await q`create unique index if not exists compat_ref on compat (lower(ref))`;
      if (!hadCompat) {
        // première installation : on charge la liste du fournisseur (facture proforma du 23/09/2025)
        await q.transaction(
          COMPAT.map((r) => q`insert into compat (ref, brands, code, models, price, size, quality)
            values (${r.ref}, ${r.brands}, ${r.code}, ${r.models}, ${r.price}, ${r.size}, ${r.quality}) on conflict do nothing`)
        );
      }
      if (!had) {
        // première installation : on charge la liste de prix de départ
        await q.transaction(
          SEED.map((r) => q`insert into prices (piece, brand, label, quality, price, models)
            values (${r.piece}, ${r.brand}, ${r.label}, ${r.quality}, ${r.price}, ${r.models}) on conflict do nothing`)
        );
      }
    })().catch((e) => {
      ready = null;
      throw e;
    });
  await ready;
  return q;
}

async function createRepair(d) {
  const q = await db();
  for (let i = 0; i < 6; i++) {
    const code = "PM-" + crypto.randomInt(100000, 1000000);
    try {
      await q`insert into repairs (code, kind, source, name, phone, email, brand, model, piece, issue, city, address, slot, lat, lng, price, cost, items, part_quality)
        values (${code}, ${d.kind || "atelier"}, ${d.source || "atelier"}, ${d.name || null}, ${d.phone}, ${d.email || null}, ${d.brand || null}, ${d.model || null},
        ${d.piece || null}, ${d.issue || null}, ${d.city || null}, ${d.address || null}, ${d.slot || null},
        ${d.lat ?? null}, ${d.lng ?? null}, ${d.price ?? null}, ${d.cost ?? null}, ${d.items ?? null}, ${d.part_quality ?? null})`;
      try {
        const { id } = (await q`select id from repairs where code = ${code}`)[0];
        await require("./_etat").saveEtat(q, id, d.source === "en_ligne" ? "client" : "atelier", d.etat, d.by || "Client");
      } catch (e) { console.error("etat", e && e.message); }
      return code;
    } catch (e) {
      if (e && e.code === "23505") continue;
      throw e;
    }
  }
  throw new Error("code_conflict");
}

/* ---- permissions des comptes staff (le super admin les accorde une par une) ---- */
const PERMS = {
  create: "Enregistrer une nouvelle réparation",
  update: "Changer l’état d’une réparation et écrire des notes",
  edit_price: "Modifier le prix client d’une réparation",
  cost: "Voir et modifier les prix d’achat et les marges",
  archives: "Voir les archives (réparations livrées ou annulées)",
  delete: "Supprimer une réparation",
  prices: "Voir et modifier la liste des prix",
  stock: "Gérer le stock de l’atelier",
  cash: "Voir la caisse (ventes, marge, solde du jour et du mois)",
  cash_out: "Faire des sorties de caisse (autorisation donnée par l’admin)",
  reports: "Envoyer les rapports par e-mail",
  accessories: "Vendre des accessoires (caisse)",
  banners: "Gérer les bannières publicitaires du site",
  compat: "Vérifier la compatibilité des écrans (liste du fournisseur)",
  stats: "Voir les statistiques de visites du site",
  settings: "Régler le site : promotion, annonce, horaires, WhatsApp, frais de déplacement",
};
const PERM_KEYS = Object.keys(PERMS);
const cleanPerms = (a) => PERM_KEYS.filter((k) => Array.isArray(a) && a.includes(k));
const parsePerms = (t) => {
  try { return cleanPerms(JSON.parse(t || "[]")); } catch { return []; }
};

/* ---- mots de passe du staff : scrypt + sel ---- */
const hashPw = (pw) => {
  const salt = crypto.randomBytes(16).toString("hex");
  return "scrypt$" + salt + "$" + crypto.scryptSync(String(pw), salt, 32).toString("hex");
};
const checkPw = (pw, stored) => {
  const [alg, salt, hex] = String(stored || "").split("$");
  if (alg !== "scrypt" || !salt || !hex) return false;
  const a = crypto.scryptSync(String(pw), salt, 32);
  const b = Buffer.from(hex, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const DUMMY_HASH = hashPw("dummy-pour-egaliser-le-temps");

/* ---- session : cookie signé, valable 12 h.
   Super admin = mot de passe ADMIN_PASSWORD (Vercel). Staff = compte en base ; ses droits sont relus en base à chaque requête. ---- */
const key = () =>
  crypto.createHash("sha256").update("pm|" + (process.env.ADMIN_PASSWORD || "") + "|" + (process.env.DATABASE_URL || "")).digest();
const mac = (v) => crypto.createHmac("sha256", key()).update(v).digest("hex");
const h256 = (s) => crypto.createHash("sha256").update(String(s)).digest();
const same = (a, b) => crypto.timingSafeEqual(h256(a), h256(b));
const token = (role = "super", id = 0) => {
  const body = Buffer.from(JSON.stringify({ r: role, id, exp: Date.now() + 12 * 3600 * 1000 })).toString("base64url");
  return "v2." + body + "." + mac(body);
};
const readCookie = (req) => {
  const m = /(?:^|;\s*)pm_admin=([^;]+)/.exec(req.headers.cookie || "");
  if (!m) return null;
  const [v, body, sig] = m[1].split(".");
  if (v !== "v2" || !body || !sig || !same(sig, mac(body))) return null;
  try {
    const d = JSON.parse(Buffer.from(body, "base64url").toString());
    return d && Number(d.exp) > Date.now() ? d : null;
  } catch { return null; }
};
/* retourne { role: "super"|"staff", id, name, username, perms } ou null */
async function getSession(req, q) {
  if (!process.env.ADMIN_PASSWORD) return null;
  const c = readCookie(req);
  if (!c) return null;
  if (c.r === "super") return { role: "super", id: 0, name: "Super admin", username: "admin", perms: PERM_KEYS.slice() };
  if (c.r === "staff") {
    const u = (await q`select id, username, name, perms, active from staff where id = ${Number(c.id)}`)[0];
    if (!u || !u.active) return null;
    return { role: "staff", id: u.id, name: u.name, username: u.username, perms: parsePerms(u.perms) };
  }
  return null;
}
const isAdmin = (req) => !!readCookie(req);

/* ---- réglages du site (modifiables dans /admin > Réglages, sans toucher au code) ---- */
const SET_DEFAULTS = {
  promo: { active: true, pct: 20, step: 500, pieces: ["Écran"], starts: "", ends: "", text: "" },
  announce: { active: false, text: "", link: "" },
  hours_open: "9h00",
  hours_close: "19h30",
  whatsapp: "2250501903535",
  delivery_fee: 1000,
  screen_offer: "Montage gratuit. Anti-choc et écouteurs offerts pour tout remplacement d’écran.",
  facebook: "https://www.facebook.com/profile.php?id=61594506811905",
};
const line = (v, n) => String(v ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, n);
const intIn = (v, min, max, dflt) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x >= min && x <= max ? x : dflt; };
const dateOk = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : "");
/* nettoie n'importe quelle entrée : le résultat est toujours complet et valide */
function cleanSettings(x) {
  x = x && typeof x === "object" ? x : {};
  const D = SET_DEFAULTS, p = x.promo && typeof x.promo === "object" ? x.promo : {}, a = x.announce && typeof x.announce === "object" ? x.announce : {};
  const pieces = Array.isArray(p.pieces) ? [...new Set(p.pieces.map((v) => line(v, 40)).filter(Boolean))].slice(0, 12) : D.promo.pieces;
  const link = line(a.link, 300);
  const wa = String(x.whatsapp ?? D.whatsapp).replace(/\D/g, "");
  const fb = line(x.facebook ?? D.facebook, 300);
  return {
    promo: {
      active: p.active === undefined ? D.promo.active : !!p.active,
      pct: intIn(p.pct, 1, 90, D.promo.pct),
      step: [100, 500, 1000].includes(Number(p.step)) ? Number(p.step) : D.promo.step,
      pieces, starts: dateOk(p.starts), ends: dateOk(p.ends), text: line(p.text, 200),
    },
    announce: {
      active: !!a.active, text: line(a.text, 200),
      link: /^#[a-z0-9-]{1,30}$/.test(link) || /^https:\/\/[^\s]{4,300}$/.test(link) ? link : "",
    },
    hours_open: line(x.hours_open ?? D.hours_open, 12) || D.hours_open,
    hours_close: line(x.hours_close ?? D.hours_close, 12) || D.hours_close,
    whatsapp: wa.length >= 8 && wa.length <= 15 ? wa : D.whatsapp,
    delivery_fee: intIn(x.delivery_fee, 0, 100000, D.delivery_fee),
    screen_offer: line(x.screen_offer ?? D.screen_offer, 200),
    facebook: /^https:\/\/[^\s]{4,300}$/.test(fb) ? fb : (x.facebook === "" ? "" : D.facebook),
  };
}
async function getSettings(q) {
  let s = {};
  try {
    const r = (await q`select value from settings where key = 'site'`)[0];
    if (r) s = JSON.parse(r.value);
  } catch {}
  return cleanSettings(s);
}
const todayAbj = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Abidjan" });
/* la promo est « en cours » si elle est active ET que la date du jour est dans la période choisie */
const promoLive = (p, today = todayAbj()) =>
  !!p && p.active && p.pct > 0 && p.pieces.length > 0 && (!p.starts || p.starts <= today) && (!p.ends || p.ends >= today);

/* ---- protection contre les essais de mot de passe du super admin ----
   Verrouillage par adresse IP (5 échecs = 10 min) + verrouillage général (30 échecs = 10 min, quel que soit l'IP). */
const clientIp = (req) => String((req.headers["x-forwarded-for"] || "").split(",")[0] || req.headers["x-real-ip"] || "inconnue").trim().slice(0, 64) || "inconnue";
async function loginLocked(q, req) {
  const r = await q`select 1 from login_fails where k in (${"ip:" + clientIp(req)}, 'global') and locked_until > now() limit 1`;
  return r.length > 0;
}
async function loginFailed(q, req) {
  const hit = async (k, max) => {
    await q`insert into login_fails (k, fails, updated_at) values (${k}, 1, now())
      on conflict (k) do update set
        fails = case when login_fails.updated_at < now() - interval '1 hour' then 1 else login_fails.fails + 1 end,
        updated_at = now()`;
    await q`update login_fails set fails = 0, locked_until = now() + interval '10 minutes' where k = ${k} and fails >= ${max}`;
  };
  await hit("ip:" + clientIp(req), 5);
  await hit("global", 30);
}
async function loginOk(q, req) {
  await q`delete from login_fails where k = ${"ip:" + clientIp(req)}`;
}

/* ---- système d'écoute des erreurs (serveur + navigateur), visible dans /admin > Système ----
   Une même erreur n'occupe qu'une ligne (compteur). Ne lève jamais d'exception. */
const scrub = (v, n) => String(v ?? "").replace(/[^\s@]+@[^\s@]+/g, "[e-mail]").replace(/\+?\d[\d .]{7,}\d/g, "[numéro]").slice(0, n);
async function logError(origin, err, detail) {
  const message = scrub((err && err.message) || err || "erreur inconnue", 300);
  console.error(origin, message);
  try {
    const q = await db();
    const from = scrub(origin, 40), k = crypto.createHash("sha256").update(from + "|" + message).digest("hex").slice(0, 32);
    const row = (await q`insert into error_log (k, origin, message, detail) values (${k}, ${from}, ${message}, ${scrub(detail, 600) || null})
      on conflict (k) do update set count = error_log.count + 1, last_seen = now(), detail = excluded.detail returning count`)[0];
    if (row.count > 1) return;
    await q`delete from error_log where k not in (select k from error_log order by last_seen desc limit 200)`;
    /* alerte e-mail : nouvelle erreur serveur uniquement, 1 par heure au maximum */
    const to = (process.env.NOTIFY_TO || "").split(",").map((x) => x.trim()).filter(Boolean);
    if (from.startsWith("web") || !to.length) return;
    const free = await q`insert into login_fails (k, fails, updated_at) values ('alerte-erreur', 1, now())
      on conflict (k) do update set updated_at = now() where login_fails.updated_at < now() - interval '1 hour' returning k`;
    if (free.length) await sendMail({ to, subject: "PM Services – nouvelle erreur sur le site", text: `${from} : ${message}\n\nDétails dans /admin > Système.` });
  } catch (e) { console.error("journal erreurs", e && e.message); }
}
/* limite le nombre d'envois par adresse IP sur 10 minutes (anti-spam). En cas de panne, laisse passer. */
async function tooMany(req, name, max) {
  try {
    const q = await db(), k = name + ":" + clientIp(req);
    const r = (await q`insert into login_fails (k, fails, updated_at) values (${k}, 1, now())
      on conflict (k) do update set
        fails = case when login_fails.updated_at < now() - interval '10 minutes' then 1 else login_fails.fails + 1 end,
        updated_at = case when login_fails.updated_at < now() - interval '10 minutes' then now() else login_fails.updated_at end
      returning fails`)[0];
    return r.fails > max;
  } catch { return false; }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* envoi d'e-mail via Resend */
async function sendMail({ to, subject, html, text }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, status: "config" };
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.MAIL_FROM || "PM Services <onboarding@resend.dev>",
        to: Array.isArray(to) ? to : [to],
        subject, html, text,
      }),
    });
    if (!r.ok) {
      console.error("resend error", r.status, await r.text());
      return { ok: false, status: r.status };
    }
    return { ok: true };
  } catch (e) {
    console.error("resend network error", e && e.message);
    return { ok: false, status: "network" };
  }
}

module.exports = { logError, tooMany, QC_ITEMS, WARRANTY_DAYS, QUALITIES, addDays, loginLocked, loginFailed, loginOk, SET_DEFAULTS, cleanSettings, getSettings, promoLive, todayAbj, STATUSES, EMAIL_RE, PERMS, PERM_KEYS, cleanPerms, parsePerms, hashPw, checkPw, DUMMY_HASH, getSession, db, createRepair, sendMail, same, token, isAdmin };
