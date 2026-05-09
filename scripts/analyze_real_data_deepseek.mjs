import { readFile, writeFile } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const DATA_DIR = new URL('../data/real/', import.meta.url);
const API_KEY = process.env.DEEPSEEK_API_KEY || '';
const MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-v4-pro';
const BASE_URL = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com';
const ENABLE_THINKING = process.env.DEEPSEEK_THINKING === '1';
const now = new Date().toISOString();

function pickFields(items, fields, limit) {
  return items.slice(0, limit).map((item, index) => {
    const out = { local_index: index + 1 };
    for (const field of fields) out[field] = item[field];
    return out;
  });
}

function compactInput(realData) {
  const reddit = [...(realData.collected?.reddit_posts || [])]
    .sort((a, b) => (b.observed_score || 0) - (a.observed_score || 0));
  const youtube = [...(realData.collected?.youtube_videos || [])]
    .sort((a, b) => (b.views || 0) - (a.views || 0));
  const news = realData.collected?.official_news || [];
  const capabilities = realData.sources?.product_capabilities || [];

  return {
    generated_at: realData.metadata?.generated_at,
    no_mock_policy: realData.metadata?.no_mock_policy,
    counts: realData.status?.counts,
    reddit_posts: pickFields(
      reddit,
      ['game', 'subreddit', 'title', 'permalink', 'score', 'num_comments', 'upvote_ratio', 'flair', 'observed_rank', 'observed_score'],
      30
    ),
    youtube_videos: pickFields(
      youtube,
      ['game', 'account_name', 'title', 'url', 'published', 'views', 'rating_count'],
      20
    ),
    official_news: pickFields(
      news,
      ['game', 'source', 'title', 'url'],
      30
    ),
    product_capabilities: pickFields(
      capabilities,
      ['product', 'module', 'capability', 'evidence_url', 'confidence', 'notes'],
      30
    ),
    missing_data_status: {
      youtube_comments: realData.status?.youtube_comments,
      error_counts: Object.fromEntries(
        Object.entries(realData.status?.errors || {}).map(([key, value]) => [key, Array.isArray(value) ? value.length : 0])
      ),
    },
  };
}

function buildMessages(input) {
  const system = `
你是一个面向掌盟、掌瓦产品策划的 AI 产品洞察 Agent。

硬性规则：
1. 只能基于用户提供的真实数据做判断。
2. 不允许编造数据、评论、热度、情绪比例、API 返回、用户反馈或内部能力。
3. 如果证据不足，必须写“证据不足”或“需要补充真实数据”。
4. 所有机会卡必须引用输入数据中的真实 URL 或真实来源字段。
5. 输出必须是严格 JSON，不要 markdown，不要解释过程。

请产出中文 JSON，字段结构如下：
{
  "summary": {
    "model_role": "string",
    "data_boundary": "string",
    "top_findings": ["string"]
  },
  "opportunity_cards": [
    {
      "title": "string",
      "fit_product": "掌盟|掌瓦|双端|证据不足",
      "related_game": "string",
      "signal_type": "Reddit|YouTube|OfficialNews|Mixed",
      "user_need_hypothesis": "string",
      "recommended_product_form": "string",
      "evidence": [
        {"source": "string", "title": "string", "url": "string"}
      ],
      "confidence": "high|medium|low",
      "why_not_mock": "string",
      "missing_data_needed": ["string"],
      "suggested_metrics": ["string"]
    }
  ],
  "risk_notes": [
    {
      "risk": "string",
      "evidence": [{"source": "string", "title": "string", "url": "string"}],
      "recommendation": "string"
    }
  ],
  "data_gaps": ["string"],
  "next_real_collection_steps": ["string"]
}`;

  const user = `下面是 no-mock 真实采集数据，请只基于这些数据输出 json。最多输出 5 张 opportunity_cards、5 条 risk_notes、8 条 data_gaps、8 条 next_real_collection_steps。不要输出 markdown，不要输出 JSON 之外的任何字符：\n${JSON.stringify(input)}`;
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

async function callDeepSeek(messages) {
  const body = {
    model: MODEL,
    messages,
    response_format: { type: 'json_object' },
    max_tokens: 12000,
    stream: false,
  };
  if (ENABLE_THINKING) {
    body.thinking = { type: 'enabled' };
    body.reasoning_effort = 'high';
  }
  const res = await fetch(`${BASE_URL.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText}: ${text.slice(0, 1200)}`);
  }
  const raw = JSON.parse(text);
  const content = raw.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(`DeepSeek returned empty content: ${text.slice(0, 1200)}`);
  }
  let parsed;
  try {
    parsed = parseJsonContent(content);
  } catch (error) {
    error.message = `${error.message}; finish_reason=${raw.choices?.[0]?.finish_reason || 'unknown'}; content_length=${content.length}; content_start=${content.slice(0, 300)}; content_end=${content.slice(-300)}`;
    throw error;
  }
  return {
    raw,
    parsed,
  };
}

function parseJsonContent(content) {
  try {
    return JSON.parse(content);
  } catch {
    const stripped = content
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    try {
      return JSON.parse(stripped);
    } catch {
      const start = stripped.indexOf('{');
      const end = stripped.lastIndexOf('}');
      if (start >= 0 && end > start) {
        return JSON.parse(stripped.slice(start, end + 1));
      }
      throw new Error(`DeepSeek content was not valid JSON. First 500 chars: ${content.slice(0, 500)}`);
    }
  }
}

async function writeAnalysis(payload) {
  await writeFile(new URL('ai_analysis.json', DATA_DIR), JSON.stringify(payload, null, 2), 'utf8');
  await writeFile(
    new URL('ai_analysis.js', DATA_DIR),
    `window.__RIOT_AI_ANALYSIS__ = ${JSON.stringify(payload, null, 2).replace(/<\/script/gi, '<\\/script')};\n`,
    'utf8'
  );
}

async function main() {
  const realData = JSON.parse(await readFile(new URL('latest.json', DATA_DIR), 'utf8'));
  if (!API_KEY) {
    const payload = {
      metadata: {
        generated_at: now,
        no_mock_policy: true,
        model: MODEL,
        api_called: false,
      },
      status: {
        ok: false,
        reason: 'missing_env_DEEPSEEK_API_KEY',
        message: '未设置 DEEPSEEK_API_KEY，不调用 DeepSeek，不生成 AI 机会卡。',
      },
      analysis: null,
    };
    await writeAnalysis(payload);
    console.log(JSON.stringify(payload.status, null, 2));
    return;
  }

  const input = compactInput(realData);
  const messages = buildMessages(input);
  try {
    const result = await callDeepSeek(messages);
    const payload = {
      metadata: {
        generated_at: now,
        no_mock_policy: true,
        model: MODEL,
        base_url: BASE_URL,
        thinking_enabled: ENABLE_THINKING,
        api_called: true,
        input_counts: input.counts,
        usage: result.raw.usage || null,
      },
      status: {
        ok: true,
        reason: 'deepseek_api_success',
        message: `已使用 ${MODEL} 对真实采集数据生成 AI 分析。`,
      },
      analysis: result.parsed,
    };
    await writeAnalysis(payload);
    console.log(JSON.stringify(payload.status, null, 2));
  } catch (error) {
    const payload = {
      metadata: {
        generated_at: now,
        no_mock_policy: true,
        model: MODEL,
        base_url: BASE_URL,
        thinking_enabled: ENABLE_THINKING,
        api_called: true,
      },
      status: {
        ok: false,
        reason: 'deepseek_api_error',
        message: error.message,
      },
      analysis: null,
    };
    await writeAnalysis(payload);
    console.error(JSON.stringify(payload.status, null, 2));
    process.exitCode = 1;
  }
}

main();
