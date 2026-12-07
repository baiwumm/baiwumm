// Local: infisical run --env prod -- node update-hitokoto.mjs（见 AGENTS.md）
// 或退路：node --env-file=.env update-hitokoto.mjs
const GIST_ID = "affd7cb848230b61febf54339a26bfae";
const TOKEN = process.env.GH_TOKEN;

if (!TOKEN) {
  console.error("GH_TOKEN is required. Run with: node --env-file=.env update-hitokoto.mjs");
  process.exit(1);
}

async function getHitokoto() {
  const res = await fetch("https://v1.hitokoto.cn/?encode=text");
  if (!res.ok) throw new Error(`Hitokoto request failed: ${res.status}`);
  return await res.text();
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
        "🌱 Daily Quote": { content },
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
  const hitokoto = await getHitokoto();
  await updateGist(hitokoto);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
}
