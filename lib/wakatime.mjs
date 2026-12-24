// WakaTime 近 7 天 stats，update-waka.mjs 与 update-cards.mjs 共用。
// WakaTime 现在只准插件用 API key 写心跳，读 stats 必须用个人 OAuth token
// （https://wakatime.com/oauth 生成，形如 waka_tok_xxx），两种别混用。
import { fetchRetry } from "./http.mjs";

const ENDPOINT = "https://wakatime.com/api/v1/users/current/stats/last_7_days";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// stats 接口是异步缓存的：还没算完时 is_up_to_date=false，这时直接读会把上一轮的
// 结果原样写进卡片；连续 429 同理。等一等再取，取不到就报错，别拿旧数据凑数。
export async function wakaStats(attempts = 3) {
  const key = process.env.WAKATIME_TOKEN || process.env.WAKATIME_API_KEY;
  if (!key) throw new Error("WAKATIME_API_KEY is required（CI 里是仓库 secret，本机见 AGENTS.md）");
  if (!key.startsWith("waka_tok_")) {
    throw new Error(
      "WakaTime 读 stats 只认个人 OAuth token（waka_tok_xxx）。去 https://wakatime.com/oauth 生成，" +
        "然后 gh secret set WAKATIME_API_KEY -R baiwumm/baiwumm 更新仓库 secret",
    );
  }

  const headers = { Authorization: `Bearer ${key}`, "User-Agent": "baiwumm-profile-cards" };
  let stats;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const res = await fetchRetry(ENDPOINT, { headers });
    if (res.status === 429) {
      await sleep(5000);
      continue;
    }
    if (!res.ok) throw new Error(`WakaTime request failed: ${res.status} ${(await res.text()).slice(0, 200)}`);

    stats = (await res.json()).data;
    if (!stats) throw new Error("WakaTime 响应里没有 data 字段");
    if (stats.is_up_to_date !== false) return stats;

    await sleep(5000);
  }

  if (!stats) throw new Error("WakaTime 连续限流（429），本次放弃");
  throw new Error("WakaTime stats 迟迟没算完（is_up_to_date=false），本次放弃");
}
