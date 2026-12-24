// 主页六张卡的生成器：趋势 / 提交 / 项目 / 文章 / 工具 / SVG，各写各的 gist；
// 一言、Top 模型、编程语言在各自的 update-*.mjs 里。哪天不想要某张，
// 删掉 Gist 再从下面的 cards 删注册项即可。
//
// Local: infisical run --env prod -- node update-cards.mjs            # 全部
//        infisical run --env prod -- node update-cards.mjs --only=trend,commits
// CI:    .github/workflows/update-cards.yml
//
// 主页 pinned 卡片 = 代码块预览（带行号、不解析 markdown、约露 5 行），
// 所以除 SVG 卡外都是纯文本，按 5 行 52 列排版（writeGist 的 layout 会把关）。
import { isDryRun, writeGist } from "./lib/gist.mjs";
import { fetchRetry } from "./lib/http.mjs";
import { badgeData } from "./lib/token-usage.mjs";
import { wakaStats } from "./lib/wakatime.mjs";
import { bar, barChart, compact, padWidth, relative, sqrtShare, trim, trimWidth } from "./lib/text.mjs";

const GH_TOKEN = process.env.GH_TOKEN;
const GH_USER = "baiwumm";
const BLOG_RSS = "https://www.baiwumm.com/rss.xml";

// events / compare 都是公开接口，匿名可读；带 token 只是为了更高的限额。
// 没有 GH_TOKEN（本机 --dry-run）就别发 Authorization 头，GitHub 会拒「token undefined」。
const ghHeaders = {
  ...(GH_TOKEN ? { Authorization: `token ${GH_TOKEN}` } : {}),
  Accept: "application/vnd.github+json",
  "User-Agent": "baiwumm-profile-cards",
};

// ---------------------------------------------------------------- 数据源

async function recentCommits(limit = 5) {
  const res = await fetchRetry(`https://api.github.com/users/${GH_USER}/events/public?per_page=100`, {
    headers: ghHeaders,
  });
  if (!res.ok) throw new Error(`events 返回 ${res.status}`);

  // events 接口现在不再下发 payload.commits，只能拿 head/before 再查一次 compare。
  const events = (await res.json()).filter((event) => event.type === "PushEvent").slice(0, 8);
  const rows = [];

  for (const event of events) {
    const [owner, repo] = String(event.repo?.name || "").split("/");
    const head = event.payload?.head;
    const before = event.payload?.before;
    if (!owner || !repo || !head) continue;

    let commits = [];
    if (before && !/^0+$/.test(before)) {
      const compare = await fetchRetry(`https://api.github.com/repos/${owner}/${repo}/compare/${before}...${head}`, {
        headers: ghHeaders,
      });
      if (compare.ok) commits = (await compare.json()).commits || [];
    }

    if (commits.length === 0) {
      const single = await fetchRetry(`https://api.github.com/repos/${owner}/${repo}/commits/${head}`, {
        headers: ghHeaders,
      });
      if (single.ok) commits = [await single.json()];
    }

    for (const commit of [...commits].reverse()) {
      const message = String(commit.commit?.message || "").split("\n")[0].trim();
      if (!message || /^merge /i.test(message)) continue;

      rows.push({ repo, message, at: commit.commit?.author?.date || event.created_at });
      if (rows.length >= limit) return rows;
    }
  }

  return rows;
}

async function latestPosts(limit = 4) {
  const res = await fetchRetry(BLOG_RSS, { headers: { "User-Agent": "baiwumm-profile-cards" } });
  if (!res.ok) throw new Error(`RSS 返回 ${res.status}`);

  const xml = await res.text();
  const items = xml.split("<item>").slice(1);

  return items.slice(0, limit).map((item) => {
    const rawTitle = item.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "";
    const title = decodeEntities(rawTitle.replace(/^<!\[CDATA\[|\]\]>$/g, "")).trim();
    const pub = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || "";
    const date = new Date(pub);
    // 按北京日期出「月-日」：CI 跑在 UTC，晚上发的文章用本地时区会差一天。
    const stamp = Number.isNaN(date.getTime()) ? "" : dayKey(date).slice(5);

    return { title, stamp };
  });
}

// RSS 标题里只转义了常见实体，数字 / 十六进制实体也一并解掉
function decodeEntities(text) {
  const named = { quot: '"', apos: "'", amp: "&", lt: "<", gt: ">", nbsp: " " };

  return String(text)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (_, name) => named[name.toLowerCase()] ?? `&${name};`);
}

/** 北京时间的 YYYY-MM-DD。 */
function dayKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * 最近 30 个「完整」日期（截止昨天）的 token 用量，days 与 tokens 一一对应；
 * 兜底路径（series 无逐日日期）days 是空数组。
 * 上游的 series 末位是今天，但还没走完，画进去会拉低最后一根柱子、也会把半截数字
 * 写进卡片；meta.lastDay 也不一定跟得上，所以优先用 heatmap.cells 里的显式日期。
 */
function dailySeries(data) {
  const today = dayKey();
  const cells = (data.heatmap?.cells || [])
    .map((cell) => {
      // 接口里每个 cell 是 ["YYYY-MM-DD", tokens, ?] 的数组；兼容一下对象形态
      const tuple = Array.isArray(cell) ? cell : cell?.value;
      return {
        day: String(tuple?.[0] || ""),
        tokens: Number(tuple?.[1] || 0),
      };
    })
    .filter((cell) => /^\d{4}-\d{2}-\d{2}$/.test(cell.day) && cell.day < today);

  if (cells.length > 0) {
    const picked = cells.slice(-30);

    return { days: picked.map((cell) => cell.day), tokens: picked.map((cell) => cell.tokens) };
  }

  const raw = (data.series || []).map(Number);
  const tokens = String(data.meta?.lastDay || "") >= today ? raw.slice(0, -1) : raw;

  return { days: [], tokens };
}

// ---------------------------------------------------------------- 卡片

const cards = {
  trend: {
    gist: "0bd0a31ac5a2e854b6784c0e4a919e73",
    file: "📈 Token trend",
    label: "Token 趋势",
    layout: { lines: 5, cols: 52 },
    async render() {
      const { days, tokens } = dailySeries(await badgeData());
      if (tokens.length === 0) throw new Error("series 为空");

      const yesterday = tokens.at(-1);
      const peak = Math.max(...tokens);
      const sum = tokens.reduce((a, b) => a + b, 0);
      const prev = tokens.at(-2);
      // 前一天没数据或为 0 时环比没有意义，就不显示
      const delta =
        prev > 0
          ? `  ${yesterday >= prev ? "+" : "-"}${Math.round((Math.abs(yesterday - prev) / prev) * 100)}%`
          : "";

      return [
        // 标题写真实截至日期：定时任务连着失败几天时，「截至昨天」会停在旧数据上看不出来
        `Token 用量 · 近 ${tokens.length} 天（截至 ${days.at(-1)?.slice(5) || "昨天"}）`,
        ...barChart(tokens, 30, 3, true),
        `昨天 ${compact(yesterday)}${delta}   峰值 ${compact(peak)}   合计 ${compact(sum)}`,
      ].join("\n");
    },
  },

  commits: {
    gist: "ea6a7b68e451f4066996c1e1ab7bf64d",
    file: "🕒 Recent commits",
    label: "最近提交",
    layout: { lines: 5, cols: 52 },
    async render() {
      const rows = await recentCommits(5);
      if (rows.length === 0) throw new Error("没抓到 push 事件");

      // 主页代码框只露 5 行：gist 文件名已经写了「Recent commits」，标题行不占位，5 条全露
      return rows
        .map(
          (r) =>
            `${padWidth(trimWidth(r.repo, 14), 14)}  ${padWidth(trimWidth(r.message, 24), 24)}  ${padWidth(relative(r.at), 3, { end: false })}`,
        )
        .join("\n");
    },
  },

  projects: {
    gist: "14e15ab291671bab2811c380eb7d0a3c",
    file: "🧩 Coding projects",
    label: "编码项目",
    layout: { lines: 5, cols: 52 },
    async render() {
      const stats = await wakaStats();
      const projects = (stats.projects || []).slice(0, 4);
      if (projects.length === 0) throw new Error("WakaTime 没返回项目");

      // 标题行捎上总时长和日均：5 行的额度里，这比露第 5 个项目值钱
      const title = [
        "近 7 天",
        stats.human_readable_total && `共 ${stats.human_readable_total}`,
        stats.human_readable_daily_average && `日均 ${stats.human_readable_daily_average}`,
      ]
        .filter(Boolean)
        .join(" · ");

      return [
        trimWidth(title, 52),
        ...projects.map(
          (p) =>
            `${padWidth(trimWidth(p.name, 16), 16)}  ${padWidth(trimWidth(p.text, 14), 14, { end: false })}  ${bar(p.percent, 11)}  ${String(p.percent.toFixed(1)).padStart(4)}%`,
        ),
      ].join("\n");
    },
  },

  posts: {
    gist: "81c93fb591dc2d9d71d0afcc5443c180",
    file: "✍️ Latest posts",
    label: "最新文章",
    layout: { lines: 5, cols: 52 },
    async render() {
      const posts = await latestPosts(4);
      if (posts.length === 0) throw new Error("RSS 里没解析出文章");

      return ["baiwumm.com · 最新文章", ...posts.map((p) => `${p.stamp}  ${trimWidth(p.title, 34)}`)].join("\n");
    },
  },

  tools: {
    gist: "758748e1516d123104571001a6d5d434",
    file: "🛠️ Top tools",
    label: "Top 工具",
    layout: { lines: 5, cols: 52 },
    async render() {
      const data = await badgeData();
      const tools = (data.sources || []).slice(0, 5);
      if (tools.length === 0) throw new Error("接口没返回工具数据");

      // sources.share 是 0~1 的小数；版式与模型卡同款：名称 + token + 条 + 占比
      return tools
        .map((t) => {
          const percent = (Number(t.share) || 0) * 100;
          return [
            padWidth(trimWidth(t.label, 20), 20),
            compact(t.tokens).padStart(6),
            bar(percent, 15),
            `${percent.toFixed(1).padStart(4)}%`,
          ].join("  ");
        })
        .join("\n");
    },
  },

  card: {
    gist: "1efa450d9ea87ffb54e55e0995134b6e",
    file: "card.svg",
    label: "SVG 卡片",
    async render() {
      const data = await badgeData();
      const { tokens: series } = dailySeries(data);
      const models = (data.models || []).slice(0, 5);
      if (series.length === 0) throw new Error("series 为空");

      const width = 820;
      const height = 224;
      const max = Math.max(...series, 1);
      const total = series.reduce((a, b) => a + b, 0);
      // 模型是「全历史」口径，占比的分母得用接口的 totals，不能拿 30 天合计；
      // 轨道只有 150 宽，横条必须夹住，否则最大的模型会冲出卡片。
      const modelTotal =
        Number(data.totals?.tokens ?? 0) || models.reduce((sum, model) => sum + (Number(model.tokens) || 0), 0);
      const font = "ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif";
      const bars = series
        .map((value, i) => {
          // 零用量日不画；其余与文字趋势卡同款平方根缩放，尖峰不压扁其余柱子
          const share = sqrtShare(value, max);
          const h = value > 0 ? Math.max(2, Math.round(share * 86)) : 0;
          const x = 28 + i * 15;
          return `<rect x="${x}" y="${158 - h}" width="9" height="${h}" rx="2" fill="#4d6bfe" opacity="${(0.35 + share * 0.65).toFixed(2)}"/>`;
        })
        .join("");
      const rows = models
        .map((model, i) => {
          const base = 62 + i * 30;
          const share = modelTotal > 0 ? (model.tokens / modelTotal) * 100 : 0;
          const w = Math.max(4, Math.min(150, Math.round((share / 100) * 150)));
          return [
            `<text x="516" y="${base}" font-size="13" fill="#1f2328" font-family="${font}">${escapeXml(trim(model.label, 20))}</text>`,
            `<text x="796" y="${base}" font-size="13" fill="#57606a" text-anchor="end" font-family="${font}">${compact(model.tokens)}</text>`,
            `<rect x="516" y="${base + 7}" width="150" height="5" rx="2.5" fill="#eaeef2"/>`,
            `<rect x="516" y="${base + 7}" width="${w}" height="5" rx="2.5" fill="#4d6bfe"/>`,
          ].join("");
        })
        .join("");

      return [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Token usage">`,
        `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="#ffffff" stroke="#d0d7de"/>`,
        `<text x="28" y="34" font-size="14" font-weight="600" fill="#1f2328" font-family="${font}">Token usage</text>`,
        `<text x="28" y="196" font-size="12" fill="#57606a" font-family="${font}">last 30 days · ${compact(total)} tokens</text>`,
        bars,
        `<line x1="498" y1="24" x2="498" y2="${height - 24}" stroke="#eaeef2"/>`,
        `<text x="516" y="34" font-size="12" fill="#57606a" font-family="${font}">Top models</text>`,
        rows,
        "</svg>",
      ].join("");
    },
  },
};

function escapeXml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ---------------------------------------------------------------- 执行

const only = process.argv.find((arg) => arg.startsWith("--only="))?.slice(7);
const wanted = only ? only.split(",").map((s) => s.trim()).filter(Boolean) : Object.keys(cards);
const unknown = wanted.filter((id) => !cards[id]);

if (unknown.length > 0) {
  console.error(`未知卡片: ${unknown.join(", ")}，可选: ${Object.keys(cards).join(", ")}`);
  process.exit(1);
}

if (!GH_TOKEN && !isDryRun()) {
  console.error("GH_TOKEN is required. Run with: infisical run --env prod -- node update-cards.mjs");
  process.exit(1);
}

let failed = 0;

for (const id of wanted) {
  const card = cards[id];

  try {
    const content = await card.render();
    await writeGist({ token: GH_TOKEN, gistId: card.gist, filename: card.file, content, label: card.label, layout: card.layout });
  } catch (err) {
    failed += 1;
    console.error(`❌ ${card.label}: ${err.message}`);
  }
}

if (failed > 0) process.exitCode = 1;
