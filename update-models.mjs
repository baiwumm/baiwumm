// Local: infisical run --env prod -- node update-models.mjs（见 AGENTS.md）
// 数据口径：token-usage 公开页同款接口 /api/badge/data，models 本身已是全历史 Top 5。
const GIST_ID = "e5755e2afe8cd8213854ad259433879f";
const GIST_FILE = "🤖 Top models by tokens.md";
const API = "https://api.github.com";
const SITE = "https://app.token-usage.cc";
// 公开页令牌，本来就连同 /u/ 页面印在 token-usage 的 README 里，不是密钥；
// 要换的话设 TOKEN_USAGE_PAGE_TOKEN 覆盖即可（CI 里从 secret 注入）。
const DEFAULT_PAGE_TOKEN = "tu_page_bOlbNTnYObADlBpAbskviq2h66gHzoGL";

const TOKEN = process.env.GH_TOKEN;
const PAGE_TOKEN = process.env.TOKEN_USAGE_PAGE_TOKEN || DEFAULT_PAGE_TOKEN;

if (!TOKEN) {
  console.error("GH_TOKEN is required. Run with: infisical run --env prod -- node update-models.mjs");
  process.exit(1);
}

// 与 token-usage 的 apps/web/src/lib/sources.ts(MODEL_PREFIX_LOGOS) 保持一致：
// 模型名前缀 → 品牌图标文件。图标一律按浅色主题取原版——ZCode 和 StepFun 的
// 深色版是纯白/反白，放进浅色主题的卡片里会直接消失，gist 又没法按主题切换。
const MODEL_LOGOS = [
  ["glm", "zcode.svg"],
  ["z-ai", "zcode.svg"],
  ["zai", "zcode.svg"],
  ["deepseek", "deepseek.svg"],
  ["kimi", "kimi.svg"],
  ["k3", "kimi.svg"],
  ["gemini", "gemini.svg"],
  ["grok", "grok.svg"],
  ["mimo", "mimo.svg"],
  ["gpt", "codex.svg"],
  ["composer", "cursor.svg"],
  ["claude", "claude-code.svg"],
  ["step", "stepfun.svg"],
  ["minimax", "minimax.svg"],
  ["hy", "hunyuan.svg"],
  ["nemotron", "nvidia.svg"],
  ["ling-", "bailing.png"],
  ["cline-free/", "cline.png"],
  ["big-pickle", "opencode.png"],
  ["union-alpha", "opencode.png"],
  ["x-preview", "opencode.png"],
  ["space-bunny", "minimax.svg"],
  ["doubao", "volcano-ark.svg"],
];

function logoFile(label) {
  const key = String(label || "").trim().toLowerCase();

  for (const [prefix, file] of MODEL_LOGOS) {
    if (key.startsWith(prefix)) return file;
  }

  return null;
}

// 紧凑写法，和站点 formatTokens(compact) 口径一致，只是保留两位小数：17.54B。
function compactTokens(value) {
  const units = [
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ];

  for (const [size, suffix] of units) {
    if (Math.abs(value) < size) continue;

    const scaled = Math.round((value / size) * 100) / 100;

    return `${scaled.toFixed(2).replace(/\.?0+$/, "")}${suffix}`;
  }

  return String(value);
}

function escapeCell(text) {
  return String(text ?? "").replace(/\|/g, "\\|");
}

function renderRow(model, total) {
  const file = logoFile(model.label);
  const icon = file
    ? `<img width="16" height="16" src="${SITE}/brand-logos/${file}" alt="">`
    : "";
  const percent = total > 0 ? (model.tokens / total) * 100 : 0;

  return `${icon} | ${escapeCell(model.label)} | ${compactTokens(model.tokens)} | ${percent.toFixed(1)}%`;
}

function render(content) {
  const rows = content.models.map((model) => `| ${renderRow(model, content.total)} |`);

  return [
    "| | 模型 | Token | 占比 |",
    "| :-- | :-- | --: | --: |",
    ...rows,
  ].join("\n");
}

async function getModels() {
  const url = `${SITE}/api/badge/data?token=${encodeURIComponent(PAGE_TOKEN)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });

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

async function updateGist(content) {
  const current = await fetch(`${API}/gists/${GIST_ID}`, {
    headers: { Authorization: `token ${TOKEN}` },
  });

  if (!current.ok) throw new Error(`读取 gist 失败：${current.status}`);

  const existing = await current.json();
  const currentContent = existing?.files?.[GIST_FILE]?.content;

  if (currentContent === content) {
    console.log("✅ 内容没变，跳过本次写入");
    return;
  }

  const res = await fetch(`${API}/gists/${GIST_ID}`, {
    method: "PATCH",
    headers: {
      Authorization: `token ${TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ files: { [GIST_FILE]: { content } } }),
  });

  const data = await res.json();
  if (!res.ok) {
    console.error("❌ 更新失败:", data);
    process.exitCode = 1;
    return;
  }

  console.log("✅ Gist 更新成功:", data.html_url);
}

try {
  const content = await getModels();
  await updateGist(render(content));
} catch (err) {
  console.error(err);
  process.exitCode = 1;
}
