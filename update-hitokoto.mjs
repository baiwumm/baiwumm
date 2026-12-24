// Local: infisical run --env prod -- node update-hitokoto.mjs [--dry-run]（见 AGENTS.md）
// 限定文学 / 诗词 / 哲学三类（默认池子会出「蜥蜴真帅。」这类），渲染成
// 「句子 + —— 出处」两行；句子限长，中文一格两列，超了会把卡片撑折行。
import { isDryRun, writeGist } from "./lib/gist.mjs";
import { fetchRetry } from "./lib/http.mjs";
import { displayWidth, trimWidth } from "./lib/text.mjs";

const GIST_ID = "affd7cb848230b61febf54339a26bfae";
const GIST_FILE = "🌱 Daily Quote";
const TOKEN = process.env.GH_TOKEN;

if (!TOKEN && !isDryRun()) {
  console.error("GH_TOKEN is required. Run with: infisical run --env prod -- node update-hitokoto.mjs");
  process.exit(1);
}

async function getQuote() {
  // c=d 文学、c=i 诗词、c=k 哲学；min/max_length 保证句子一行放得下
  const res = await fetchRetry("https://v1.hitokoto.cn/?encode=json&c=d&c=i&c=k&min_length=6&max_length=24");
  if (!res.ok) throw new Error(`Hitokoto request failed: ${res.status}`);

  const data = await res.json();
  const quote = trimWidth(String(data?.hitokoto || "").trim(), 52);
  if (!quote) throw new Error("hitokoto 返回了空句子，保留 gist 旧内容");

  const source = [data.from, data.from_who]
    .map((part) => String(part ?? "").trim())
    .filter(Boolean)
    .join(" · ");

  return source ? `${quote}\n—— ${trimWidth(source, 52 - displayWidth("—— "))}` : quote;
}

try {
  await writeGist({
    token: TOKEN,
    gistId: GIST_ID,
    filename: GIST_FILE,
    content: await getQuote(),
    label: "每日一言",
    layout: { lines: 5, cols: 52 },
  });
} catch (err) {
  console.error("❌", err.message);
  process.exitCode = 1;
}
