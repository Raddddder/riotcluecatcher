import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export function decodeHtml(value = '') {
  return String(value)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

export function stripText(value = '') {
  return decodeHtml(String(value).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export function parseCsv(text) {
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
    .filter((r) => r.some((cell) => String(cell).trim()))
    .map((r) => Object.fromEntries(header.map((key, i) => [key, r[i] ?? ''])));
}

export function stableId(...parts) {
  return parts.filter(Boolean).join('::').toLowerCase();
}

export function toIsoFromUnix(seconds) {
  if (!seconds) return '';
  return new Date(Number(seconds) * 1000).toISOString();
}

export function uniqBy(items, keyFn) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = keyFn(item);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

function psEscape(value) {
  return String(value).replace(/'/g, "''");
}

async function fetchTextViaPowerShell(url, headers, originalError) {
  const headerLiteral = Object.entries(headers)
    .map(([key, value]) => `'${psEscape(key)}'='${psEscape(value)}'`)
    .join('; ');
  const command = [
    '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new();',
    "$ProgressPreference='SilentlyContinue';",
    `$headers=@{ ${headerLiteral} };`,
    `$response=Invoke-WebRequest -Uri '${psEscape(url)}' -UseBasicParsing -Headers $headers -TimeoutSec 30;`,
    '$response.Content',
  ].join(' ');
  try {
    const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-Command', command], {
      timeout: 45000,
      maxBuffer: 64 * 1024 * 1024,
    });
    return stdout;
  } catch (error) {
    const first = originalError?.cause?.code || originalError?.code || originalError?.message || 'fetch failed';
    const second = error?.stderr?.trim() || error?.message || 'powershell fallback failed';
    throw new Error(`${first}; powershell fallback: ${second}`);
  }
}

export async function fetchText(url, { headers = {}, forcePowerShell = false, userAgent } = {}) {
  const finalHeaders = {
    'User-Agent': userAgent || 'riot-guofu-ai-insights/0.1 real-data',
    ...headers,
  };
  if (forcePowerShell || /\/\/(www\.)?(reddit|youtube)\.com/i.test(url)) {
    return fetchTextViaPowerShell(url, finalHeaders);
  }
  try {
    const res = await fetch(url, {
      headers: finalHeaders,
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return res.text();
  } catch (error) {
    return fetchTextViaPowerShell(url, finalHeaders, error);
  }
}

export async function fetchJson(url, options = {}) {
  return JSON.parse(await fetchText(url, { ...options, headers: { accept: 'application/json', ...(options.headers || {}) } }));
}
