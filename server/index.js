// Starts the web server. Run it with: npm start
import "dotenv/config"; // loads .env (the AI key lives there, nowhere else)
import { createApp } from "./app.js";
import { getAiConfig } from "./ai.js";

const port = Number(process.env.PORT) || 3000;
createApp().listen(port, () => {
  const { provider, hasKey } = getAiConfig();
  const mode = provider !== "none" && hasKey ? `AI mode (${provider})` : "FALLBACK mode (no AI key)";
  console.log(`Museum 2046 guide running on http://localhost:${port}  [${mode}]`);
});
