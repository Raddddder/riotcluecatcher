import express from 'express';
import cors from 'cors';
import { config } from './config.mjs';
import { ensureStore, readState, resetState } from './store.mjs';
import { getSignalFacets, querySignals } from './db.mjs';
import { initDb } from './db.mjs';
import { collectNow, isCollecting } from './services/collector-service.mjs';
import { analyzeNow, isAnalyzing } from './services/analyzer-service.mjs';
import { askPet, streamPetAnswer, streamProjectAssistant } from './services/ask-service.mjs';

await ensureStore();
await initDb();

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const clients = new Set();
let lastCollectStarted = null;

function publicRuntime() {
  return {
    realDataPolicy: true,
    collecting: isCollecting(),
    analyzing: isAnalyzing(),
    aiConfigured: Boolean(config.deepseekApiKey),
    commentAccessConfigured: Boolean(config.youtubeApiKey),
    collectIntervalMs: config.collectIntervalMs,
    lastCollectStarted,
  };
}

async function broadcast() {
  const state = await readState();
  const payload = JSON.stringify({ type: 'state', runtime: publicRuntime(), state });
  for (const res of clients) {
    res.write(`data: ${payload}\n\n`);
  }
}

app.get('/api/health', async (_req, res) => {
  res.json({ ok: true, runtime: publicRuntime() });
});

app.get('/api/state', async (_req, res) => {
  res.json({ runtime: publicRuntime(), state: await readState() });
});

app.get('/api/signals', async (req, res) => {
  res.json({
    runtime: publicRuntime(),
    signals: querySignals({
      type: req.query.type,
      category: req.query.category,
      game: req.query.game,
      q: req.query.q,
      limit: req.query.limit,
      offset: req.query.offset,
    }),
    facets: getSignalFacets(),
  });
});

app.post('/api/collect', async (_req, res) => {
  lastCollectStarted = new Date().toISOString();
  const result = await collectNow();
  await broadcast();
  res.json({ runtime: publicRuntime(), result, state: await readState() });
});

app.post('/api/analyze', async (_req, res) => {
  const result = await analyzeNow();
  await broadcast();
  res.json({ runtime: publicRuntime(), result, state: await readState() });
});

app.post('/api/ask', async (req, res) => {
  try {
    const result = await askPet(req.body?.question);
    res.json({ runtime: publicRuntime(), result });
  } catch (error) {
    res.status(500).json({
      runtime: publicRuntime(),
      result: {
        ok: false,
        reason: 'ask_error',
        message: error.message,
      },
    });
  }
});

function writeStreamEvent(res, event, data) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

async function runTextStream(req, res, runner) {
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  try {
    await runner({
      onToken: (token) => writeStreamEvent(res, 'token', { token }),
      onDone: (payload) => {
        writeStreamEvent(res, 'done', payload);
        res.end();
      },
      onError: (error) => {
        writeStreamEvent(res, 'error', error);
        res.end();
      },
    });
  } catch (error) {
    writeStreamEvent(res, 'error', { reason: 'stream_error', message: error.message });
    res.end();
  }
}

app.post('/api/ask/stream', async (req, res) => {
  await runTextStream(req, res, (handlers) => streamPetAnswer(req.body?.question, handlers));
});

app.post('/api/project/ask/stream', async (req, res) => {
  await runTextStream(req, res, (handlers) => streamProjectAssistant(req.body?.question, req.body?.workspace, handlers));
});

app.post('/api/reset', async (_req, res) => {
  await resetState();
  await broadcast();
  res.json({ runtime: publicRuntime(), state: await readState() });
});

app.get('/api/events', async (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.flushHeaders?.();
  clients.add(res);
  const state = await readState();
  res.write(`data: ${JSON.stringify({ type: 'state', runtime: publicRuntime(), state })}\n\n`);
  req.on('close', () => clients.delete(res));
});

setInterval(async () => {
  if (isCollecting()) return;
  lastCollectStarted = new Date().toISOString();
  const result = await collectNow();
  console.log('[collect]', result);
  await broadcast();
}, config.collectIntervalMs).unref();

app.listen(config.port, async () => {
  console.log(`Riot insights API running at http://127.0.0.1:${config.port}`);
  const state = await readState();
  if (!state.runs?.length) {
    lastCollectStarted = new Date().toISOString();
    collectNow().then(async (result) => {
      console.log('[initial collect]', result);
      await broadcast();
    });
  }
});
