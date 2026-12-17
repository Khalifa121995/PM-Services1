const { STATUSES, db, todayAbj } = require("./_lib");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  const code = String(b.code || "").trim().toUpperCase();
  const phone = String(b.phone || "").replace(/\D/g, "");
  if (!/^PM-\d{6}$/.test(code) || phone.length < 8) return res.status(400).json({ ok: false, error: "invalid" });
  if (!process.env.DATABASE_URL) return res.status(503).json({ ok: false, error: "config" });
  try {
    const q = await db();
    const r = (await q`select id, etat_atelier, phone, status, price, part_quality, brand, model, piece, updated_at, to_char(warranty_start, 'YYYY-MM-DD') as ws, to_char(warranty_end, 'YYYY-MM-DD') as we from repairs where code = ${code}`)[0];
    if (!r || String(r.phone).replace(/\D/g, "").slice(-8) !== phone.slice(-8)) {
      await sleep(600);
      return res.status(404).json({ ok: false, error: "notfound" });
    }
    let etat = null, photos = [];
    if (r.etat_atelier) {
      etat = JSON.parse(r.etat_atelier);
      delete etat.by;
      photos = (await q`select data from repair_photos where repair_id = ${r.id} and side = 'atelier' order by id`).map((p) => p.data);
    }
    return res.status(200).json({
      etat, photos,
      ok: true,
      label: STATUSES[r.status] || r.status,
      price: r.price,
      device: [r.brand, r.model].filter(Boolean).join(" ") || "Votre appareil",
      updated: r.updated_at,
      warranty: r.ws && r.we ? (() => {
        const t = todayAbj();
        const days = Math.round((new Date(r.we + "T00:00:00Z") - new Date(t + "T00:00:00Z")) / 86400000);
        return { quality: r.part_quality || null, total_days: Math.round((new Date(r.we + "T00:00:00Z") - new Date(r.ws + "T00:00:00Z")) / 86400000), start: r.ws, end: r.we, state: t < r.ws ? "soon" : t <= r.we ? "active" : "expired", days_left: days };
      })() : null,
    });
  } catch (e) {
    console.error("suivi error", e && e.message);
    return res.status(500).json({ ok: false, error: "db" });
  }
};
