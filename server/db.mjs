import { DatabaseSync } from 'node:sqlite';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { paths } from './config.mjs';

let db;

export async function initDb() {
  await mkdir(dirname(paths.sqliteFile), { recursive: true });
  db = new DatabaseSync(paths.sqliteFile);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS signals (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      category TEXT NOT NULL,
      game TEXT,
      platform TEXT,
      source_name TEXT,
      title TEXT NOT NULL,
      body TEXT,
      url TEXT,
      external_url TEXT,
      author TEXT,
      score REAL,
      comment_count INTEGER,
      ratio REAL,
      published_at TEXT,
      fetched_at TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      raw_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_signals_published ON signals(published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_signals_fetched ON signals(fetched_at DESC);
    CREATE INDEX IF NOT EXISTS idx_signals_type_time ON signals(type, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_signals_category_time ON signals(category, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_signals_game_time ON signals(game, published_at DESC);

    CREATE TABLE IF NOT EXISTS source_status (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id TEXT,
      game TEXT,
      platform TEXT,
      source_name TEXT,
      status TEXT NOT NULL,
      message TEXT,
      url TEXT,
      checked_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_source_status_checked ON source_status(checked_at DESC);
    CREATE INDEX IF NOT EXISTS idx_source_status_source ON source_status(source_id, checked_at DESC);
  `);
  return db;
}

export function getDb() {
  if (!db) db = new DatabaseSync(paths.sqliteFile);
  return db;
}

function normalizeSignal(signal) {
  const now = new Date().toISOString();
  return {
    id: signal.id,
    type: signal.type,
    category: signal.category || inferCategory(signal),
    game: signal.game || '',
    platform: signal.platform || '',
    source_name: signal.sourceName || '',
    title: signal.title || '',
    body: signal.body || signal.raw?.text || signal.raw?.contentSnippet || '',
    url: signal.url || '',
    external_url: signal.externalUrl || signal.url || '',
    author: signal.author || '',
    score: signal.score ?? null,
    comment_count: signal.commentCount ?? null,
    ratio: signal.ratio ?? null,
    published_at: signal.publishedAt || '',
    fetched_at: signal.fetchedAt || now,
    first_seen_at: signal.firstSeenAt || signal.fetchedAt || now,
    updated_at: now,
    raw_json: JSON.stringify(signal),
  };
}

export function inferCategory(signal) {
  const text = `${signal.title || ''} ${signal.body || ''} ${(signal.tags || []).join(' ')}`.toLowerCase();
  if (signal.type === 'app_store_review') return 'product_review';
  if (signal.type === 'reddit_comment' || signal.type === 'youtube_comment') return 'user_comment';
  if (/bug|crash|error|server|lag|外挂|作弊|脚本|报错|崩溃/.test(text)) return 'risk_feedback';
  if (/patch|nerf|buff|balance|ranked|版本|削弱|增强|平衡/.test(text)) return 'version_feedback';
  if (/vct|esports|tournament|match|赛|战队|选手/.test(text)) return 'esports';
  if (/skin|bundle|pass|shop|reward|皮肤|通行证|奖励|商城/.test(text)) return 'commerce';
  if (/guide|build|comp|deck|阵容|攻略|教学|数据/.test(text)) return 'guide_strategy';
  if (signal.type === 'official_news') return 'official_news';
  return 'community_trend';
}

export function upsertSignals(signals) {
  if (!signals.length) return 0;
  const database = getDb();
  const stmt = database.prepare(`
    INSERT INTO signals (
      id,type,category,game,platform,source_name,title,body,url,external_url,author,score,comment_count,ratio,published_at,fetched_at,first_seen_at,updated_at,raw_json
    ) VALUES (
      :id,:type,:category,:game,:platform,:source_name,:title,:body,:url,:external_url,:author,:score,:comment_count,:ratio,:published_at,:fetched_at,:first_seen_at,:updated_at,:raw_json
    )
    ON CONFLICT(id) DO UPDATE SET
      category=excluded.category,
      game=excluded.game,
      platform=excluded.platform,
      source_name=excluded.source_name,
      title=excluded.title,
      body=excluded.body,
      url=excluded.url,
      external_url=excluded.external_url,
      author=excluded.author,
      score=excluded.score,
      comment_count=excluded.comment_count,
      ratio=excluded.ratio,
      published_at=excluded.published_at,
      fetched_at=excluded.fetched_at,
      updated_at=excluded.updated_at,
      raw_json=excluded.raw_json
  `);
  database.exec('BEGIN');
  try {
    for (const signal of signals) stmt.run(normalizeSignal(signal));
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
  return signals.length;
}

export function insertSourceStatuses(statuses) {
  if (!statuses.length) return 0;
  const database = getDb();
  const stmt = database.prepare(`
    INSERT INTO source_status (source_id,game,platform,source_name,status,message,url,checked_at)
    VALUES (:source_id,:game,:platform,:source_name,:status,:message,:url,:checked_at)
  `);
  database.exec('BEGIN');
  try {
    for (const status of statuses) {
      stmt.run({
        source_id: status.sourceId || '',
        game: status.game || '',
        platform: status.platform || '',
        source_name: status.sourceName || '',
        status: status.status || '',
        message: status.message || '',
        url: status.url || '',
        checked_at: status.checkedAt || new Date().toISOString(),
      });
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
  return statuses.length;
}

function rowToSignal(row) {
  const raw = JSON.parse(row.raw_json || '{}');
  return {
    ...raw,
    id: row.id,
    type: row.type,
    category: row.category,
    game: row.game,
    platform: row.platform,
    sourceName: row.source_name,
    title: row.title,
    body: row.body,
    url: row.url,
    externalUrl: row.external_url,
    author: row.author,
    score: row.score,
    commentCount: row.comment_count,
    ratio: row.ratio,
    publishedAt: row.published_at,
    fetchedAt: row.fetched_at,
    firstSeenAt: row.first_seen_at,
  };
}

export function querySignals({ type, category, game, q, limit = 200, offset = 0 } = {}) {
  const clauses = [];
  const params = {};
  if (type && type !== 'all') {
    clauses.push('type = :type');
    params.type = type;
  }
  if (category && category !== 'all') {
    clauses.push('category = :category');
    params.category = category;
  }
  if (game && game !== 'all') {
    clauses.push('game = :game');
    params.game = game;
  }
  if (q) {
    clauses.push('(title LIKE :q OR body LIKE :q OR source_name LIKE :q OR game LIKE :q)');
    params.q = `%${q}%`;
  }
  params.limit = Math.min(Number(limit) || 200, 500);
  params.offset = Number(offset) || 0;
  const sql = `
    SELECT * FROM signals
    ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''}
    ORDER BY COALESCE(NULLIF(published_at,''), fetched_at) DESC
    LIMIT :limit OFFSET :offset
  `;
  return getDb().prepare(sql).all(params).map(rowToSignal);
}

export function getSignalFacets() {
  const database = getDb();
  return {
    byType: database.prepare('SELECT type, COUNT(*) count FROM signals GROUP BY type ORDER BY count DESC').all(),
    byCategory: database.prepare('SELECT category, COUNT(*) count FROM signals GROUP BY category ORDER BY count DESC').all(),
    byGame: database.prepare('SELECT game, COUNT(*) count FROM signals GROUP BY game ORDER BY count DESC').all(),
    byDay: database.prepare(`
      SELECT substr(COALESCE(NULLIF(published_at,''), fetched_at), 1, 10) day, COUNT(*) count
      FROM signals
      GROUP BY day
      ORDER BY day DESC
      LIMIT 30
    `).all(),
  };
}

export function getLatestSourceStatuses(limit = 100) {
  return getDb().prepare(`
    SELECT * FROM source_status
    ORDER BY checked_at DESC
    LIMIT ?
  `).all(limit).map((row) => ({
    sourceId: row.source_id,
    game: row.game,
    platform: row.platform,
    sourceName: row.source_name,
    status: row.status,
    message: row.message,
    url: row.url,
    checkedAt: row.checked_at,
  }));
}
