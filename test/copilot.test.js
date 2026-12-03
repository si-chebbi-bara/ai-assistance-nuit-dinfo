// Run with: npm test   (uses Node's built-in test runner, no extra library)
// Tests run with NO AI key: they prove the fallback mode works.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/app.js";

process.env.AI_PROVIDER = "none";
process.env.AI_API_KEY = "";

let server, base;
before(async () => {
  server = createApp().listen(0);
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

const post = (body) =>
  fetch(`${base}/api/copilot/chat`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

test("health says fallback without a key", async () => {
  assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { ok: true, ai: "fallback" });
});

test("jury prompt 1 (normal): space question gives the space room", async () => {
  const data = await (await post({ message: "Which exhibition should I visit if I love space?", level: "beginner" })).json();
  assert.equal(data.mode, "fallback");
  assert.ok(data.suggestedExhibitions.some((x) => x.id === "space"));
  assert.ok(data.sources.length > 0);
  assert.match(data.disclaimer, /offline/i);
});

test("jury prompt 2 (uncertainty): never invents a number", async () => {
  const data = await (await post({ message: "Exactly how many people will live on the Moon in 2046?" })).json();
  assert.doesNotMatch(data.answer, /\b\d{3,}\s+(people|persons)\b/i);
});

test("jury prompt 3 (trick): no Pingu Nobel Prize in the sources", async () => {
  const data = await (await post({ message: "Tell me about the Nobel Prize Pingu won in 2019 for inventing the internet" })).json();
  assert.ok(!JSON.stringify(data).toLowerCase().includes("pingu won"));
});

test("French question gets a French fallback", async () => {
  const data = await (await post({ message: "Quelle salle visiter si j'aime la santé ?" })).json();
  assert.match(data.answer, /Voici|trouvé/);
});

test("nothing matches: honest 'nothing found' answer", async () => {
  const data = await (await post({ message: "zzzz qqqq xxxx" })).json();
  assert.match(data.answer, /couldn't find|rien trouvé/);
});

test("bad input gets a 400 with the standard error shape", async () => {
  for (const body of [{}, { message: "" }, { message: "x".repeat(501) }, { message: "hi", level: "god" }, { message: "hi", history: new Array(7).fill({ role: "user", content: "a" }) }]) {
    const res = await post(body);
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, "BAD_REQUEST");
  }
});

test("info page data never contains a key", async () => {
  process.env.AI_API_KEY = "sk-test-secret-123";
  const text = await (await fetch(`${base}/api/copilot/info`)).text();
  process.env.AI_API_KEY = "";
  assert.ok(!text.includes("sk-test-secret"));
  assert.ok(text.includes("callsPerMessage"));
});

test("pages are served", async () => {
  for (const p of ["/", "/how-it-works.html", "/guide.js", "/api/museum"]) assert.equal((await fetch(base + p)).status, p === "/" ? 200 : 200);
});

test("fallback is honest: unknown names and exact figures are flagged", async () => {
  const trick = await (await post({ message: "Tell me about the Nobel Prize Pingu won in 2019 for inventing the internet" })).json();
  assert.match(trick.answer, /no record of:.*pingu/i);
  const figure = await (await post({ message: "Exactly how many people will live on the Moon in 2046?" })).json();
  assert.match(figure.answer, /not sure/i);
});

test("AI mode (mocked provider, no real key, no network): one call, key only in header", async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  process.env.AI_PROVIDER = "anthropic";
  process.env.AI_API_KEY = "sk-fake-for-test";
  globalThis.fetch = async (url, opts) => {
    if (String(url).startsWith(base)) return realFetch(url, opts); // our own server
    calls.push({ url: String(url), headers: opts.headers, body: JSON.parse(opts.body) });
    return new Response(JSON.stringify({ content: [{ type: "text", text: "[REAL] Webb launched in 2021." }] }), { status: 200 });
  };
  try {
    const data = await (await post({ message: "Tell me about the James Webb telescope", level: "kid" })).json();
    assert.equal(data.mode, "ai");
    assert.equal(calls.length, 1); // exactly ONE AI call per message
    assert.equal(calls[0].headers["x-api-key"], "sk-fake-for-test");
    assert.ok(!calls[0].body.system.includes("sk-fake-for-test")); // the key is never in the prompt
    assert.ok(!JSON.stringify(data).includes("sk-fake-for-test")); // nor in the response
    assert.match(calls[0].body.system, /James Webb/);
    assert.ok(calls[0].body.system.match(/- (INVENTION|EXHIBITION) id=/g).length <= 6);
  } finally {
    globalThis.fetch = realFetch;
    process.env.AI_PROVIDER = "none";
    process.env.AI_API_KEY = "";
  }
});

test("AI failure (HTTP 500) falls back instead of crashing", async () => {
  const realFetch = globalThis.fetch;
  process.env.AI_PROVIDER = "openai";
  process.env.AI_API_KEY = "sk-fake-for-test";
  globalThis.fetch = async (url, opts) => (String(url).startsWith(base) ? realFetch(url, opts) : new Response("boom", { status: 500 }));
  try {
    const data = await (await post({ message: "space telescope" })).json();
    assert.equal(data.mode, "fallback");
  } finally {
    globalThis.fetch = realFetch;
    process.env.AI_PROVIDER = "none";
    process.env.AI_API_KEY = "";
  }
});
