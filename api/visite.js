const crypto = require("crypto");
const { db, isAdmin } = require("./_lib");

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|monitor|uptime|headless|lighthouse|curl|wget|python|axios|node-fetch|go-http/i;
const SOURCES = [
  [/google\./, "Google"], [/facebook\.|fb\.com|fb\.me|messenger\./, "Facebook"], [/instagram\./, "Instagram"],
  [/whatsapp\.|wa\.me/, "WhatsApp"], [/tiktok\./, "TikTok"], [/youtube\.|youtu\.be/, "YouTube"],
  [/bing\./, "Bing"], [/(^|\.)t\.co$|twitter\.|x\.com/, "X (Twitter)"],
];
function sourceOf(ref, host) {
  let h = "";
  try { h = new URL(String(ref || "")).hostname.replace(/^www\./, "").toLowerCase(); } catch {}
  if (!h || h === String(host || "").replace(/^www\./, "").toLowerCase()) return "Direct";
  for (const [re, name] of SOURCES) if (re.test(h)) return name;
  return h.slice(0, 60);
}
const deviceOf = (ua) => (/ipad|tablet/i.test(ua) ? "Tablette" : /mobi|android|iphone/i.test(ua) ? "Mobile" : "Ordinateur");

/* compte une visite du site public (appelé par index.html). Aucune donnée personnelle : pas d'IP stockée,
   seulement un identifiant anonyme tiré au hasard dans le navigateur. */
module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false });
  }
  try {
    const ua = String(req.headers["user-agent"] || "");
    if (!ua || BOT.test(ua) || isAdmin(req)) return res.status(204).end(); // robots et équipe : pas comptés
    if (!process.env.DATABASE_URL) return res.status(204).end();
    let b = req.body;
    if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
    b = b || {};
    let v = String(b.v || "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 64);
    if (!v) { // navigateur sans stockage : identifiant du jour calculé côté serveur, non conservé
      const ip = String((req.headers["x-forwarded-for"] || "").split(",")[0] || "").trim();
      v = "h" + crypto.createHash("sha256").update(ip + "|" + ua + "|" + new Date().toISOString().slice(0, 10)).digest("hex").slice(0, 24);
    }
    const isNew = b.n === 1 || b.n === true;
    const src = isNew ? sourceOf(b.r, req.headers.host) : null;
    const q = await db();
    await q`insert into visits (day, visitor, device, source, new_visit)
      values ((now() at time zone 'Africa/Abidjan')::date, ${v}, ${deviceOf(ua)}, ${src}, ${isNew})`;
    return res.status(204).end();
  } catch (e) {
    console.error("visite error", e && e.message);
    return res.status(204).end();
  }
};
