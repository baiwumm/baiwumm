// Local: infisical run --env prod -- node update-hitokoto.mjs [--dry-run]（见 AGENTS.md）
import { isDryRun, writeGist } from "./lib/gist.mjs";
import { fetchRetry } from "./lib/http.mjs";

const GIST_ID = "affd7cb848230b61febf54339a26bfae";
const GIST_FILE = "🌱 Daily Quote";
const TOKEN = process.env.GH_TOKEN;

if (!TOKEN && !isDryRun()) {
  console.error("GH_TOKEN is required. Run with: infisical run --env prod -- node update-hitokoto.mjs");
  process.exit(1);
}

async function getHitokoto() {
  const res = await fetchRetry("https://v1.hitokoto.cn/?encode=text");

  if (!res.ok) throw new Error(`Hitokoto request failed: ${res.status}`);

  return (await res.text()).trim();
}

try {
  await writeGist({
    token: TOKEN,
    gistId: GIST_ID,
    filename: GIST_FILE,
    content: await getHitokoto(),
    label: "每日一言",
  });
} catch (err) {
  console.error("❌", err.message);
  process.exitCode = 1;
}
