import { ensureStore } from '../store.mjs';
import { collectNow } from '../services/collector-service.mjs';
import { initDb } from '../db.mjs';

await ensureStore();
await initDb();
console.log(JSON.stringify(await collectNow(), null, 2));
