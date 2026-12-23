// Local: infisical run --env prod -- node update-models.mjs（见 AGENTS.md）
// 数据口径：token-usage 公开页同款接口 /api/badge/data，models 本身已是全历史 Top 5。
//
// 输出是纯文本，不是 markdown：主页那张 pinned gist 卡片按代码块渲染（带行号、
// 不解析 markdown、大约只露 5 行），表格和 <img> 到那儿都会变成源码。
const GIST_ID = "e5755e2afe8cd8213854ad259433879f";
const GIST_FILE = "🤖 Top models by tokens";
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

// 省略号占 3 位，所以截断位置是 len - 3。
function trimLabel(label, len) {
  return label.length > len ? `${label.slice(0, len - 3)}...` : label;
}

function generateBarChart(percent, size) {
  const syms = "░▏▎▍▌▋▊▉█";

  const frac = Math.floor((size * 8 * percent) / 100);
  const barsFull = Math.floor(frac / 8);
  if (barsFull >= size) {
    return syms.substring(8, 9).repeat(size);
  }
  const semi = frac % 8;

  return [syms.substring(8, 9).repeat(barsFull), syms.substring(semi, semi + 1)]
    .join("")
    .padEnd(size, syms.substring(0, 1));
}

// 每行：名称 20 格 + Token 右对齐 + 15 格条 + 占比，总宽 52，正好不折行。
function render({ models, total }) {
  return models
    .map((model) => {
      const percent = total > 0 ? (model.tokens / total) * 100 : 0;

      return [
        trimLabel(model.label, 20).padEnd(20),
        compactTokens(model.tokens).padStart(6),
        generateBarChart(percent, 15),
        `${percent.toFixed(1).padStart(4)}%`,
      ].join("  ");
    })
    .join("\n");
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
