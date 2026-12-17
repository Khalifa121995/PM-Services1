const LIST = ["Écran cassé ou fissuré","Lignes ou taches à l’écran","Tactile défaillant","Vitre arrière cassée","Châssis rayé ou tordu","Batterie gonflée","Ne s’allume pas","Ne charge pas","Face ID ne fonctionne pas","Empreinte ne fonctionne pas","Caméra défaillante","Son ou micro défaillant","Boutons bloqués","Réseau ou Wi-Fi défaillant","Trace d’eau","Déjà ouvert ailleurs","Rien à signaler"];
const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
async function saveEtat(q, id, side, e, by) {
  if (!e || typeof e !== "object") return null;
  const checks = LIST.filter((x) => Array.isArray(e.checks) && e.checks.includes(x));
  const note = String(e.note || "").trim().slice(0, 300);
  const photos = (Array.isArray(e.photos) ? e.photos : []).filter((p) => typeof p === "string" && p.length < 450000 && PHOTO.test(p)).slice(0, 3);
  const have = (await q`select count(*)::int as n from repair_photos where repair_id = ${id} and side = ${side}`)[0].n;
  for (const p of photos.slice(0, Math.max(0, 3 - have))) await q`insert into repair_photos (repair_id, side, data) values (${id}, ${side}, ${p})`;
  if (!checks.length && !note && !photos.length) return null;
  const v = JSON.stringify({ checks, note, by, at: new Date().toISOString() });
  if (side === "client") await q`update repairs set etat_client = ${v} where id = ${id}`;
  else await q`update repairs set etat_atelier = ${v} where id = ${id}`;
  return v;
}
module.exports = { saveEtat };
