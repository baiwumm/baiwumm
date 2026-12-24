// 统一的 gist 写入：先读当前内容，一样就不写，避免每天制造空提交。
import { fetchRetry } from "./http.mjs";

const API = "https://api.github.com";

/** `--dry-run` / `DRY_RUN=1`：只渲染、不写 gist，用来调格式。 */
export function isDryRun() {
  return process.argv.includes("--dry-run") || process.env.DRY_RUN === "1";
}

export async function writeGist({ token, gistId, filename, content, label }) {
  if (isDryRun()) {
    console.log(`🧪 ${label}（dry run，未写入）\n${content}\n${"─".repeat(46)}`);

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
  if (existing?.files?.[filename]?.content === content) {
    console.log(`✅ ${label}: 内容没变，跳过本次写入`);

    return false;
  }

  const res = await fetchRetry(`${API}/gists/${gistId}`, {
    method: "PATCH",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ files: { [filename]: { content } } }),
  });

  if (!res.ok) throw new Error(`${label}: 写入失败 ${res.status} ${(await res.text()).slice(0, 200)}`);

  console.log(`✅ ${label}: 已更新 ${(await res.json()).html_url}`);

  return true;
}
