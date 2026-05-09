import { config } from '../config.mjs';
import { readState, updateState } from '../store.mjs';

let running = false;

function compactSignals(signals) {
  return signals.slice(0, 80).map((s, index) => ({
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
  }));
}

function buildMessages(state) {
  const input = {
    no_mock_policy: state.metadata?.noMockPolicy,
    generated_at: state.metadata?.updatedAt,
    signals: compactSignals(state.signals || []),
    product_capabilities: (state.sources?.productCapabilities || []).slice(0, 40).map((c) => ({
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

  return [
    {
      role: 'system',
      content: [
        '你是面向掌盟、掌瓦产品策划的 AI 产品洞察 Agent。',
        '硬性规则：只能基于输入的真实数据分析；不允许编造评论、热度、趋势、内部能力或 API 返回；证据不足必须写证据不足；每张机会卡必须引用真实 URL。',
        '输出严格 JSON，不要 markdown。',
        'JSON schema: {"summary":{"data_boundary":"string","top_findings":["string"]},"opportunity_cards":[{"title":"string","fit_product":"掌盟|掌瓦|双端|证据不足","related_game":"string","signal_type":"string","user_need_hypothesis":"string","recommended_product_form":"string","evidence":[{"source":"string","title":"string","url":"string"}],"confidence":"high|medium|low","missing_data_needed":["string"],"suggested_metrics":["string"]}],"risk_notes":[{"risk":"string","evidence":[{"source":"string","title":"string","url":"string"}],"recommendation":"string"}],"data_gaps":["string"],"next_real_collection_steps":["string"]}',
      ].join('\n'),
    },
    {
      role: 'user',
      content: `只基于下面的 no-mock 真实数据输出 JSON。最多 6 张机会卡、5 条风险、8 条数据缺口：\n${JSON.stringify(input)}`,
    },
  ];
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

async function callDeepSeek(messages) {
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
      max_tokens: 12000,
      stream: false,
    }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${text.slice(0, 1200)}`);
  const raw = JSON.parse(text);
  const content = raw.choices?.[0]?.message?.content;
  if (!content) throw new Error(`DeepSeek returned empty content: ${text.slice(0, 1200)}`);
  return { raw, parsed: parseJsonContent(content) };
}

export async function analyzeNow() {
  if (running) return { ok: false, reason: 'already_running', message: 'AI 分析任务正在运行。' };
  running = true;
  const startedAt = new Date().toISOString();
  try {
    if (!config.deepseekApiKey) {
      const payload = {
        status: {
          ok: false,
          reason: 'missing_DEEPSEEK_API_KEY',
          message: '未设置 DEEPSEEK_API_KEY，不调用模型，不生成模拟机会卡。',
        },
        metadata: {
          model: config.deepseekModel,
          apiCalled: false,
          generatedAt: new Date().toISOString(),
        },
        analysis: null,
      };
      await updateState((state) => {
        state.ai = payload;
        state.runs = [{ type: 'analyze', startedAt, finishedAt: new Date().toISOString(), ok: false, reason: payload.status.reason }, ...(state.runs || [])].slice(0, 100);
        return state;
      });
      return payload.status;
    }

    const state = await readState();
    const result = await callDeepSeek(buildMessages(state));
    const payload = {
      status: {
        ok: true,
        reason: 'deepseek_success',
        message: `已使用 ${config.deepseekModel} 对真实采集数据分析。`,
      },
      metadata: {
        model: config.deepseekModel,
        apiCalled: true,
        generatedAt: new Date().toISOString(),
        usage: result.raw.usage || null,
      },
      analysis: result.parsed,
    };
    await updateState((next) => {
      next.ai = payload;
      next.runs = [{ type: 'analyze', startedAt, finishedAt: new Date().toISOString(), ok: true, model: config.deepseekModel }, ...(next.runs || [])].slice(0, 100);
      return next;
    });
    return payload.status;
  } catch (error) {
    await updateState((state) => {
      state.ai = {
        status: {
          ok: false,
          reason: 'deepseek_error',
          message: error.message,
        },
        metadata: {
          model: config.deepseekModel,
          apiCalled: true,
          generatedAt: new Date().toISOString(),
        },
        analysis: null,
      };
      state.runs = [{ type: 'analyze', startedAt, finishedAt: new Date().toISOString(), ok: false, error: error.message }, ...(state.runs || [])].slice(0, 100);
      return state;
    });
    return { ok: false, reason: 'deepseek_error', message: error.message };
  } finally {
    running = false;
  }
}

export function isAnalyzing() {
  return running;
}

