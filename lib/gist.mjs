// 统一的 gist 写入：先读当前内容，一样就不写，避免每天制造空提交。
import { fetchRetry } from "./http.mjs";
import { displayWidth } from "./text.mjs";

const API = "https://api.github.com";

/** `--dry-run` / `DRY_RUN=1`：只渲染、不写 gist，用来调格式。 */
export function isDryRun() {
  return process.argv.includes("--dry-run") || process.env.DRY_RUN === "1";
}

function measure(text) {
  const lines = text.split("\n");

  return { lines: lines.length, cols: Math.max(...lines.map(displayWidth)) };
}

// 主页 pinned 卡片的代码框只露 5 行，纯文本卡按 52 列排版：dry-run 超限直接报错，
// 真跑只警告——写上去的内容仍然合法，比卡在旧数据上强。
function checkLayout(label, size, layout) {
  if (!layout) return;

  const over = [];
  if (size.lines > layout.lines) over.push(`${size.lines} 行 > ${layout.lines}`);
  if (size.cols > layout.cols) over.push(`${size.cols} 列 > ${layout.cols}`);
  if (over.length === 0) return;

  const msg = `${label}: 版式超限（${over.join("、")}），主页代码框会截掉`;
  if (isDryRun()) throw new Error(msg);

  console.warn(`⚠️ ${msg}`);
}

export async function writeGist({ token, gistId, filename, content, label, layout }) {
  const text = String(content);
  // 上游接口回个 200 + 空体，就会把钉在主页的卡片清空，这里兜住
  if (!text.trim()) throw new Error(`${label}: 内容为空，拒绝写入`);

  const size = measure(text);
  checkLayout(label, size, layout);

  if (isDryRun()) {
    const note = layout ? `；${size.lines} 行 / ${size.cols} 列` : "";
    console.log(`🧪 ${label}（dry run，未写入${note}）\n${text}\n${"─".repeat(46)}`);

    return false;
  }

  const headers = {
    Authorization: `token ${token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "baiwumm-profile-cards",
  };

  const current = await fetchRetry(`${API}/gists/${gistId}`, { headers });
  if (!current.ok) throw new Error(`${label}: 读取 gist 失败 ${current.status}`);

  const existing = await current.json();
  if (existing?.files?.[filename]?.content === text) {
    console.log(`✅ ${label}: 内容没变，跳过本次写入`);

    return false;
  }

  const res = await fetchRetry(`${API}/gists/${gistId}`, {
    method: "PATCH",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ files: { [filename]: { content: text } } }),
  });

  if (!res.ok) throw new Error(`${label}: 写入失败 ${res.status} ${(await res.text()).slice(0, 200)}`);

  console.log(`✅ ${label}: 已更新 ${(await res.json()).html_url}`);

  return true;
}
