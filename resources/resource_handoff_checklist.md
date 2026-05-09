# 第一批资源清单

先给这几类就够启动原型：

- 官方账号清单：游戏、平台、账号名、URL、优先级
- 官方账号评论样本：最近 30 到 90 天，至少包含评论内容、发布时间、点赞、回复、对应原帖
- 掌盟/掌瓦产品能力：有哪些入口、卡片、互动组件、专题、Push、站内信、热榜能力
- 国服/外服版本时间线：外服更新、国服同步、关键版本、赛事节点
- 游戏词表：英雄、特工、棋子、装备、地图、赛事、战队、选手、中英文别名、黑话

命名建议：

```text
resources/
  official_accounts_2026q2.csv
  official_comments_youtube_lol_2026q2.csv
  product_capabilities_zhangmeng_zhangwa.xlsx
  version_timeline_riot_games.xlsx
  game_glossary_lol_val_tft.xlsx
```

给我之后，你只要说一句：

```text
我把资料放到 resources 里了，帮我整理。
```

我就会读取、清洗、统一字段，并更新 PRD 或继续做原型。

