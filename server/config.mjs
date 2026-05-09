import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
export const rootDir = resolve(here, '..');
export const paths = {
  resources: resolve(rootDir, 'resources'),
  appData: resolve(rootDir, 'data', 'app'),
  stateFile: resolve(rootDir, 'data', 'app', 'state.json'),
  sqliteFile: resolve(rootDir, 'data', 'app', 'riot_insights.sqlite'),
};

export const config = {
  port: Number(process.env.PORT || 8787),
  collectIntervalMs: Number(process.env.COLLECT_INTERVAL_MS || 5 * 60 * 1000),
  redditLimit: Number(process.env.REDDIT_LIMIT || 12),
  redditCommentPostLimit: Number(process.env.REDDIT_COMMENT_POST_LIMIT || 18),
  redditCommentLimit: Number(process.env.REDDIT_COMMENT_LIMIT || 20),
  youtubeApiKey: process.env.YOUTUBE_API_KEY || '',
  deepseekApiKey: process.env.DEEPSEEK_API_KEY || '',
  deepseekModel: process.env.DEEPSEEK_MODEL || 'deepseek-v4-pro',
  deepseekBaseUrl: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
  userAgent: process.env.USER_AGENT || 'riot-guofu-ai-insights/0.1 real-data',
};
