/* Nouvelle réparation : une question à la fois */
document.addEventListener("DOMContentLoaded", () => {
  const $ = (id) => document.getElementById(id);
  const f = $("nf"), dlg = $("nd"), etat = f.querySelector(".etat"), err = $("ne");
  const lab = (id) => $(id).closest("label");
  const checked = (s) => [...f.querySelectorAll(s + ":checked")];
  const num = (v) => new Intl.NumberFormat("fr-FR").format(+v || 0) + " F";

  const STEPS = [
    { t: "Nom du client", n: [lab("nn")], ok: () => $("nn").value.trim() ? "" : "Saisissez le nom du client." },
    { t: "Téléphone du client", n: [lab("nt")], ok: () => $("nt").value.replace(/\D/g, "").length >= 8 ? "" : "Numéro de téléphone trop court." },
    { t: "E-mail (facultatif)", n: [lab("nem")], ok: () => !$("nem").value.trim() || $("nem").checkValidity() ? "" : "Adresse e-mail incorrecte." },
    { t: "Marque du téléphone", n: [$("nbrs").parentElement], ok: () => !$("nbr").value ? "Choisissez la marque du téléphone." : $("nbr").value === "Autre" && !$("nbo").value.trim() ? "Écrivez le nom de la marque." : "" },
    { t: "Modèle", n: [$("nm").parentElement], ok: () => $("nm").value.trim() ? "" : "Indiquez le modèle du téléphone." },
    { t: "Réparations à faire", n: [f.querySelector("fieldset.pcs"), $("ntot")], ok: () => [...f.querySelectorAll(".it [data-k=sale], .it [data-k=cost]")].some((i) => +i.value < 0) ? "Les prix ne peuvent pas être négatifs." : "" },
    { t: "Qualité de la pièce", n: [$("nq")], skip: () => !checked(".it .ck:not(.stk) input").length, ok: () => checked("input[name=nqq]").length ? "" : "Choisissez : originale ou copie." },
    { t: "Panne", n: [lab("ni")], ok: () => "" },
    { t: "Contrôle de l’état (obligatoire)", n: [etat], ok: () => etat.querySelector(".cks input:checked") ? "" : "Contrôle obligatoire : cochez l’état du téléphone, ou « Rien à signaler »." },
    { t: "Acompte du client", n: [lab("dep"), lab("depm")], ok: () => +$("dep").value < 0 ? "L’acompte ne peut pas être négatif." : "" },
  ];

  const save = f.querySelector("[type=submit]"), bar = save.parentElement;
  f.querySelectorAll("p.sec").forEach((p) => p.remove());
  f.querySelectorAll('label[for="nm"], #nbrs').forEach((e) => { const l = e.id === "nbrs" ? e.previousElementSibling : e; l.textContent = l.textContent.replace(/^\d · /, ""); });

  const count = document.createElement("small");
  count.style.color = "var(--muted)";
  const prog = document.createElement("progress");
  prog.style.width = "100%";
  const title = document.createElement("h3");
  title.style.color = "var(--navy)";
  f.querySelector("h2").after(count, prog, title);

  STEPS.forEach((s) => {
    s.box = document.createElement("div");
    s.box.className = "g";
    s.box.append(...s.n);
    err.before(s.box);
  });

  const back = document.createElement("button"), next = document.createElement("button");
  back.type = next.type = "button";
  back.className = "btn o"; back.textContent = "Retour";
  next.className = "btn"; next.textContent = "OK"; next.style.flex = "1";
  bar.prepend(back, next);

  let cur = 0;
  const shown = () => STEPS.filter((s) => !(s.skip && s.skip()));
  function go(i, focus = true) {
    const list = shown();
    cur = Math.max(0, Math.min(i, list.length - 1));
    const s = list[cur], last = cur === list.length - 1;
    STEPS.forEach((x) => { x.box.hidden = x !== s; });
    title.textContent = s.t;
    count.textContent = "Étape " + (cur + 1) + " sur " + list.length;
    prog.max = list.length; prog.value = cur + 1;
    back.hidden = cur === 0; next.hidden = last; save.hidden = !last;
    err.textContent = "";
    if (focus) {
      const el = s.box.querySelector("input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), textarea");
      if (el && el.offsetParent) el.focus();
    }
  }
  const check = () => { const m = shown()[cur].ok(); err.textContent = m; return !m; };
  const forward = () => { if (check()) go(cur + 1); };
  next.onclick = forward;
  back.onclick = () => go(cur - 1);

  /* Entrée = OK ; l'enregistrement ne part qu'à la dernière étape */
  f.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !/^(INPUT|SELECT)$/.test(e.target.tagName)) return;
    e.preventDefault();
    if (!next.hidden) forward(); else save.click();
  });
  /* « Rien à signaler » ne se combine pas avec un défaut */
  etat.addEventListener("change", (e) => {
    if (e.target.type !== "checkbox" || !e.target.checked) return;
    const none = e.target.value === "Rien à signaler";
    etat.querySelectorAll(".cks input").forEach((b) => { if ((b.value === "Rien à signaler") !== none) b.checked = false; });
  });
  /* dernière vérification de toutes les étapes avant l'envoi */
  f.addEventListener("submit", (e) => {
    const list = shown(), bad = list.findIndex((s) => s.ok());
    if (bad < 0) return;
    e.preventDefault(); e.stopImmediatePropagation();
    go(bad); check();
  }, true);
  const submit = f.onsubmit;
  f.onsubmit = null;
  f.addEventListener("submit", (e) => { if (!e.defaultPrevented) submit.call(f, e); });

  f.addEventListener("reset", () => setTimeout(() => go(0)));
  go(0, false);
});
