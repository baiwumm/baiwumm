# AGENTS.md

GitHub 个人主页仓库，三个脚本各写一个 Gist：

| 脚本 | 写什么 | 定时任务 |
| --- | --- | --- |
| `update-hitokoto.mjs` | 每日一言（Gist `affd7cb8…`） | `update-hitokoto.yml`，每天一次 |
| `update-waka.mjs` | WakaTime 近 7 天语言占比（Gist `82bf215f…`） | `update-waka.yml`，每天一次（北京 06:00 = UTC 22:00） |
| `update-models.mjs` | token-usage 全历史 Top 5 模型（Gist `e5755e2a…`） | `update-models.yml`，每天一次（北京 07:00 = UTC 23:00） |

三个 Gist 都钉在个人主页上，不嵌进 README。

## 密钥

环境变量真源是 Infisical 项目 `baiwumm`（环境 `prod`），本机 `.env` 只是缓存。

每台新机器（`.infisical.yaml` 已 gitignore，绑定不随仓库同步）：

```bash
npm i -g @infisical/cli
infisical login                                        # 交互式，必须本人执行
infisical init --project-id de42ddfa-ec46-48b6-964c-e31525d814ec
infisical run --env prod -- node -e "console.log(!!process.env.GH_TOKEN)"   # 自检：true
```

## 跑脚本

```bash
infisical run --env prod -- node update-hitokoto.mjs   # 注入式，本机不落盘
```

`update-waka.mjs` 本机跑不了：它还要 WakaTime 的个人 OAuth token，而这个 token
只存在仓库 secret `WAKATIME_API_KEY` 里（Infisical 项目 `baiwumm` 只有 `GH_TOKEN`）。
token 在 https://wakatime.com/oauth 生成，形如 `waka_tok_xxx`；WakaTime 已不接受
老式 API key 读 stats（会 403）。验证走 `gh workflow run update-waka.yml -R baiwumm/baiwumm`。

`update-models.mjs` 本机可以直接跑（`infisical run --env prod -- node update-models.mjs`）：
它读的是 token-usage 的公开页接口 `/api/badge/data`，令牌 `tu_page_…` 本来就印在
token-usage 的 README 里，不是密钥（可用 `TOKEN_USAGE_PAGE_TOKEN` 覆盖）。
卡片必须是纯文本：主页的 pinned gist 卡片按代码块渲染（带行号、不解析 markdown、
大约只露 5 行），markdown 表格和 `<img>` 图标到那里只会显示成源码。所以每行就是
「模型名 + 紧凑 token + 15 格条 + 占比」，靠等宽字符对齐，长度控制在 5 行 52 列。

## 约束

- 需要 `GH_TOKEN` 的命令一律前置 `infisical run --env prod --`，不要用 `export` 或本地 `.env` 代替；本机不保留 `.env`。
- 密钥不进仓库、聊天、日志；`.env` 与 `.infisical.yaml` 已在 `.gitignore`。
- 三个脚本都是真写操作（PATCH Gist），没有 dry-run，别拿它们当自检。
- CI 走 GitHub Actions 的 `GH_TOKEN` secret，与 Infisical 无关。
