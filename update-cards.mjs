// 一批「候选卡片」生成器：每张卡写自己的 gist，跑完后由人挑留在主页的。
//
// Local: infisical run --env prod -- node update-cards.mjs            # 全部
//        infisical run --env prod -- node update-cards.mjs --only=trend,commits
// CI:    .github/workflows/update-cards.yml
//
// 主页 pinned 卡片 = 代码块预览（带行号、不解析 markdown、约露 5 行），
// 所以除 SVG 卡外都是纯文本，宽度控制在 52 列以内。
import { writeGist } from "./lib/gist.mjs";
import { bar, compact, padWidth, relative, sparkline, thousands, trim } from "./lib/text.mjs";

const SITE = "https://app.token-usage.cc";
const PAGE_TOKEN = process.env.TOKEN_USAGE_PAGE_TOKEN || "tu_page_bOlbNTnYObADlBpAbskviq2h66gHzoGL";
const GH_TOKEN = process.env.GH_TOKEN;
const WAKA_TOKEN = process.env.WAKATIME_API_KEY;
const GH_USER = "baiwumm";
const BLOG_RSS = "https://www.baiwumm.com/rss.xml";

const ghHeaders = {
  Authorization: `token ${GH_TOKEN}`,
  Accept: "application/vnd.github+json",
  "User-Agent": "baiwumm-profile-cards",
};

// ---------------------------------------------------------------- 数据源

async function badgeData() {
  const res = await fetch(`${SITE}/api/badge/data?token=${encodeURIComponent(PAGE_TOKEN)}`, {
    headers: { Accept: "application/json", "User-Agent": "baiwumm-profile-cards" },
  });
  if (!res.ok) throw new Error(`token-usage 返回 ${res.status}`);

  return res.json();
}

async function recentCommits(limit = 5) {
  const res = await fetch(`https://api.github.com/users/${GH_USER}/events/public?per_page=100`, {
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
      const compare = await fetch(`https://api.github.com/repos/${owner}/${repo}/compare/${before}...${head}`, {
        headers: ghHeaders,
      });
      if (compare.ok) commits = (await compare.json()).commits || [];
    }

    if (commits.length === 0) {
      const single = await fetch(`https://api.github.com/repos/${owner}/${repo}/commits/${head}`, {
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

async function contributionDays() {
  const query = `query{user(login:"${GH_USER}"){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { ...ghHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`graphql 返回 ${res.status}`);

  const json = await res.json();
  if (json.errors) throw new Error(`graphql 报错: ${JSON.stringify(json.errors).slice(0, 160)}`);

  const calendar = json.data?.user?.contributionsCollection?.contributionCalendar;
  const days = (calendar?.weeks || [])
    .flatMap((week) => week.contributionDays)
    .sort((a, b) => a.date.localeCompare(b.date));

  return { days, total: Number(calendar?.totalContributions || 0) };
}

async function wakaProjects() {
  const res = await fetch("https://wakatime.com/api/v1/users/current/stats/last_7_days", {
    headers: { Authorization: `Bearer ${WAKA_TOKEN}`, "User-Agent": "baiwumm-profile-cards" },
  });
  if (!res.ok) throw new Error(`WakaTime 返回 ${res.status} ${(await res.text()).slice(0, 120)}`);

  const json = await res.json();

  return (json.data?.projects || []).slice(0, 5);
}

async function latestPosts(limit = 3) {
  const res = await fetch(BLOG_RSS, { headers: { "User-Agent": "baiwumm-profile-cards" } });
  if (!res.ok) throw new Error(`RSS 返回 ${res.status}`);

  const xml = await res.text();
  const items = xml.split("<item>").slice(1);

  return items.slice(0, limit).map((item) => {
    const rawTitle = item.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "";
    const title = rawTitle
      .replace(/^<!\[CDATA\[|\]\]>$/g, "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&")
      .trim();
    const pub = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || "";
    const date = new Date(pub);
    const stamp = Number.isNaN(date.getTime())
      ? ""
      : `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

    return { title, stamp };
  });
}

// ---------------------------------------------------------------- 卡片

const cards = {
  trend: {
    gist: "0bd0a31ac5a2e854b6784c0e4a919e73",
    file: "📈 Token trend",
    label: "Token 趋势",
    async render() {
      const data = await badgeData();
      const series = (data.series || []).map(Number);
      if (series.length === 0) throw new Error("series 为空");

      const today = series.at(-1);
      const peak = Math.max(...series);
      const sum = series.reduce((a, b) => a + b, 0);

      return [
        "Token 用量 · 近 30 天",
        sparkline(series, 30),
        `今天 ${compact(today)}   峰值 ${compact(peak)}   合计 ${compact(sum)}`,
      ].join("\n");
    },
  },

  commits: {
    gist: "ea6a7b68e451f4066996c1e1ab7bf64d",
    file: "🕒 Recent commits",
    label: "最近提交",
    async render() {
      const rows = await recentCommits(5);
      if (rows.length === 0) throw new Error("没抓到 push 事件");

      return [
        "最近提交",
        ...rows.map(
          (r) =>
            `${padWidth(trim(r.repo, 14), 14)}  ${padWidth(trim(r.message, 24), 24)}  ${padWidth(relative(r.at), 3, { end: false })}`,
        ),
      ].join("\n");
    },
  },

  streak: {
    gist: "2193eb62167df43d59ce6126faac6b81",
    file: "🔥 Contribution streak",
    label: "连续贡献",
    async render() {
      const { days, total } = await contributionDays();
      if (days.length === 0) throw new Error("贡献日历为空");

      // 今天还没提交时，从昨天往前数，否则「连续」会被今天清零。
      let end = days.length - 1;
      if (days[end].contributionCount === 0) end -= 1;

      let current = 0;
      for (let i = end; i >= 0 && days[i].contributionCount > 0; i -= 1) current += 1;

      let longest = 0;
      let run = 0;
      for (const day of days) {
        run = day.contributionCount > 0 ? run + 1 : 0;
        longest = Math.max(longest, run);
      }

      return [
        `连续贡献 ${current} 天`,
        `近一年 ${thousands(total)} 次 · 最长 ${longest} 天`,
      ].join("\n");
    },
  },

  projects: {
    gist: "14e15ab291671bab2811c380eb7d0a3c",
    file: "🧩 Coding projects",
    label: "编码项目",
    async render() {
      const projects = await wakaProjects();
      if (projects.length === 0) throw new Error("WakaTime 没返回项目");

      return [
        "近 7 天 · 项目",
        ...projects.map(
          (p) =>
            `${padWidth(trim(p.name, 16), 16)}  ${padWidth(trim(p.text, 13), 13, { end: false })}  ${bar(p.percent, 12)}  ${String(p.percent.toFixed(1)).padStart(4)}%`,
        ),
      ].join("\n");
    },
  },

  posts: {
    gist: "81c93fb591dc2d9d71d0afcc5443c180",
    file: "✍️ Latest posts",
    label: "最新文章",
    async render() {
      const posts = await latestPosts(3);
      if (posts.length === 0) throw new Error("RSS 里没解析出文章");

      return [
        "baiwumm.com · 最新文章",
        ...posts.map((p) => `${p.stamp}  ${trim(p.title, 34)}`),
      ].join("\n");
    },
  },

  card: {
    gist: "1efa450d9ea87ffb54e55e0995134b6e",
    file: "card.svg",
    label: "SVG 卡片",
    async render() {
      const data = await badgeData();
      const series = (data.series || []).map(Number).slice(-30);
      const models = (data.models || []).slice(0, 5);
      if (series.length === 0) throw new Error("series 为空");

      const width = 820;
      const height = 224;
      const max = Math.max(...series, 1);
      const total = series.reduce((a, b) => a + b, 0);
      const font = "ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif";
      const bars = series
        .map((value, i) => {
          const h = Math.max(2, Math.round((value / max) * 86));
          const x = 28 + i * 15;
          return `<rect x="${x}" y="${158 - h}" width="9" height="${h}" rx="2" fill="#4d6bfe" opacity="${(0.35 + (value / max) * 0.65).toFixed(2)}"/>`;
        })
        .join("");
      const rows = models
        .map((model, i) => {
          const base = 62 + i * 30;
          const share = total > 0 ? (model.tokens / total) * 100 : 0;
          const w = Math.max(4, Math.round((share / 100) * 150));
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

if (!GH_TOKEN) {
  console.error("GH_TOKEN is required. Run with: infisical run --env prod -- node update-cards.mjs");
  process.exit(1);
}

let failed = 0;

for (const id of wanted) {
  const card = cards[id];

  try {
    const content = await card.render();
    await writeGist({ token: GH_TOKEN, gistId: card.gist, filename: card.file, content, label: card.label });
  } catch (err) {
    failed += 1;
    console.error(`❌ ${card.label}: ${err.message}`);
  }
}

if (failed > 0) process.exitCode = 1;
