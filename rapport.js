const { logError } = require("./_lib");
const { sendReport, sendMonthReport } = require("./_rapport");
const { db } = require("./_lib");
const paie = require("./_paie");
const rupture = require("./_rupture");

/* appelé chaque jour à 18h59 par Vercel Cron (voir vercel.json).
   Le dernier jour du mois, le rapport du mois part en plus du rapport du jour. */
module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ ok: false });
  try {
    const r = await sendReport();
    try { const q = await db(); await paie.ensure(q); await rupture.daily(q); } catch (e) { await logError("rappel rupture", e); }
    const demain = new Date(Date.now() + 24 * 3600 * 1000);
    const jour = Number(demain.toLocaleDateString("en-GB", { timeZone: "Africa/Abidjan", day: "numeric" }));
    let mois = null;
    if (jour === 1) mois = await sendMonthReport();
    return res.status(r.ok ? 200 : 502).json({ ...r, mois });
  } catch (e) {
    await logError("rapport error", e);
    return res.status(500).json({ ok: false });
  }
};
