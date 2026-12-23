// 本机网络到 Vercel / GitHub API 偶发连接超时（undici 连接超时 10s），重试几次再报错。
const RETRY_DELAYS = [700, 1400, 2200];

export async function fetchRetry(input, init = {}, attempts = 4) {
  let lastError;

  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fetch(input, init);
    } catch (err) {
      lastError = err;
      const delay = RETRY_DELAYS[Math.min(i, RETRY_DELAYS.length - 1)];
      if (i < attempts - 1) await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  throw lastError;
}
