// The guide: a visible button that opens a chat. The guide speaks first.
// Accessibility: native <dialog> (focus trapped, Esc closes), labelled controls,
// a live region (role="log") so screen readers read new answers, visible focus.

const API = "/api/copilot/chat";
const GREETING =
  "Bonjour et bienvenue au Musée 2046 ! Je suis votre guide. Je peux vous conseiller des salles, vous parler des inventions réelles de 2006 à 2026 ou des idées imaginées pour 2046. Que voulez-vous découvrir ?";
const TEMPLATES = [
  "Où commencer ma visite ?",
  "Quelles sont les grandes inventions réelles de 2006 à 2026 ?",
  "Montre-moi des idées imaginées pour 2046",
  "Quelle salle visiter si j'aime l'espace ?",
];

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// ---- Build the dialog ------------------------------------------------------
const dialog = el("dialog", { id: "guide" });
dialog.setAttribute("aria-labelledby", "guide-title");
const closeBtn = el("button", { type: "button", className: "close", textContent: "Fermer" });
closeBtn.setAttribute("aria-label", "Fermer le guide");
const log = el("div", { id: "guide-log" });
log.setAttribute("role", "log");
log.setAttribute("aria-live", "polite");
log.setAttribute("aria-label", "Conversation avec le guide");
log.tabIndex = 0;
const input = el("input", { id: "guide-input", type: "text", maxLength: 500, placeholder: "Votre question…", autocomplete: "off" });
const sendBtn = el("button", { type: "submit", className: "btn", textContent: "Envoyer" });
const form = el("form", { className: "ask" },
  el("label", { htmlFor: "guide-input", className: "sr", textContent: "Votre question" }), input, sendBtn);
const levels = el("fieldset", { className: "levels" }, el("legend", { textContent: "Niveau des explications" }));
for (const [value, label] of [["kid", "Enfant"], ["beginner", "Débutant"], ["expert", "Expert"]]) {
  const radio = el("input", { type: "radio", name: "level", value, checked: value === "beginner" });
  levels.append(el("label", {}, radio, el("span", { textContent: label })));
}
dialog.append(el("div", { className: "guide-box" },
  el("div", { className: "guide-head" },
    el("div", {}, el("h2", { id: "guide-title", textContent: "Guide du musée" }),
      el("p", { textContent: "Réponses basées uniquement sur le musée. RÉEL ou IMAGINÉ toujours indiqué." })),
    closeBtn),
  levels, log, form));
document.body.append(dialog);

// Floating button (visible on every page)
const openBtn = el("button", { id: "guide-open", type: "button", className: "btn", textContent: "💬 Demander au guide du musée" });
openBtn.setAttribute("aria-haspopup", "dialog");
document.body.append(openBtn);

// Screen-reader-only helper class
document.head.append(el("style", { textContent: ".sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}" }));

// ---- Chat logic ------------------------------------------------------------
const history = []; // only text, kept in the browser, sent with each question
let started = false;
let busy = false;

function addBot(text, extra = {}) {
  const box = el("div", { className: "msg bot" });
  box.append(el("span", { className: "sr", textContent: "Guide : " }));
  if (extra.mode === "fallback") {
    box.append(el("span", { className: "offline", textContent: "Mode hors ligne : l'IA est indisponible, voici une recherche simple.\n" }));
  }
  // Turn [REAL] / [IMAGINED 2046] into readable labels (still plain text: no HTML injection)
  const readable = (t) => t.replace(/\[REAL\]/g, "RÉEL :").replace(/\[IMAGINED(?: 2046)?\]/g, "IMAGINÉ 2046 :");
  box.append(document.createTextNode(readable(text)));
  if (extra.sources?.length) {
    const ul = el("ul");
    for (const s of extra.sources) {
      const tag = s.era === "real" ? " (réel)" : s.era === "imagined" ? " (imaginé)" : "";
      ul.append(el("li", {}, el("a", { href: s.route, textContent: s.title }), tag));
    }
    box.append(el("small", {}, el("strong", { textContent: "Sources" }), ul));
  }
  if (extra.suggestedExhibitions?.length) {
    const chips = el("div", { className: "chips" });
    for (const x of extra.suggestedExhibitions) chips.append(el("a", { href: x.route, textContent: `Visiter : ${x.title}` }));
    box.append(chips);
  }
  if (extra.disclaimer) box.append(el("small", { textContent: readable(extra.disclaimer) }));
  log.append(box);
  log.scrollTop = log.scrollHeight;
}

function addMe(text) {
  log.append(el("div", { className: "msg me" }, el("span", { className: "sr", textContent: "Vous : " }), text));
  log.scrollTop = log.scrollHeight;
}

async function ask(raw) {
  const message = raw.trim().slice(0, 500);
  if (!message || busy) return;
  busy = true; sendBtn.disabled = true; input.value = "";
  document.querySelector(".templates")?.remove();
  addMe(message);
  const thinking = el("p", { textContent: "Le guide réfléchit…" });
  log.append(thinking);
  try {
    const level = form.closest(".guide-box").querySelector("input[name=level]:checked").value;
    const res = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, level, history: history.slice(-6) }),
    });
    if (res.status === 429) throw new Error("Trop de questions d'un coup. Patientez une minute.");
    if (!res.ok) throw new Error("Le guide n'a pas pu répondre. Réessayez.");
    const data = await res.json();
    history.push({ role: "user", content: message }, { role: "assistant", content: data.answer });
    thinking.remove();
    addBot(data.answer, data);
  } catch (e) {
    thinking.remove();
    const offline = e instanceof TypeError;
    const err = el("p", { className: "err",
      textContent: offline ? "Le guide est injoignable (serveur hors ligne). Vous pouvez continuer la visite sans lui." : e.message });
    err.setAttribute("role", "alert");
    log.append(err);
  } finally {
    busy = false; sendBtn.disabled = false; input.focus();
  }
}

function start() {
  if (started) return;
  started = true;
  addBot(GREETING); // the guide greets first
  const templates = el("div", { className: "templates" }, el("p", { textContent: "Ou choisissez une question :" }));
  for (const q of TEMPLATES) templates.append(el("button", { type: "button", textContent: q, onclick: () => ask(q) }));
  log.append(templates);
}

function open() { start(); dialog.showModal(); input.focus(); }
openBtn.addEventListener("click", open);
document.querySelectorAll("[data-open-guide]").forEach((b) => b.addEventListener("click", open));
closeBtn.addEventListener("click", () => dialog.close());
dialog.addEventListener("close", () => openBtn.focus()); // give focus back to the button
// Following a link inside an answer closes the chat so the page can be seen
log.addEventListener("click", (e) => { if (e.target.closest("a")) dialog.close(); });
form.addEventListener("submit", (e) => { e.preventDefault(); ask(input.value); });
