import { config } from '../config.mjs';
import { readState } from '../store.mjs';

function compactStateForQuestion(state) {
  return {
    real_data_policy: state.metadata?.noMockPolicy,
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

  const state = await readState();
  const input = compactStateForQuestion(state);
  const messages = [
    {
      role: 'system',
      content: [
        '你是“符灵”，一个原创的 LOL 语境 AI pet，服务掌盟/掌瓦产品策划。',
        '你有轻快、聪明、会陪用户刷趋势的性格；只能基于输入中的真实数据、机会卡、分发动作和公开产品能力回答。',
        '产品定位是分发端与产品策划助手，优先判断内容承接、分发形态、用户兴趣和需要补强的证据。',
        '默认用简体中文回答；除非用户明确要求其他语言。',
        '不能编造没有提供的评论、热度、内部数据、接口返回、用户观点或官方结论。',
        '用户问题一定以 user_question 字段提供；除非字段为空，否则不要说“输入异常”或“无法解析”。',
        '如果证据不足，直接说明缺什么真实数据。',
        '输出严格 JSON：{"answer":"string","evidence":[{"title":"string","url":"string","source":"string"}],"data_gaps":["string"],"suggested_next_actions":["string"]}',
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
