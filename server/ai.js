// ai.js
// The ONLY place in the backend that talks to an AI provider.
// complete({ system, messages, maxTokens }) -> Promise<string>
//
// The provider is chosen with environment variables (see apps/api/.env.example):
//   AI_PROVIDER = anthropic | openai | mistral | groq | none
//   AI_API_KEY  = secret key (never sent to the browser, never logged)
//   AI_MODEL    = model id (optional, a default is used per provider)
//
// If the AI cannot answer (provider "none", missing key, timeout, HTTP error...)
// we throw AiUnavailableError. Callers catch it and use their fallback.

const TIMEOUT_MS = 15_000;

// Default model for each provider, used when AI_MODEL is empty.
const DEFAULT_MODELS = {
  anthropic: "claude-haiku-5-5",
  openai: "gpt-4o-mini",
  mistral: "mistral-small-latest",
  groq: "llama-3.1-8b-instant",
};

// OpenAI, Mistral and Groq all speak the same "chat completions" format.
const OPENAI_COMPATIBLE_URLS = {
  openai: "https://api.openai.com/v1/chat/completions",
  mistral: "https://api.mistral.ai/v1/chat/completions",
  groq: "https://api.groq.com/openai/v1/chat/completions",
};

/** Thrown whenever the AI can't be used. `reason` is safe to log (no secrets). */
export class AiUnavailableError extends Error {
  constructor(reason) {
    super(`AI unavailable: ${reason}`);
    this.name = "AiUnavailableError";
    this.reason = reason;
  }
}

/** Current AI settings, read from env every time (so tests can change them). */
export function getAiConfig() {
  const provider = (process.env.AI_PROVIDER || "none").trim().toLowerCase();
  const known = provider in DEFAULT_MODELS;
  return {
    provider: known ? provider : "none",
    model: known ? process.env.AI_MODEL?.trim() || DEFAULT_MODELS[provider] : null,
    hasKey: Boolean(process.env.AI_API_KEY && process.env.AI_API_KEY.trim()),
  };
}

/** True when a provider and a key are configured (it does NOT call the AI). */
export function isAiConfigured() {
  const { provider, hasKey } = getAiConfig();
  return provider !== "none" && hasKey;
}

/**
 * Ask the AI for one answer.
 * @param {object} opts
 * @param {string} opts.system    system prompt (rules for the AI)
 * @param {{role:"user"|"assistant", content:string}[]} opts.messages conversation
 * @param {number} [opts.maxTokens]
 * @returns {Promise<string>} the AI's text answer
 */
export async function complete({ system, messages, maxTokens = 1024 }) {
  const { provider, model } = getAiConfig();
  if (provider === "none") throw new AiUnavailableError("provider is 'none'");
  if (!isAiConfigured()) throw new AiUnavailableError("AI_API_KEY is missing");

  const apiKey = process.env.AI_API_KEY.trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    if (provider === "anthropic") {
      return await callAnthropic({ apiKey, model, system, messages, maxTokens, signal: controller.signal });
    }
    return await callOpenAiCompatible({
      url: OPENAI_COMPATIBLE_URLS[provider],
      apiKey, model, system, messages, maxTokens, signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof AiUnavailableError) throw err;
    // Network error or timeout: only keep a short, key-free reason.
    const reason = err.name === "AbortError" ? "timeout" : "network error";
    throw new AiUnavailableError(reason);
  } finally {
    clearTimeout(timer);
  }
}

// ---- Anthropic (Claude) Messages API -------------------------------------
async function callAnthropic({ apiKey, model, system, messages, maxTokens, signal }) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal,
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system,
      messages,
    }),
  });
  if (!res.ok) throw new AiUnavailableError(`anthropic HTTP ${res.status}`);
  const data = await res.json();
  if (data.stop_reason === "refusal") throw new AiUnavailableError("anthropic refused");
  // The answer is a list of blocks; keep only the "text" ones.
  const text = (data.content || [])
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("")
    .trim();
  if (!text) throw new AiUnavailableError("anthropic returned no text");
  return text;
}

// ---- OpenAI / Mistral / Groq (chat completions format) --------------------
async function callOpenAiCompatible({ url, apiKey, model, system, messages, maxTokens, signal }) {
  const res = await fetch(url, {
    method: "POST",
    signal,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      messages: [{ role: "system", content: system }, ...messages],
    }),
  });
  if (!res.ok) throw new AiUnavailableError(`HTTP ${res.status}`);
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new AiUnavailableError("empty answer");
  return text;
}
