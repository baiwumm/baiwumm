// 本机网络到 Vercel / GitHub API 偶发连接超时（undici 连接超时 10s），重试几次再报错。
// 429 / 5xx 这类服务端临时故障也重试，遵循 Retry-After；单次请求 30s 打断，
// 免得吊死在 undici 默认的 5 分钟超时上。
const RETRY_DELAYS = [700, 1400, 2200];
const TIMEOUT_MS = 30000;
const RETRY_AFTER_CAP = 15000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function backoff(res, attempt) {
  const retryAfter = Number(res.headers.get("retry-after"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(retryAfter * 1000, RETRY_AFTER_CAP);

  return RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)];
}

export async function fetchRetry(input, init = {}, attempts = 4) {
  let lastError;

  for (let i = 0; i < attempts; i += 1) {
    try {
      const res = await fetch(input, { ...init, signal: init.signal ?? AbortSignal.timeout(TIMEOUT_MS) });

      // 最后一次尝试不再重试，把响应交回去让调用方按 !res.ok 报错
      if ((res.status === 429 || res.status >= 500) && i < attempts - 1) {
        try {
          await res.body?.cancel(); // 丢弃没读的 body，别占着连接
        } catch {}
        await sleep(backoff(res, i));
        continue;
      }

      return res;
    } catch (err) {
      lastError = err;
      if (i < attempts - 1) await sleep(RETRY_DELAYS[Math.min(i, RETRY_DELAYS.length - 1)]);
    }
  }

  throw lastError;
}
