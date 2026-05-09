import Parser from 'rss-parser';
import { config } from './config.mjs';
import { decodeHtml, fetchJson, fetchText, stableId, stripText, toIsoFromUnix, uniqBy } from './utils.mjs';

const rssParser = new Parser({
  customFields: {
    item: [
      ['media:group', 'mediaGroup'],
      ['yt:videoId', 'videoId'],
    ],
  },
});

function sourceStatus(source, status, message, extra = {}) {
  return {
    sourceId: source.id || source.url || source.name || source.account_name,
    game: source.game || '',
    platform: source.platform || '',
    sourceName: source.name || source.account_name || '',
    status,
    message,
    checkedAt: new Date().toISOString(),
    ...extra,
  };
}

export async function collectReddit(communitySources) {
  const sources = communitySources.filter((s) => s.platform === 'Reddit' && s.url.includes('/r/'));
  const signals = [];
  const statuses = [];

  for (const source of sources) {
    const subreddit = source.url.match(/reddit\.com\/r\/([^/]+)/i)?.[1];
    if (!subreddit) continue;
    const url = `https://www.reddit.com/r/${subreddit}/hot.json?limit=${config.redditLimit}`;
    try {
      const json = await fetchJson(url, { forcePowerShell: true, userAgent: config.userAgent });
      const children = json?.data?.children || [];
      for (const child of children) {
        const d = child.data || {};
        signals.push({
          id: stableId('reddit', subreddit, d.id),
          type: 'reddit_post',
          game: source.game,
          platform: 'Reddit',
          sourceName: d.subreddit_name_prefixed || `r/${subreddit}`,
          title: d.title,
          url: `https://www.reddit.com${d.permalink}`,
          externalUrl: d.url?.startsWith('http') ? d.url : `https://www.reddit.com${d.permalink}`,
          author: d.author,
          score: Number(d.score || 0),
          commentCount: Number(d.num_comments || 0),
          ratio: d.upvote_ratio ?? null,
          publishedAt: toIsoFromUnix(d.created_utc),
          fetchedAt: new Date().toISOString(),
          tags: [d.link_flair_text].filter(Boolean),
          category: '',
          raw: {
            id: d.id,
            stickied: Boolean(d.stickied),
            domain: d.domain,
            subredditSubscribers: d.subreddit_subscribers,
          },
        });
      }
      statuses.push(sourceStatus(source, 'ok', `Fetched ${children.length} Reddit posts`, { url }));
    } catch (error) {
      statuses.push(sourceStatus(source, 'error', error.message, { url }));
    }
  }

  return { signals, statuses };
}

function flattenRedditComments(children = [], out = [], depth = 0) {
  for (const child of children) {
    if (child.kind !== 't1') continue;
    const d = child.data || {};
    if (!d.id || !d.body || d.body === '[deleted]' || d.body === '[removed]') continue;
    out.push({ data: d, depth });
    const replies = d.replies?.data?.children;
    if (Array.isArray(replies)) flattenRedditComments(replies, out, depth + 1);
  }
  return out;
}

export async function collectRedditComments(redditSignals) {
  const posts = redditSignals
    .filter((s) => s.type === 'reddit_post' && s.url.includes('/comments/'))
    .sort((a, b) => (Number(b.score || 0) + Number(b.commentCount || 0) * 3) - (Number(a.score || 0) + Number(a.commentCount || 0) * 3))
    .slice(0, config.redditCommentPostLimit);
  const signals = [];
  const statuses = [];

  for (const post of posts) {
    const url = `${post.url.replace(/\/$/, '')}.json?limit=${config.redditCommentLimit}&sort=top`;
    try {
      const json = await fetchJson(url, { forcePowerShell: true, userAgent: config.userAgent });
      const comments = flattenRedditComments(json?.[1]?.data?.children || []).slice(0, config.redditCommentLimit);
      for (const { data: d, depth } of comments) {
        signals.push({
          id: stableId('reddit_comment', d.id),
          type: 'reddit_comment',
          category: 'user_comment',
          game: post.game,
          platform: 'Reddit',
          sourceName: post.sourceName,
          title: stripText(d.body || '').slice(0, 180),
          body: stripText(d.body || ''),
          url: `${post.url}${d.id ? `?comment=${d.id}` : ''}`,
          externalUrl: post.externalUrl || post.url,
          author: d.author,
          score: Number(d.score || 0),
          commentCount: Number(d.num_comments || 0),
          ratio: null,
          publishedAt: toIsoFromUnix(d.created_utc),
          fetchedAt: new Date().toISOString(),
          tags: ['reddit_comment', `depth_${depth}`],
          raw: {
            id: d.id,
            parentId: d.parent_id,
            linkId: d.link_id,
            postTitle: post.title,
            postUrl: post.url,
            depth,
            body: d.body,
          },
        });
      }
      statuses.push({
        sourceId: stableId('reddit_comments', post.id),
        game: post.game,
        platform: 'Reddit',
        sourceName: post.sourceName,
        status: 'ok',
        message: `Fetched ${comments.length} real Reddit comments`,
        checkedAt: new Date().toISOString(),
        url,
      });
    } catch (error) {
      statuses.push({
        sourceId: stableId('reddit_comments', post.id),
        game: post.game,
        platform: 'Reddit',
        sourceName: post.sourceName,
        status: 'error',
        message: error.message,
        checkedAt: new Date().toISOString(),
        url,
      });
    }
  }
  return { signals, statuses };
}

function knownYoutubeFeed(account) {
  const handle = account.handle_or_channel_id || '';
  const last = account.url.split('/').filter(Boolean).pop() || '';
  const users = new Map([
    ['riotgames', 'RiotGamesInc'],
    ['RiotGamesInc', 'RiotGamesInc'],
    ['@leagueoflegends', 'RiotGamesInc'],
    ['@valorant', 'valorant'],
    ['valorant', 'valorant'],
  ]);
  const user = users.get(handle) || users.get(last);
  if (user) return `https://www.youtube.com/feeds/videos.xml?user=${user}`;
  if (handle.startsWith('UC')) return `https://www.youtube.com/feeds/videos.xml?channel_id=${handle}`;
  if (/youtube\.com\/user\//i.test(account.url)) {
    const legacy = account.url.match(/youtube\.com\/user\/([^/?#]+)/i)?.[1];
    if (legacy) return `https://www.youtube.com/feeds/videos.xml?user=${legacy}`;
  }
  return '';
}

export async function collectYoutubeRss(officialAccounts) {
  const sources = officialAccounts.filter((a) => a.platform === 'YouTube');
  const signals = [];
  const statuses = [];

  for (const account of sources) {
    const feedUrl = knownYoutubeFeed(account);
    if (!feedUrl) {
      statuses.push(sourceStatus(account, 'blocked', 'YouTube RSS feed not resolved without channel ID. No fallback content used.'));
      continue;
    }
    try {
      const xml = await fetchText(feedUrl, { forcePowerShell: true, userAgent: config.userAgent });
      const feed = await rssParser.parseString(xml);
      for (const item of feed.items.slice(0, 12)) {
        const videoId = item.videoId || item.id?.replace('yt:video:', '') || '';
        signals.push({
          id: stableId('youtube', account.account_name, videoId || item.link),
          type: 'youtube_video',
          game: account.game,
          platform: 'YouTube',
          sourceName: account.account_name,
          title: decodeHtml(item.title || ''),
          url: item.link || (videoId ? `https://www.youtube.com/watch?v=${videoId}` : feedUrl),
          externalUrl: item.link || '',
          author: item.author || account.account_name,
          score: null,
          commentCount: null,
          ratio: null,
          publishedAt: item.isoDate || item.pubDate || '',
          fetchedAt: new Date().toISOString(),
          tags: ['official_account'],
          category: 'official_video',
          raw: {
            videoId,
            feedUrl,
            contentSnippet: stripText(item.contentSnippet || item.content || '').slice(0, 400),
          },
        });
      }
      statuses.push(sourceStatus(account, 'ok', `Fetched ${feed.items.length} YouTube RSS items`, { url: feedUrl }));
    } catch (error) {
      statuses.push(sourceStatus(account, 'error', error.message, { url: feedUrl }));
    }
  }

  return { signals, statuses };
}

export async function collectOfficialNews(communitySources) {
  const sources = communitySources.filter((s) => s.platform === 'Official Website' || s.platform === 'Riot Website');
  const signals = [];
  const statuses = [];

  for (const source of sources) {
    try {
      const html = await fetchText(source.url, { userAgent: config.userAgent });
      const origin = new URL(source.url).origin;
      const candidates = [...html.matchAll(/href="([^"]*\/news\/[^"#?]+\/?)"/g)].map((m) => m[1]);
      const urls = uniqBy(candidates, (x) => x).slice(0, 12);
      for (const href of urls) {
        const fullUrl = href.startsWith('http') ? href : `${origin}${href}`;
        const slug = fullUrl.split('/').filter(Boolean).pop() || fullUrl;
        signals.push({
          id: stableId('official_news', fullUrl),
          type: 'official_news',
          game: source.game,
          platform: 'Official Website',
          sourceName: source.name,
          title: decodeHtml(slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())),
          url: fullUrl,
          externalUrl: fullUrl,
          author: source.name,
          score: null,
          commentCount: null,
          ratio: null,
          publishedAt: '',
          fetchedAt: new Date().toISOString(),
          tags: ['official_news'],
          category: 'official_news',
          raw: { sourceUrl: source.url },
        });
      }
      statuses.push(sourceStatus(source, 'ok', `Fetched ${urls.length} official news links`, { url: source.url }));
    } catch (error) {
      statuses.push(sourceStatus(source, 'error', error.message, { url: source.url }));
    }
  }

  return { signals, statuses };
}

export async function collectAppStoreReviews(userNearSources) {
  const sources = userNearSources.filter((s) => s.platform === 'App Store' && s.url);
  const signals = [];
  const statuses = [];
  for (const source of sources) {
    try {
      const json = await fetchJson(source.url, { userAgent: config.userAgent });
      const entries = Array.isArray(json.feed?.entry) ? json.feed.entry : [];
      for (const entry of entries) {
        if (!entry?.id?.label) continue;
        const title = entry.title?.label || '';
        const content = entry.content?.label || '';
        signals.push({
          id: stableId('app_store_review', source.app_id, entry.id.label),
          type: 'app_store_review',
          category: 'product_review',
          game: source.product,
          platform: 'App Store',
          sourceName: source.source_name,
          title: title || stripText(content).slice(0, 80),
          body: content,
          url: entry.link?.attributes?.href || source.url,
          externalUrl: entry.link?.attributes?.href || source.url,
          author: entry.author?.name?.label || '',
          score: Number(entry['im:rating']?.label || 0),
          commentCount: null,
          ratio: null,
          publishedAt: entry.updated?.label ? new Date(entry.updated.label).toISOString() : '',
          fetchedAt: new Date().toISOString(),
          tags: ['app_store_review', `version_${entry['im:version']?.label || 'unknown'}`],
          raw: {
            reviewId: entry.id.label,
            version: entry['im:version']?.label || '',
            rating: entry['im:rating']?.label || '',
          },
        });
      }
      statuses.push(sourceStatus({
        id: stableId('app_store_reviews', source.app_id),
        game: source.product,
        platform: 'App Store',
        name: source.source_name,
      }, 'ok', `Fetched ${entries.length} App Store reviews`, { url: source.url }));
    } catch (error) {
      statuses.push(sourceStatus({
        id: stableId('app_store_reviews', source.app_id),
        game: source.product,
        platform: 'App Store',
        name: source.source_name,
      }, 'error', error.message, { url: source.url }));
    }
  }
  return { signals, statuses };
}

export async function collectYoutubeComments(signals) {
  if (!config.youtubeApiKey) {
    return {
      signals: [],
      statuses: [{
        sourceId: 'youtube_comments',
        platform: 'YouTube',
        status: 'blocked',
        message: 'Missing YOUTUBE_API_KEY. Official video comments are not fetched and not simulated.',
        checkedAt: new Date().toISOString(),
      }],
    };
  }

  const videoSignals = signals.filter((s) => s.type === 'youtube_video' && s.raw?.videoId).slice(0, 10);
  const commentSignals = [];
  const statuses = [];
  for (const video of videoSignals) {
    const url = new URL('https://www.googleapis.com/youtube/v3/commentThreads');
    url.searchParams.set('part', 'snippet,replies');
    url.searchParams.set('videoId', video.raw.videoId);
    url.searchParams.set('maxResults', '25');
    url.searchParams.set('order', 'relevance');
    url.searchParams.set('textFormat', 'plainText');
    url.searchParams.set('key', config.youtubeApiKey);
    try {
      const json = await fetchJson(url.href, { userAgent: config.userAgent });
      for (const item of json.items || []) {
        const snippet = item.snippet?.topLevelComment?.snippet || {};
        commentSignals.push({
          id: stableId('youtube_comment', item.id),
          type: 'youtube_comment',
          game: video.game,
          platform: 'YouTube',
          sourceName: video.sourceName,
          title: stripText(snippet.textDisplay || snippet.textOriginal || '').slice(0, 180),
          url: video.url,
          externalUrl: video.url,
          author: snippet.authorDisplayName || '',
          score: Number(snippet.likeCount || 0),
          commentCount: Number(item.snippet?.totalReplyCount || 0),
          ratio: null,
          publishedAt: snippet.publishedAt || '',
          fetchedAt: new Date().toISOString(),
          tags: ['official_comment'],
          category: 'user_comment',
          raw: {
            videoId: video.raw.videoId,
            videoTitle: video.title,
            text: snippet.textDisplay || snippet.textOriginal || '',
          },
        });
      }
      statuses.push({
        sourceId: stableId('youtube_comments', video.raw.videoId),
        game: video.game,
        platform: 'YouTube',
        sourceName: video.sourceName,
        status: 'ok',
        message: `Fetched ${(json.items || []).length} real YouTube comments`,
        checkedAt: new Date().toISOString(),
        url: video.url,
      });
    } catch (error) {
      statuses.push({
        sourceId: stableId('youtube_comments', video.raw.videoId),
        game: video.game,
        platform: 'YouTube',
        sourceName: video.sourceName,
        status: 'error',
        message: error.message,
        checkedAt: new Date().toISOString(),
        url: video.url,
      });
    }
  }
  return { signals: commentSignals, statuses };
}

export function mergeSignals(existing, incoming) {
  const byId = new Map(existing.map((item) => [item.id, item]));
  for (const item of incoming) {
    const prev = byId.get(item.id);
    byId.set(item.id, prev ? { ...prev, ...item, firstSeenAt: prev.firstSeenAt || prev.fetchedAt } : { ...item, firstSeenAt: item.fetchedAt });
  }
  return [...byId.values()].sort((a, b) => {
    const scoreA = Number(a.score || 0) + Number(a.commentCount || 0) * 3;
    const scoreB = Number(b.score || 0) + Number(b.commentCount || 0) * 3;
    return scoreB - scoreA || String(b.fetchedAt).localeCompare(String(a.fetchedAt));
  }).slice(0, 2000);
}
