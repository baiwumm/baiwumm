// token-usage 公开页同款接口 /api/badge/data：trend / card / models 三张卡共用。
// 令牌本来就印在 token-usage 的 README 里，不是密钥；可用 TOKEN_USAGE_PAGE_TOKEN 覆盖。
// 同一次进程里取一次就够（上游 5 分钟才刷一层缓存），多张卡共享一份结果。
import { fetchRetry } from "./http.mjs";

const SITE = "https://app.token-usage.cc";
const DEFAULT_PAGE_TOKEN = "tu_page_bOlbNTnYObADlBpAbskviq2h66gHzoGL";
let cached;

export async function badgeData() {
  if (cached) return cached;

  const token = process.env.TOKEN_USAGE_PAGE_TOKEN || DEFAULT_PAGE_TOKEN;
  const res = await fetchRetry(`${SITE}/api/badge/data?token=${encodeURIComponent(token)}`, {
    headers: { Accept: "application/json", "User-Agent": "baiwumm-profile-cards" },
  });
  if (!res.ok) throw new Error(`token-usage 返回 ${res.status} ${(await res.text()).slice(0, 200)}`);

  cached = await res.json();

  return cached;
}
