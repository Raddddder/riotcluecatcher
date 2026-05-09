import { ensureStore } from '../store.mjs';
import { analyzeNow } from '../services/analyzer-service.mjs';
import { initDb } from '../db.mjs';

await ensureStore();
await initDb();
console.log(JSON.stringify(await analyzeNow(), null, 2));
