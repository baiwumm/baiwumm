# AGENTS.md

GitHub 个人主页仓库：`update-hitokoto.mjs` 把一言写进 Gist，定时任务见
`.github/workflows/update-hitokoto.yml`。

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
infisical run --env prod -- node update-hitokoto.mjs   # 注入式，不落盘
node --env-file=.env update-hitokoto.mjs              # 退路：本机缓存
```

## 约束

- 需要 `GH_TOKEN` 的命令一律前置 `infisical run --env prod --`，不要用 `export` 或改 `.env` 代替。
- 密钥不进仓库、聊天、日志；`.env` 与 `.infisical.yaml` 已在 `.gitignore`。
- 该脚本是真写操作（PATCH Gist），没有 dry-run，别拿它当自检。
- CI 走 GitHub Actions 的 `GH_TOKEN` secret，与 Infisical 无关。
