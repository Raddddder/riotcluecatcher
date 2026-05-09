import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { paths } from './config.mjs';
import { parseCsv } from './utils.mjs';

async function readCsvFile(name) {
  const content = await readFile(resolve(paths.resources, name), 'utf8');
  return parseCsv(content);
}

export async function loadSeeds() {
  const [officialAccounts, communitySources, productCapabilities, userNearSources] = await Promise.all([
    readCsvFile('public_seed_official_accounts.csv'),
    readCsvFile('public_seed_community_sources.csv'),
    readCsvFile('public_researched_product_capabilities.csv'),
    readCsvFile('public_user_near_sources.csv'),
  ]);
  return { officialAccounts, communitySources, productCapabilities, userNearSources };
}
