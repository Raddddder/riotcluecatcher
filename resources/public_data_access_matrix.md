# 公开数据接入边界

更新时间：2026-05-08

## 可以先自采或半自动收集

| 数据源 | 能拿什么 | 接入方式 | 适合 MVP 吗 | 备注 |
|---|---|---|---|---|
| Riot/各游戏官网新闻 | 官方公告、版本、活动、赛事新闻 | 网页抓取或站点接口探测 | 是 | 用作事件时间线和官方基准源 |
| YouTube 官方账号 | 视频、评论线程、点赞、回复、发布时间 | YouTube Data API `commentThreads.list` | 是 | 需要 API key；官方文档支持按 `videoId` 或频道相关评论线程获取 |
| Reddit 社区 | 帖子、评论树、热榜、新帖、Top | Reddit API / `.json` | 是 | 评论树可通过 `/comments/article`，更多评论需 `morechildren` |
| X 官方账号 | 官方帖、回复、转发讨论、线程 | X API v2 | 部分适合 | 完整评论区依赖套餐和权限；可用 `conversation_id` 追踪回复 |
| Twitch 官方频道 | 直播热度、直播间实时聊天 | Twitch IRC/EventSub/Helix | 部分适合 | 官方 Helix 更偏管理与发送；历史 VOD chat logs 不宜作为 MVP 承诺 |
| 官方 Linktree | 社媒账号发现与二次核验 | 网页抓取 | 是 | 适合维护账号清单，不适合舆情正文 |

## 需要平台权限或商业授权

| 数据源 | 卡点 | 处理建议 |
|---|---|---|
| Instagram 官方账号评论区 | Graph API/业务账号权限限制 | 第二阶段接入；MVP 先保留账号清单 |
| TikTok 官方账号评论区 | API 权限与区域限制 | 第二阶段接入；先监测公开视频链接与高热内容 |
| Facebook 官方账号评论区 | Page/Graph API 权限 | 需要账号授权或数据服务 |
| Discord 官方社区 | 社区私域/权限/合规 | 不作为 MVP 默认采集；只做授权后的聚合分析 |
| 国内掌盟/掌瓦行为数据 | 内部权限 | 后续需要你或团队协调 |

## 官方文档依据

- Riot 官网列出当前游戏入口，包括 League of Legends、VALORANT、Teamfight Tactics、Wild Rift、Legends of Runeterra、2XKO、Riftbound。
- League 官方社区页列出 Instagram、Twitter/X、Twitch、YouTube、Discord、Reddit 等官方/社区渠道。
- YouTube Data API 的 `commentThreads.list` 支持按 `videoId`、`allThreadsRelatedToChannelId` 等方式获取评论线程，并支持分页。
- X API 的 `conversation_id` 可用于重建帖子回复线程。
- Reddit API 文档提供 `/r/subreddit/comments/article` 获取评论树，`/api/morechildren` 获取更多被折叠评论。
- Riot Developer Portal 说明开发者 key、Data Dragon、VALORANT content API、TFT API 等能力与政策边界。

