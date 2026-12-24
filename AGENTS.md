# AGENTS.md

GitHub 个人主页仓库。主页钉了六张卡：一言、Top 模型各一个脚本，趋势 / 文章 / 项目 / 提交
由 `update-cards.mjs` 生成；没钉的「编程语言」「SVG 卡」「Top 工具」三个 Gist 也保留着，随时能换回来。
四张定时任务都在清晨错开跑（GitHub 调度常有几小时延迟，实际落点通常在凌晨到清早）。

| 脚本 | 写什么 | 定时任务 |
| --- | --- | --- |
| `update-hitokoto.mjs` | 每日一言，限定文学/诗词/哲学、带出处（Gist `affd7cb8…`） | `update-hitokoto.yml`，每天一次（北京 04:00 = UTC 20:00） |
| `update-waka.mjs` | WakaTime 近 7 天语言占比（Gist `82bf215f…`，当前未钉） | `update-waka.yml`，每天一次（北京 04:15 = UTC 20:15） |
| `update-models.mjs` | token-usage 全历史 Top 5 模型（Gist `e5755e2a…`） | `update-models.yml`，每天一次（北京 04:30 = UTC 20:30） |
| `update-cards.mjs` | 趋势 / 提交 / 项目 / 文章 / 工具 / SVG 六张（见下） | `update-cards.yml`，每天一次（北京 05:00 = UTC 21:00） |

卡片 Gist 钉在个人主页上，不嵌进 README。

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

调格式时加 `--dry-run`：只把渲染结果打到终端、不写 Gist（也不要求 `GH_TOKEN`；
`update-waka` 例外，取数本身就要 WakaTime token），例如 `node update-cards.mjs --only=trend,posts --dry-run`。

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
所有纯文本卡都按这个版式出，`writeGist` 的 `layout` 参数会检查：dry-run 超限直接报错，
真跑打警告（内容仍然合法，比卡在旧数据上强）。

## 卡片

`update-cards.mjs` 一次跑六张卡（各写各的 Gist）；哪天不想要某张，删 Gist
再从这里删注册项即可。卡片定义都在该文件的 `cards` 对象里，`--only=` 可只跑其中几张：

```bash
infisical run --env prod -- node update-cards.mjs --only=trend,commits
gh workflow run update-cards.yml -R baiwumm/baiwumm -f cards=projects   # WakaTime 那张只能走 CI
```

| id | 内容 | Gist |
| --- | --- | --- |
| `trend` | token 用量近 30 天柱状图（3 行高，平方根缩放，只画到昨天）+ 昨天/环比/峰值/合计，标题写截至日期 | `0bd0a31a…` |
| `commits` | 最近 5 次提交，无标题行（events 接口已不给 commits，脚本按 head/before 走 compare） | `ea6a7b68…` |
| `projects` | WakaTime 近 7 天项目占比（标题带总时长/日均，露 4 个项目） | `14e15ab2…` |
| `posts` | 博客 RSS 最新 4 篇 | `81c93fb5…` |
| `tools` | 全历史 Top 5 工具（badge 接口的 sources，和模型卡同一请求；当前未钉） | `758748e1…` |
| `card` | SVG 卡片（30 天柱状 + Top 模型），唯一能放真图的一张 | `1efa450d…` |

SVG 卡片在 gist 页只会显示源码，要看效果请直接打开 raw 链接（浏览器会渲染 SVG），
放进 README 用 `<img>` 引用才是它的正常用法。

## 提交信息

AI 参与的提交按 `.agents/skills/ai-commit-trailer` 的规则写（该 skill 已 vendored 进仓库，
格式与语义见其 `SKILL.md`）：正文后空一行，接两块 trailer；没有 AI 参与的提交不加。

```text
feat: ...

Co-authored-by: DeepSeek Harness <noreply@deepseek.com>
Assisted-by: DeepSeek Harness:deepseek-v4.1-flash
```

- 身份以 `references/agents.json` 为准，别手写；用
  `node .agents/skills/ai-commit-trailer/scripts/normalize.mjs resolve "DeepSeek Harness" --model <模型>` 生成。
- 模型名按实际会话填，不要猜。
- 仓库已装 `commit-msg` 钩子（`fix --write` + `check --require-assisted-by`），不合规会拦下提交。
  `.git/hooks` 不进仓库，换机器后重跑
  `node .agents/skills/ai-commit-trailer/scripts/normalize.mjs hook --install --require-assisted-by`。
- DeepSeek Harness 这个地址在 GitHub 上未绑定账号（`unlinked`），贡献图里只显示名字、不算贡献。

## 约束

- 需要 `GH_TOKEN` 的命令一律前置 `infisical run --env prod --`，不要用 `export` 或本地 `.env` 代替；本机不保留 `.env`。
- 密钥不进仓库、聊天、日志；`.env` 与 `.infisical.yaml` 已在 `.gitignore`。
- 脚本默认是真写操作（PATCH Gist）；要自检就用 `--dry-run`，不要拿真跑当自检。
- CI 走 GitHub Actions 的 `GH_TOKEN` secret，与 Infisical 无关。
