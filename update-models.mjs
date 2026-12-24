// Local: infisical run --env prod -- node update-models.mjs [--dry-run]（见 AGENTS.md）
// 数据口径：token-usage 公开页同款接口 /api/badge/data，models 本身已是全历史 Top 5。
//
// 输出是纯文本，不是 markdown：主页那张 pinned gist 卡片按代码块渲染（带行号、
// 不解析 markdown、大约只露 5 行），表格和 <img> 到那儿都会变成源码。
import { isDryRun, writeGist } from "./lib/gist.mjs";
import { fetchRetry } from "./lib/http.mjs";
import { bar, compact, padWidth, trimWidth } from "./lib/text.mjs";

const GIST_ID = "e5755e2afe8cd8213854ad259433879f";
const GIST_FILE = "🤖 Top models by tokens";
const SITE = "https://app.token-usage.cc";
// 公开页令牌，本来就连同 /u/ 页面印在 token-usage 的 README 里，不是密钥；
// 要换的话设 TOKEN_USAGE_PAGE_TOKEN 覆盖即可（CI 里从 secret 注入）。
const DEFAULT_PAGE_TOKEN = "tu_page_bOlbNTnYObADlBpAbskviq2h66gHzoGL";

const TOKEN = process.env.GH_TOKEN;
const PAGE_TOKEN = process.env.TOKEN_USAGE_PAGE_TOKEN || DEFAULT_PAGE_TOKEN;

if (!TOKEN && !isDryRun()) {
  console.error("GH_TOKEN is required. Run with: infisical run --env prod -- node update-models.mjs");
  process.exit(1);
}

// 每行：名称 20 格 + Token 右对齐 + 15 格条 + 占比，总宽 52，正好不折行。
function render({ models, total }) {
  return models
    .map((model) => {
      const percent = total > 0 ? (model.tokens / total) * 100 : 0;

      return [
        padWidth(trimWidth(model.label, 20), 20),
        compact(model.tokens).padStart(6),
        bar(percent, 15),
        `${percent.toFixed(1).padStart(4)}%`,
      ].join("  ");
    })
    .join("\n");
}

async function getModels() {
  const url = `${SITE}/api/badge/data?token=${encodeURIComponent(PAGE_TOKEN)}`;
  const res = await fetchRetry(url, {
    headers: { Accept: "application/json", "User-Agent": "baiwumm-profile-cards" },
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`token-usage 返回 ${res.status}：${body.slice(0, 200)}`);
  }

  const data = await res.json();
  const models = Array.isArray(data?.models) ? data.models : [];
  const total = Number(data?.totals?.tokens ?? 0);

  if (models.length === 0) throw new Error("接口没返回模型数据，保留 gist 旧内容");

  return { models: models.slice(0, 5), total };
}

try {
  const data = await getModels();

  await writeGist({
    token: TOKEN,
    gistId: GIST_ID,
    filename: GIST_FILE,
    content: render(data),
    label: "Top 模型",
  });
} catch (err) {
  console.error("❌", err.message);
  process.exitCode = 1;
}
