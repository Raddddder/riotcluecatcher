# 资源投喂说明

你可以用三种方式把资料给我：

1. 少量内容直接粘贴到聊天里。
2. 把文件放进当前目录或 `resources/` 目录，然后告诉我文件名。
3. 如果是截图、导出表、Excel、CSV、JSON、Markdown，都可以直接放进来，我会读取并整理。

当前项目目录：

```text
C:\Users\14115\Downloads\codings\riot gaming
```

建议优先准备：

- `official_accounts_template.csv`：海外官方账号清单
- `official_comments_sample_schema.csv`：官方账号评论区样本
- `product_capabilities_template.csv`：掌盟/掌瓦产品能力清单
- `version_timeline_template.csv`：国服/外服版本时间线
- `game_glossary_template.csv`：英雄、特工、地图、装备、黑话、别名词表

我已先整理的公开资源：

- `public_seed_official_accounts.csv`：公开可发现的 Riot / LoL / VALORANT / TFT / Wild Rift / LoR / 2XKO / Riftbound 官方账号种子库
- `public_seed_community_sources.csv`：公开社区、官网新闻、Reddit、开发者 API 等数据源种子库
- `public_data_access_matrix.md`：各平台评论区和公开数据的接入边界
- `remaining_private_inputs.md`：后续真正需要内部权限或团队资料的清单

当前无 mock 原型：

- `scripts/collect_real_public_data.mjs`：真实公开数据采集脚本
- `data/real/latest.json`：最新真实采集结果
- `data/real/latest.js`：供本地 HTML 直接引用的真实采集结果
- `prototype/no_mock_dashboard.html`：只消费真实数据的本地原型
- `server/`：真实抓取、实时 API、SSE、DeepSeek 分析和 pet 问答后端
- `src/`：React 前端，包含趋势瀑布流和原创 AI pet「符灵 Nomi」
- `data/app/riot_insights.sqlite`：SQLite 信号库，按时间、类型、类别、游戏建立索引
- `resources/public_user_near_sources.csv`：近用户公开源，目前包含掌盟/掌瓦 App Store 真实评价 RSS

重新采集：

```powershell
node scripts\collect_real_public_data.mjs
```

如果要采集 YouTube 官方视频评论区，需要先设置真实 API key：

```powershell
$env:YOUTUBE_API_KEY="你的 YouTube Data API key"
node scripts\collect_real_public_data.mjs
```

如果要用 DeepSeek 对真实采集数据生成 AI 机会卡：

```powershell
$env:DEEPSEEK_API_KEY="你的 DeepSeek API key"
$env:DEEPSEEK_MODEL="deepseek-v4-pro"
node scripts\analyze_real_data_deepseek.mjs
```

脚本不会把 key 写入文件。生成结果在：

- `data/real/ai_analysis.json`
- `data/real/ai_analysis.js`

当前完整前后端入口：

```text
http://127.0.0.1:5173
```

后端 API：

- `GET /api/state`：读取真实采集状态、信号和 AI 分析
- `POST /api/collect`：立即真实采集
- `POST /api/analyze`：基于真实数据调用 DeepSeek 分析
- `POST /api/ask`：AI pet 基于真实 state 回答问题
- `GET /api/events`：SSE 实时推送
- `GET /api/signals`：按类型、类别、游戏、关键词查询 SQLite 信号库

如果你拿到的是内部导出文件，不用强行改成模板格式。直接放进 `resources/`，我可以帮你清洗成统一结构。
