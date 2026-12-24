// 编程语言占比卡（当前未钉，备用）。本机没有 WAKATIME_API_KEY（token 只存在仓库
// secret），取数要靠 CI；--dry-run 只省掉写入这一步，取数照样需要 token。
import { isDryRun, writeGist } from "./lib/gist.mjs";
import { wakaStats } from "./lib/wakatime.mjs";
import { bar, padWidth, trimWidth } from "./lib/text.mjs";

const GIST_ID = "82bf215f73cc88c6563f405d2d3d7845";
const GIST_FILE = "📊 Weekly development breakdown";
const TOKEN = process.env.GH_TOKEN;

if (!TOKEN && !isDryRun()) {
  console.error("GH_TOKEN is required. Run with: infisical run --env prod -- node update-waka.mjs");
  process.exit(1);
}

// 每行：名称 10 + 时长 14 + 21 格条 + 占比，总宽 54（这张没钉，比别的卡宽一格没关系）
function formatLines(languages) {
  return languages
    .slice(0, 5)
    .map(({ name, percent, text: time }) =>
      [padWidth(trimWidth(name, 10), 10), String(time ?? "").padEnd(14), bar(percent, 21), `${String(percent.toFixed(1)).padStart(5)}%`].join(" "),
    );
}

try {
  const languages = (await wakaStats()).languages ?? [];
  if (languages.length === 0) {
    console.warn("⚠️ WakaTime 没返回语言数据，跳过本次更新");
  } else {
    await writeGist({
      token: TOKEN,
      gistId: GIST_ID,
      filename: GIST_FILE,
      content: formatLines(languages).join("\n"),
      label: "编程语言",
      layout: { lines: 5, cols: 54 },
    });
  }
} catch (err) {
  console.error("❌", err.message);
  process.exitCode = 1;
}
