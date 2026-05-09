import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const ROOT = new URL('../', import.meta.url);
const OUT_DIR = new URL('../data/real/', import.meta.url);
const USER_AGENT = 'riot-guofu-insights-no-mock/0.1 (+local prototype)';
const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY || '';
const RESOLVE_YOUTUBE_HANDLES = process.env.RESOLVE_YOUTUBE_HANDLES === '1';
const execFileAsync = promisify(execFile);
const YOUTUBE_USER_FEEDS = new Map([
  ['riotgames', 'RiotGamesInc'],
  ['RiotGamesInc', 'RiotGamesInc'],
  ['@leagueoflegends', 'RiotGamesInc'],
  ['@valorant', 'valorant'],
]);

const now = new Date().toISOString();

function resolve(path) {
  return new URL(path, ROOT);
}

function decodeHtml(value = '') {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/')
    .replace(/&nbsp;/g, ' ');
}

function stripTags(value = '') {
  return decodeHtml(value.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (quoted) {
      if (ch === '"' && next === '"') {
        value += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        value += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(value);
      value = '';
    } else if (ch === '\n') {
      row.push(value.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      value = '';
    } else {
      value += ch;
    }
  }
  if (value.length || row.length) {
    row.push(value.replace(/\r$/, ''));
    rows.push(row);
  }
  const header = rows.shift() || [];
  return rows
    .filter((r) => r.some((cell) => cell.trim()))
    .map((r) => Object.fromEntries(header.map((key, i) => [key, r[i] ?? ''])));
}

async function fetchText(url, options = {}) {
  if (/\/\/(www\.)?(reddit|youtube)\.com/i.test(url) || /\/\/i\d?\.ytimg\.com/i.test(url)) {
    return fetchTextViaPowerShell(url, options.headers || {});
  }
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': USER_AGENT, ...(options.headers || {}) },
      signal: AbortSignal.timeout(10000),
      ...options,
    });
    if (!res.ok) {
      throw new Error(`${res.status} ${res.statusText}`);
    }
    return res.text();
  } catch (error) {
    return fetchTextViaPowerShell(url, options.headers || {}, error);
  }
}

async function fetchJson(url, options = {}) {
  const text = await fetchText(url, {
    ...options,
    headers: {
      accept: 'application/json',
      ...(options.headers || {}),
    },
  });
  return JSON.parse(text);
}

function escapePowerShellSingleQuoted(value) {
  return String(value).replace(/'/g, "''");
}

async function fetchTextViaPowerShell(url, headers = {}, originalError) {
  const headerPairs = {
    'User-Agent': USER_AGENT,
    ...headers,
  };
  const headerLiteral = Object.entries(headerPairs)
    .map(([key, value]) => `'${escapePowerShellSingleQuoted(key)}'='${escapePowerShellSingleQuoted(value)}'`)
    .join('; ');
  const command = [
    '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new();',
    "$ProgressPreference = 'SilentlyContinue';",
    `$headers = @{ ${headerLiteral} };`,
    `$response = Invoke-WebRequest -Uri '${escapePowerShellSingleQuoted(url)}' -UseBasicParsing -Headers $headers;`,
    '$response.Content',
  ].join(' ');
  try {
    const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-Command', command], {
      maxBuffer: 64 * 1024 * 1024,
      timeout: 25000,
    });
    return stdout;
  } catch (fallbackError) {
    const first = originalError?.cause?.code || originalError?.code || originalError?.message || 'fetch failed';
    const second = fallbackError?.stderr?.trim() || fallbackError?.message || 'powershell fallback failed';
    throw new Error(`${first}; powershell fallback: ${second}`);
  }
}

function uniqBy(list, keyFn) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = keyFn(item);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

async function collectReddit(sources) {
  const redditSources = sources.filter((s) => s.platform === 'Reddit' && s.url.includes('/r/'));
  const posts = [];
  const errors = [];

  for (const source of redditSources) {
    const match = source.url.match(/reddit\.com\/r\/([^/]+)/i);
    if (!match) continue;
    const subreddit = match[1];
    const url = `https://www.reddit.com/r/${subreddit}/hot.json?limit=10`;
    try {
      const json = await fetchJson(url);
      for (const child of json?.data?.children || []) {
        const d = child.data || {};
        posts.push({
          source: source.name,
          game: source.game,
          subreddit: d.subreddit_name_prefixed || `r/${subreddit}`,
          id: d.id,
          title: d.title,
          url: d.url?.startsWith('http') ? d.url : `https://www.reddit.com${d.permalink}`,
          permalink: `https://www.reddit.com${d.permalink}`,
          author: d.author,
          score: d.score,
          upvote_ratio: d.upvote_ratio,
          num_comments: d.num_comments,
          created_utc: d.created_utc,
          flair: d.link_flair_text || '',
          stickied: Boolean(d.stickied),
          is_self: Boolean(d.is_self),
          text_excerpt: stripTags(d.selftext || '').slice(0, 280),
          fetched_at: now,
        });
      }
    } catch (error) {
      errors.push({ source: source.name, url, error: error.message, fetched_at: now });
    }
  }

  return { posts, errors };
}

async function resolveYoutubeFeedUrl(account) {
  if (account.handle_or_channel_id?.startsWith('UC')) {
    return `https://www.youtube.com/feeds/videos.xml?channel_id=${account.handle_or_channel_id}`;
  }
  const knownUser = YOUTUBE_USER_FEEDS.get(account.handle_or_channel_id) || YOUTUBE_USER_FEEDS.get(account.url.split('/').filter(Boolean).pop());
  if (knownUser) {
    return `https://www.youtube.com/feeds/videos.xml?user=${knownUser}`;
  }
  if (/youtube\.com\/user\//i.test(account.url)) {
    const user = account.url.match(/youtube\.com\/user\/([^/?#]+)/i)?.[1];
    if (user) return `https://www.youtube.com/feeds/videos.xml?user=${user}`;
  }
  if (account.url.includes('youtube.com/riotgames')) {
    return 'https://www.youtube.com/feeds/videos.xml?user=RiotGamesInc';
  }
  if (account.handle_or_channel_id?.startsWith('@')) {
    const userCandidate = account.handle_or_channel_id.slice(1);
    const candidateUrl = `https://www.youtube.com/feeds/videos.xml?user=${userCandidate}`;
    try {
      await fetchText(candidateUrl);
      return candidateUrl;
    } catch {
      // Not every handle is an old YouTube username. Leave unresolved unless explicitly requested.
    }
  }
  if (!RESOLVE_YOUTUBE_HANDLES) {
    return '';
  }
  try {
    const html = await fetchText(account.url);
    const channelId =
      html.match(/"channelId":"(UC[^"]+)"/)?.[1] ||
      html.match(/<meta itemprop="channelId" content="(UC[^"]+)"/)?.[1] ||
      html.match(/https:\/\/www\.youtube\.com\/feeds\/videos\.xml\?channel_id=(UC[^"&]+)/)?.[1];
    if (channelId) {
      return `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
    }
  } catch {
    return '';
  }
  return '';
}

function parseYoutubeFeed(xml, account, feedUrl) {
  const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => m[1]);
  return entries.map((entry) => {
    const pick = (pattern) => decodeHtml(entry.match(pattern)?.[1] || '');
    const videoId = pick(/<yt:videoId>([^<]+)<\/yt:videoId>/);
    const title = pick(/<title>([\s\S]*?)<\/title>/);
    const published = pick(/<published>([^<]+)<\/published>/);
    const updated = pick(/<updated>([^<]+)<\/updated>/);
    const description = stripTags(pick(/<media:description>([\s\S]*?)<\/media:description>/)).slice(0, 500);
    const thumbnail = pick(/<media:thumbnail url="([^"]+)"/);
    const views = Number(pick(/<media:statistics views="([^"]+)"/)) || null;
    const ratingCount = Number(pick(/<media:starRating count="([^"]+)"/)) || null;
    return {
      game: account.game,
      account_name: account.account_name,
      platform: 'YouTube',
      video_id: videoId,
      title,
      url: videoId ? `https://www.youtube.com/watch?v=${videoId}` : '',
      published,
      updated,
      description,
      thumbnail,
      views,
      rating_count: ratingCount,
      feed_url: feedUrl,
      fetched_at: now,
    };
  });
}

async function collectYoutube(accounts) {
  const youtubeAccounts = accounts.filter((a) => a.platform === 'YouTube');
  const videos = [];
  const errors = [];
  const feedUrls = [];

  for (const account of youtubeAccounts) {
    const feedUrl = await resolveYoutubeFeedUrl(account);
    if (!feedUrl) {
      errors.push({ account: account.account_name, url: account.url, error: 'feed_not_resolved', fetched_at: now });
      continue;
    }
    try {
      const xml = await fetchText(feedUrl);
      feedUrls.push({ account: account.account_name, game: account.game, feed_url: feedUrl });
      videos.push(...parseYoutubeFeed(xml, account, feedUrl).slice(0, 10));
    } catch (error) {
      errors.push({ account: account.account_name, url: feedUrl, error: error.message, fetched_at: now });
    }
  }

  return { videos, errors, feedUrls };
}

async function collectYoutubeComments(videos) {
  if (!YOUTUBE_API_KEY) {
    return {
      comments: [],
      status: {
        available: false,
        reason: 'missing_env_YOUTUBE_API_KEY',
        message: '未设置 YOUTUBE_API_KEY，不采集官方账号评论区，不使用模拟评论。',
      },
      errors: [],
    };
  }

  const comments = [];
  const errors = [];
  for (const video of videos.slice(0, 12)) {
    if (!video.video_id) continue;
    const url = new URL('https://www.googleapis.com/youtube/v3/commentThreads');
    url.searchParams.set('part', 'snippet,replies');
    url.searchParams.set('videoId', video.video_id);
    url.searchParams.set('maxResults', '20');
    url.searchParams.set('order', 'relevance');
    url.searchParams.set('textFormat', 'plainText');
    url.searchParams.set('key', YOUTUBE_API_KEY);
    try {
      const json = await fetchJson(url.href);
      for (const item of json.items || []) {
        const s = item.snippet?.topLevelComment?.snippet || {};
        comments.push({
          platform: 'YouTube',
          game: video.game,
          account_name: video.account_name,
          video_id: video.video_id,
          video_title: video.title,
          video_url: video.url,
          comment_id: item.id,
          author_display_name: s.authorDisplayName || '',
          text: s.textDisplay || s.textOriginal || '',
          like_count: s.likeCount ?? null,
          published_at: s.publishedAt || '',
          updated_at: s.updatedAt || '',
          total_reply_count: item.snippet?.totalReplyCount ?? null,
          fetched_at: now,
        });
      }
    } catch (error) {
      errors.push({ video_id: video.video_id, video_url: video.url, error: error.message, fetched_at: now });
    }
  }
  return {
    comments,
    status: {
      available: true,
      reason: 'YOUTUBE_API_KEY_present',
      message: '已使用 YouTube Data API 采集真实评论。',
    },
    errors,
  };
}

async function collectOfficialNews(sources) {
  const newsSources = sources.filter((s) => s.platform === 'Official Website' || s.platform === 'Riot Website');
  const articles = [];
  const errors = [];
  for (const source of newsSources) {
    try {
      const html = await fetchText(source.url);
      const origin = new URL(source.url).origin;
      const candidates = [...html.matchAll(/href="([^"]*\/news\/[^"#?]+\/?)"/g)].map((m) => m[1]);
      const urls = uniqBy(candidates, (u) => u).slice(0, 12);
      for (const href of urls) {
        const fullUrl = href.startsWith('http') ? href : `${origin}${href}`;
        const slug = fullUrl.split('/').filter(Boolean).pop() || fullUrl;
        const title = decodeHtml(
          slug
            .replace(/-/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase())
        );
        articles.push({
          game: source.game,
          source: source.name,
          title,
          url: fullUrl,
          source_url: source.url,
          fetched_at: now,
        });
      }
    } catch (error) {
      errors.push({ source: source.name, url: source.url, error: error.message, fetched_at: now });
    }
  }
  return { articles: uniqBy(articles, (a) => a.url), errors };
}

async function collectDataDragon() {
  try {
    const versions = await fetchJson('https://ddragon.leagueoflegends.com/api/versions.json');
    const latest = versions[0];
    const champions = await fetchJson(`https://ddragon.leagueoflegends.com/cdn/${latest}/data/en_US/champion.json`);
    const list = Object.values(champions.data || {}).map((c) => ({
      game: '英雄联盟',
      entity_type: 'champion',
      id: c.id,
      key: c.key,
      en_name: c.name,
      title: c.title,
      tags: c.tags || [],
      version: latest,
      source_url: `https://ddragon.leagueoflegends.com/cdn/${latest}/data/en_US/champion.json`,
      fetched_at: now,
    }));
    return { latest_version: latest, champions: list, errors: [] };
  } catch (error) {
    return { latest_version: '', champions: [], errors: [{ error: error.message, fetched_at: now }] };
  }
}

function calculateRedditRank(posts) {
  return [...posts]
    .sort((a, b) => (b.score + b.num_comments * 3) - (a.score + a.num_comments * 3))
    .map((post, index) => ({
      ...post,
      observed_rank: index + 1,
      observed_score: post.score + post.num_comments * 3,
      rank_formula: 'reddit_score + reddit_comment_count * 3',
    }));
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const [accountsCsv, sourcesCsv, capabilitiesCsv] = await Promise.all([
    readFile(resolve('resources/public_seed_official_accounts.csv'), 'utf8'),
    readFile(resolve('resources/public_seed_community_sources.csv'), 'utf8'),
    readFile(resolve('resources/public_researched_product_capabilities.csv'), 'utf8'),
  ]);

  const officialAccounts = parseCsv(accountsCsv);
  const communitySources = parseCsv(sourcesCsv);
  const productCapabilities = parseCsv(capabilitiesCsv);

  const [reddit, youtube, news, dataDragon] = await Promise.all([
    collectReddit(communitySources),
    collectYoutube(officialAccounts),
    collectOfficialNews(communitySources),
    collectDataDragon(),
  ]);
  const youtubeComments = await collectYoutubeComments(youtube.videos);

  const output = {
    metadata: {
      generated_at: now,
      no_mock_policy: true,
      description: 'This file contains only data fetched from public real endpoints or documented public source tables. Missing keyed APIs are left empty.',
      environment: {
        youtube_api_key_present: Boolean(YOUTUBE_API_KEY),
      },
    },
    sources: {
      official_accounts: officialAccounts,
      community_sources: communitySources,
      product_capabilities: productCapabilities,
    },
    collected: {
      reddit_posts: calculateRedditRank(reddit.posts),
      youtube_videos: youtube.videos,
      youtube_comments: youtubeComments.comments,
      official_news: news.articles,
      lol_champions: dataDragon.champions,
    },
    status: {
      youtube_comments: youtubeComments.status,
      counts: {
        official_accounts: officialAccounts.length,
        community_sources: communitySources.length,
        product_capabilities: productCapabilities.length,
        reddit_posts: reddit.posts.length,
        youtube_videos: youtube.videos.length,
        youtube_comments: youtubeComments.comments.length,
        official_news: news.articles.length,
        lol_champions: dataDragon.champions.length,
      },
      errors: {
        reddit: reddit.errors,
        youtube: youtube.errors,
        youtube_comments: youtubeComments.errors,
        news: news.errors,
        data_dragon: dataDragon.errors,
      },
    },
  };

  await writeFile(new URL('latest.json', OUT_DIR), JSON.stringify(output, null, 2), 'utf8');
  await writeFile(
    new URL('latest.js', OUT_DIR),
    `window.__RIOT_REAL_DATA__ = ${JSON.stringify(output, null, 2).replace(/<\/script/gi, '<\\/script')};\n`,
    'utf8'
  );
  await writeFile(
    new URL('collection-summary.md', OUT_DIR),
    [
      '# Real Data Collection Summary',
      '',
      `Generated at: ${now}`,
      '',
      '| Dataset | Count |',
      '|---|---:|',
      ...Object.entries(output.status.counts).map(([key, count]) => `| ${key} | ${count} |`),
      '',
      `YouTube comments: ${youtubeComments.status.message}`,
      '',
    ].join('\n'),
    'utf8'
  );

  console.log(JSON.stringify(output.status.counts, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
