/* Rappels de rupture : e-mail dès qu'un article tombe à 0, puis récapitulatif chaque soir tant qu'il y reste. */
const { sendMail, logError } = require("./_lib");

const list = (q) => q`select 'a' || id as k, name from accessories where qty <= 0
  union all select 'p' || id, piece || ' ' || brand || ' ' || model from stock where qty <= 0 order by name`;

async function send(rows, title) {
  const to = (process.env.NOTIFY_TO || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!to.length) return false;
  const text = `${title}\n\n${rows.map((r) => "- " + r.name).join("\n")}\n\nPensez à réapprovisionner.`;
  return (await sendMail({ to, subject: `PM Services – ${title} (${rows.length})`, text })).ok;
}

/* seulement les nouvelles ruptures ; un article réapprovisionné sera de nouveau signalé la prochaine fois */
async function alertNew(q) {
  try {
    const rows = await list(q);
    const old = (await q`select value from settings where key = 'ruptures'`)[0];
    const seen = old ? JSON.parse(old.value) : [];
    const fresh = rows.filter((r) => !seen.includes(r.k));
    const sent = fresh.length ? await send(fresh, "Article en rupture de stock") : true;
    const keep = JSON.stringify(rows.map((r) => r.k).filter((k) => sent || seen.includes(k)));
    await q`insert into settings (key, value, updated_at) values ('ruptures', ${keep}, now())
      on conflict (key) do update set value = excluded.value, updated_at = now()`;
  } catch (e) { await logError("rupture", e); }
}

async function daily(q) {
  const rows = await list(q);
  if (rows.length) await send(rows, "Rappel : articles à 0");
}

module.exports = { list, alertNew, daily };
