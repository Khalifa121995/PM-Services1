const { logError, tooMany } = require("./_lib");

/* reçoit les erreurs du navigateur (voir /erreurs.js) */
module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end();
  }
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};
  if (process.env.DATABASE_URL && b.m && !(await tooMany(req, "err", 20)))
    await logError(b.p === "/admin" || b.p === "/admin.html" ? "web admin" : "web site", String(b.m), String(b.d || ""));
  return res.status(204).end();
};
