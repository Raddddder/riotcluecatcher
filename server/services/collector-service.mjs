import { collectAppStoreReviews, collectOfficialNews, collectReddit, collectRedditComments, collectYoutubeComments, collectYoutubeRss, mergeSignals } from '../collectors.mjs';
import { getSignalFacets, insertSourceStatuses, querySignals, upsertSignals } from '../db.mjs';
import { loadSeeds } from '../seeds.mjs';
import { updateState } from '../store.mjs';

let running = false;

export async function collectNow({ includeComments = true } = {}) {
  if (running) {
    return { ok: false, reason: 'already_running', message: '采集任务正在运行。' };
  }
  running = true;
  const startedAt = new Date().toISOString();
  try {
    const seeds = await loadSeeds();
    const [reddit, youtube, news, appReviews] = await Promise.all([
      collectReddit(seeds.communitySources),
      collectYoutubeRss(seeds.officialAccounts),
      collectOfficialNews(seeds.communitySources),
      collectAppStoreReviews(seeds.userNearSources),
    ]);
    const redditComments = await collectRedditComments(reddit.signals);
    const baseSignals = [...reddit.signals, ...redditComments.signals, ...youtube.signals, ...news.signals, ...appReviews.signals];
    const comments = includeComments ? await collectYoutubeComments(baseSignals) : { signals: [], statuses: [] };
    const incoming = [...baseSignals, ...comments.signals];
    const statuses = [...reddit.statuses, ...redditComments.statuses, ...youtube.statuses, ...news.statuses, ...appReviews.statuses, ...comments.statuses];

    upsertSignals(incoming);
    insertSourceStatuses(statuses);
    const dbSignals = querySignals({ limit: 500 });
    const facets = getSignalFacets();

    await updateState((state) => {
      state.sources = seeds;
      state.signals = dbSignals.length ? dbSignals : mergeSignals(state.signals || [], incoming);
      state.facets = facets;
      state.sourceStatus = statuses;
      state.runs = [
        {
          type: 'collect',
          startedAt,
          finishedAt: new Date().toISOString(),
          ok: true,
          counts: {
            reddit: reddit.signals.length,
            redditComments: redditComments.signals.length,
            youtube: youtube.signals.length,
            officialNews: news.signals.length,
            appStoreReviews: appReviews.signals.length,
            youtubeComments: comments.signals.length,
            totalIncoming: incoming.length,
            totalStored: state.signals.length,
          },
        },
        ...(state.runs || []),
      ].slice(0, 100);
      return state;
    });

    return {
      ok: true,
      reason: 'collect_success',
      message: '真实采集完成。',
      counts: {
        reddit: reddit.signals.length,
        redditComments: redditComments.signals.length,
        youtube: youtube.signals.length,
        officialNews: news.signals.length,
        appStoreReviews: appReviews.signals.length,
        youtubeComments: comments.signals.length,
        totalIncoming: incoming.length,
      },
      statusCounts: {
        ok: statuses.filter((s) => s.status === 'ok').length,
        blocked: statuses.filter((s) => s.status === 'blocked').length,
        error: statuses.filter((s) => s.status === 'error').length,
      },
    };
  } catch (error) {
    await updateState((state) => {
      state.runs = [
        {
          type: 'collect',
          startedAt,
          finishedAt: new Date().toISOString(),
          ok: false,
          error: error.message,
        },
        ...(state.runs || []),
      ].slice(0, 100);
      return state;
    });
    return { ok: false, reason: 'collect_error', message: error.message };
  } finally {
    running = false;
  }
}

export function isCollecting() {
  return running;
}
