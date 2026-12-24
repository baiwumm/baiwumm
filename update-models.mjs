// Local: infisical run --env prod -- node update-models.mjs [--dry-run]（见 AGENTS.md）
// 数据口径：token-usage 公开页同款接口 /api/badge/data（lib/token-usage.mjs），
// models 本身已是全历史 Top 5。
//
// 输出是纯文本，不是 markdown：主页那张 pinned gist 卡片按代码块渲染（带行号、
// 不解析 markdown、大约只露 5 行），表格和 <img> 到那儿都会变成源码。
import { isDryRun, writeGist } from "./lib/gist.mjs";
import { badgeData } from "./lib/token-usage.mjs";
import { bar, compact, padWidth, trimWidth } from "./lib/text.mjs";

const GIST_ID = "e5755e2afe8cd8213854ad259433879f";
const GIST_FILE = "🤖 Top models by tokens";
const TOKEN = process.env.GH_TOKEN;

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
  const data = await badgeData();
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
    layout: { lines: 5, cols: 52 },
  });
} catch (err) {
  console.error("❌", err.message);
  process.exitCode = 1;
}
