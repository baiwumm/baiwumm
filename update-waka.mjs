// Local: infisical run --env prod -- node update-waka.mjs（见 AGENTS.md；本机没有 WAKATIME_API_KEY，见该文件）
const GIST_ID = "82bf215f73cc88c6563f405d2d3d7845";
const GIST_FILE = "📊 Weekly development breakdown";
const TOKEN = process.env.GH_TOKEN;
// OAuth token 优先；secret 名沿用 WAKATIME_API_KEY，方便只换值不换流程
const WAKATIME_KEY = process.env.WAKATIME_TOKEN || process.env.WAKATIME_API_KEY;

if (!TOKEN) {
  console.error("GH_TOKEN is required. Run with: infisical run --env prod -- node update-waka.mjs");
  process.exit(1);
}

if (!WAKATIME_KEY) {
  console.error("WAKATIME_API_KEY is required (CI 里是仓库 secret，本机见 AGENTS.md)");
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// WakaTime 现在只准插件用 API key 写心跳，读 stats 必须用个人 OAuth token
// （wakatime.com/oauth 生成，形如 waka_tok_xxx）。两种都兼容，别再混用。
const isOAuthToken = WAKATIME_KEY.startsWith("waka_tok_");

// WakaTime 的 stats 接口是异步缓存的：还没算完时返回 202、is_up_to_date=false，
// 这时直接写会把上一轮的结果原样再写一遍，所以等一会重试。
async function getLanguages() {
  const endpoint = "https://wakatime.com/api/v1/users/current/stats/last_7_days";
  const url = isOAuthToken ? endpoint : `${endpoint}?api_key=${encodeURIComponent(WAKATIME_KEY)}`;
  const headers = isOAuthToken ? { Authorization: `Bearer ${WAKATIME_KEY}` } : {};

  let stats;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, { headers });
    const body = await res.json();

    if (res.status === 429) {
      await sleep(5000);
      continue;
    }
    if (res.status === 403 && JSON.stringify(body).includes("API Keys are only for plugins")) {
      throw new Error(
        "WakaTime 拒绝了 API key：读 stats 现在只认个人 OAuth token。" +
          "去 https://wakatime.com/oauth 生成后更新仓库 secret WAKATIME_API_KEY" +
          "（gh secret set WAKATIME_API_KEY -R baiwumm/baiwumm，值形如 waka_tok_xxx）"
      );
    }
    if (!res.ok) throw new Error(`WakaTime request failed: ${res.status} ${JSON.stringify(body)}`);

    stats = body.data;
    if (stats?.is_up_to_date !== false) return stats?.languages ?? [];

    await sleep(5000);
  }

  return stats?.languages ?? [];
}

// 省略号占 3 位，所以截断位置是 len - 3。
function trimRightStr(str, len) {
  return str.length > len ? str.substring(0, len - 3) + "..." : str;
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

function formatLines(languages) {
  return languages
    .slice(0, 5)
    .map(({ name, percent, text: time }) =>
      [
        trimRightStr(name, 10).padEnd(10),
        String(time ?? "").padEnd(14),
        generateBarChart(percent, 21),
        String(percent.toFixed(1)).padStart(5) + "%",
      ].join(" ")
    );
}

async function updateGist(content) {
  const res = await fetch(`https://api.github.com/gists/${GIST_ID}`, {
    method: "PATCH",
    headers: {
      Authorization: `token ${TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      files: {
        [GIST_FILE]: { content },
      },
    }),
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
  const languages = await getLanguages();
  if (languages.length === 0) {
    console.warn("⚠️ WakaTime 没返回语言数据，跳过本次更新");
  } else {
    await updateGist(formatLines(languages).join("\n"));
  }
} catch (err) {
  console.error(err);
  process.exitCode = 1;
}
