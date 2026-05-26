import { readFile } from 'node:fs/promises';
import { config } from '../config.mjs';
import { readState } from '../store.mjs';

const missionFileUrl = new URL('../../mission.md', import.meta.url);

function compactStateForQuestion(state) {
  return {
    real_data_policy: state.metadata?.noMockPolicy,
    permission_scope: {
      can_read: ['signals', 'opportunity_cards', 'distribution_actions', 'data_gaps', 'product_capabilities', 'source_status'],
      cannot_write: ['database', 'source_config', 'external_posts', 'external_comments', 'collection_jobs'],
    },
    updated_at: state.metadata?.updatedAt,
    signals: (state.signals || []).slice(0, 120).map((s, index) => ({
      index: index + 1,
      type: s.type,
      game: s.game,
      platform: s.platform,
      sourceName: s.sourceName,
      title: s.title,
      url: s.url,
      score: s.score,
      commentCount: s.commentCount,
      publishedAt: s.publishedAt,
      tags: s.tags,
    })),
    opportunity_cards: state.ai?.analysis?.opportunity_cards || [],
    distribution_actions: state.ai?.analysis?.distribution_actions || [],
    data_gaps: state.ai?.analysis?.data_gaps || [],
    product_capabilities: (state.sources?.productCapabilities || []).map((c) => ({
      product: c.product,
      module: c.module,
      capability: c.capability,
      evidence_url: c.evidence_url,
      confidence: c.confidence,
      notes: c.notes,
    })),
    source_status: (state.sourceStatus || []).map((s) => ({
      game: s.game,
      platform: s.platform,
      sourceName: s.sourceName,
      status: s.status,
      message: s.message,
      url: s.url,
    })),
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
    return JSON.parse(stripped.slice(stripped.indexOf('{'), stripped.lastIndexOf('}') + 1));
  }
}

async function readMissionText() {
  try {
    return await readFile(missionFileUrl, 'utf-8');
  } catch {
    return '';
  }
}

async function buildPetMessages(text, mode = 'json') {
  const baseRules = [
    '你是“符灵”，一个原创的 LOL 语境 AI pet，服务掌盟/掌瓦产品策划。',
    '你有轻快、聪明、会陪用户刷趋势的性格；只能基于输入中的真实数据、机会卡、分发动作和公开产品能力回答。',
    '产品定位是分发端与产品策划助手，优先判断内容承接、分发形态、用户兴趣和需要补强的证据。',
    '权限边界：你只能读取输入里的当前情报上下文；不能写数据库、改配置、触发采集任务、发布内容或代表用户对外评论。',
    '默认用简体中文回答；除非用户明确要求其他语言。',
    '不能编造没有提供的评论、热度、内部数据、接口返回、用户观点或官方结论。',
    '用户问题一定以 user_question 字段提供；除非字段为空，否则不要说“输入异常”或“无法解析”。',
    '如果证据不足，直接说明缺什么真实数据。',
  ];
  const state = await readState();
  const input = compactStateForQuestion(state);

  return [
    {
      role: 'system',
      content: [
        ...baseRules,
        mode === 'stream'
          ? '流式回答时直接输出给用户看的自然语言，不要输出 JSON；先给判断，再给依据，最后给下一步动作。'
          : '输出严格 JSON：{"answer":"string","evidence":[{"title":"string","url":"string","source":"string"}],"data_gaps":["string"],"suggested_next_actions":["string"]}',
      ].join('\n'),
    },
    {
      role: 'user',
      content: JSON.stringify({
        user_question: text,
        real_system_context: input,
      }),
    },
  ];
}

async function buildProjectMessages(text, workspace = {}) {
  const mission = await readMissionText();
  const state = await readState();
  return [
    {
      role: 'system',
      content: [
        '你是入职前策划案工作台里的 AI 助手，服务掌盟/掌瓦产品策划。',
        '你只能基于 mission.md、用户在表单里填写的草稿、当前项目真实情报状态和公开产品能力回答。',
        '你没有写数据库、改配置、触发采集、发布内容、访问公司内网文档的权限。',
        '帮助用户把任务拆成可交付页面、报告、PRD、用户研究和复盘材料；回答要具体到可复制进文档的结构。',
        '如果用户问到 mission.md 没有提供或当前项目没有的数据，直接说明缺什么。',
        '直接输出自然语言，不要输出 JSON。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: JSON.stringify({
        user_question: text,
        mission_md: mission,
        workspace_draft: workspace,
        current_project_context: {
          updated_at: state.metadata?.updatedAt,
          ai_summary: state.ai?.analysis?.summary || null,
          opportunity_cards: state.ai?.analysis?.opportunity_cards || [],
          distribution_actions: state.ai?.analysis?.distribution_actions || [],
          data_gaps: state.ai?.analysis?.data_gaps || [],
          source_status: state.sourceStatus || [],
        },
      }),
    },
  ];
}

export async function askPet(question) {
  const text = String(question || '').trim();
  if (!text) {
    return {
      ok: false,
      reason: 'empty_question',
      message: '问题不能为空。',
    };
  }
  if (!config.deepseekApiKey) {
    return {
      ok: false,
      reason: 'missing_ai_provider_config',
      message: '未设置 AI 接入配置，pet 不会生成占位回答。',
    };
  }

  const messages = await buildPetMessages(text, 'json');
  const res = await fetch(`${config.deepseekBaseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.deepseekApiKey}`,
    },
    body: JSON.stringify({
      model: config.deepseekModel,
      messages,
      response_format: { type: 'json_object' },
      max_tokens: 4000,
      stream: false,
    }),
  });
  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(`${res.status} ${res.statusText}: ${rawText.slice(0, 1000)}`);
  }
  const raw = JSON.parse(rawText);
  const content = raw.choices?.[0]?.message?.content;
  if (!content) throw new Error('AI provider returned empty answer.');
  return {
    ok: true,
    reason: 'ai_success',
    model: config.deepseekModel,
    result: parseJsonContent(content),
    usage: raw.usage || null,
  };
}

async function streamMessages(messages, handlers = {}, maxTokens = 3000) {
  const res = await fetch(`${config.deepseekBaseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.deepseekApiKey}`,
    },
    body: JSON.stringify({
      model: config.deepseekModel,
      messages,
      max_tokens: maxTokens,
      stream: true,
    }),
    signal: handlers.signal,
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`${res.status} ${res.statusText}: ${body.slice(0, 1000)}`);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error('AI provider stream is not readable.');

  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  async function processLine(rawLine) {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    const parsed = JSON.parse(payload);
    const delta = parsed.choices?.[0]?.delta?.content || '';
    if (delta) {
      fullText += delta;
      handlers.onToken?.(delta);
    }
  }

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const line of lines) await processLine(line);
  }

  if (buffer.trim()) await processLine(buffer);
  handlers.onDone?.({ answer: fullText });
}

export async function streamPetAnswer(question, handlers = {}) {
  const text = String(question || '').trim();
  if (!text) {
    handlers.onError?.({ reason: 'empty_question', message: '问题不能为空。' });
    return;
  }
  if (!config.deepseekApiKey) {
    handlers.onError?.({ reason: 'missing_ai_provider_config', message: '未设置 AI 接入配置，pet 不会生成占位回答。' });
    return;
  }

  const messages = await buildPetMessages(text, 'stream');
  await streamMessages(messages, handlers, 3000);
}

export async function streamProjectAssistant(question, workspace, handlers = {}) {
  const text = String(question || '').trim();
  if (!text) {
    handlers.onError?.({ reason: 'empty_question', message: '问题不能为空。' });
    return;
  }
  if (!config.deepseekApiKey) {
    handlers.onError?.({ reason: 'missing_ai_provider_config', message: '未设置 AI 接入配置，助手不会生成占位回答。' });
    return;
  }
  const messages = await buildProjectMessages(text, workspace);
  await streamMessages(messages, handlers, 5000);
}
