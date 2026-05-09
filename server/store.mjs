import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { paths } from './config.mjs';

const emptyState = () => ({
  metadata: {
    createdAt: new Date().toISOString(),
    updatedAt: '',
    noMockPolicy: true,
  },
  sources: {
    officialAccounts: [],
    communitySources: [],
    productCapabilities: [],
    userNearSources: [],
  },
  signals: [],
  runs: [],
  sourceStatus: [],
  ai: {
    status: {
      ok: false,
      reason: 'not_run',
      message: '尚未调用真实 AI 分析。',
    },
    metadata: {},
    analysis: null,
  },
});

export async function ensureStore() {
  await mkdir(paths.appData, { recursive: true });
  try {
    await readState();
  } catch {
    await writeState(emptyState());
  }
}

export async function readState() {
  return JSON.parse(await readFile(paths.stateFile, 'utf8'));
}

export async function writeState(state) {
  state.metadata.updatedAt = new Date().toISOString();
  await mkdir(paths.appData, { recursive: true });
  await writeFile(paths.stateFile, JSON.stringify(state, null, 2), 'utf8');
  return state;
}

export async function updateState(mutator) {
  const state = await readState().catch(() => emptyState());
  const next = await mutator(state);
  return writeState(next || state);
}

export async function resetState() {
  return writeState(emptyState());
}
