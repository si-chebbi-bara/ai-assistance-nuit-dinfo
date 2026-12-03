(async () => {
  const set = (id, text) => (document.getElementById(id).textContent = text);
  const list = (id, items) => document.getElementById(id).replaceChildren(...items.map((t) => Object.assign(document.createElement("li"), { textContent: t })));
  try {
    const d = await (await fetch("/api/copilot/info")).json();
    set("provider", d.provider === "none" ? "aucun (mode hors ligne)" : d.provider);
    set("model", d.model || "aucun");
    set("calls", String(d.callsPerMessage));
    set("mode-note", d.provider === "none"
      ? "Aucune IA n'est configurée sur ce serveur : le guide répond avec la recherche simple dans le catalogue."
      : "L'IA est appelée par notre serveur, jamais directement par votre navigateur.");
    list("data-sent", d.dataSent); list("data-not-sent", d.dataNotSent); list("limitations", d.limitations);
    set("fallback", d.fallback);
  } catch { set("mode-note", "Impossible de charger les détails : le serveur est hors ligne."); }
})();
