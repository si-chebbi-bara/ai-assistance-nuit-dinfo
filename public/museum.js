// Builds the museum rooms on the homepage from /api/museum (plain DOM, no framework).
const root = document.getElementById("rooms");

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

try {
  const { exhibitions, inventions } = await (await fetch("/api/museum")).json();
  root.replaceChildren();
  for (const room of exhibitions) {
    const items = inventions.filter((i) => i.exhibitionId === room.id).sort((a, b) => a.year - b.year);
    const list = el("ul", { className: "items" });
    for (const i of items) {
      const real = i.era === "real";
      list.append(
        el("li", { className: "item", id: `invention-${i.id}` },
          el("span", { className: `badge ${real ? "real" : "imagined"}`, textContent: real ? "RÉEL" : "IMAGINÉ 2046" }),
          el("h3", { textContent: `${i.title} (${i.year})` }),
          el("p", { textContent: i.simpleExplanation }),
          ...(i.source ? [el("p", {}, el("a", { href: i.source, textContent: "Source", rel: "noopener" }))] : []),
        ),
      );
    }
    const section = el("section", { className: "room", id: `room-${room.id}` },
      el("h2", { id: `t-${room.id}`, textContent: room.title }),
      el("p", { textContent: room.description }),
      list);
    section.setAttribute("aria-labelledby", `t-${room.id}`);
    root.append(section);
  }
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
} catch {
  root.textContent = "Impossible de charger le musée. Rechargez la page.";
}
