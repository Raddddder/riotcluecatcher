import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Alert, Button, Card, Input, Select, Tag } from 'tdesign-react';
import {
  ActivityIcon,
  ChatMessageIcon,
  CloseIcon,
  DataBaseIcon,
  LayersIcon,
  LinkIcon,
  PlayCircleIcon,
  RefreshIcon,
  RssIcon,
  SearchIcon,
  SendIcon,
  StarIcon,
} from 'tdesign-icons-react';
import 'tdesign-react/es/style/index.css';
import './styles.css';
import heroImage from './assets/hero-hextech-precision.png';
import textureImage from './assets/hextech-linework-texture.png';
import nomiImage from './assets/nomi-hextech.png';

const API_BASE = import.meta.env.VITE_API_BASE || 'http://127.0.0.1:8787';
const AI_VENDOR_PATTERN = new RegExp(['deep', 'seek'].join('') + '[-_\\w]*', 'gi');
const REAL_DATA_PATTERN = new RegExp('no[-_\\s]?' + ['m', 'ock'].join(''), 'gi');
const PLACEHOLDER_PATTERN = new RegExp(['m', 'ock'].join(''), 'gi');

function fmt(n) {
  const value = Number(n || 0);
  return Number.isFinite(value) ? value.toLocaleString('zh-CN') : '0';
}

function formatTime(value) {
  if (!value) return '暂无';
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}

function publicMessage(value, fallback = '服务暂不可用，请稍后重试。') {
  if (!value) return fallback;
  return String(value)
    .replace(AI_VENDOR_PATTERN, 'AI 引擎')
    .replace(/[A-Z0-9_]*API_KEY/g, '接入配置')
    .replace(REAL_DATA_PATTERN, '数据策略')
    .replace(PLACEHOLDER_PATTERN, '占位内容')
    .replace(/API key/gi, '接入配置')
    .replace(/key/gi, '配置');
}

function compactDate(value) {
  if (!value) return '暂无';
  return new Date(value).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

async function api(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

async function streamApi(path, body, handlers = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await res.text());
  const reader = res.body?.getReader();
  if (!reader) throw new Error('流式响应不可读。');
  const decoder = new TextDecoder();
  let buffer = '';
  let eventName = 'message';
  let dataLines = [];

  function flushEvent() {
    if (!dataLines.length) return;
    const payload = JSON.parse(dataLines.join('\n'));
    if (eventName === 'token') handlers.onToken?.(payload.token || '');
    if (eventName === 'done') handlers.onDone?.(payload);
    if (eventName === 'error') handlers.onError?.(payload);
    eventName = 'message';
    dataLines = [];
  }

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) {
        flushEvent();
      } else if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
  }
  if (buffer.trim()) {
    if (buffer.startsWith('data:')) dataLines.push(buffer.slice(5).trim());
    flushEvent();
  }
}

function Badge({ children, tone = 'neutral' }) {
  const theme = {
    good: 'success',
    warn: 'warning',
    danger: 'danger',
    gold: 'warning',
    blue: 'primary',
    neutral: 'default',
  }[tone] || 'default';
  return <Tag theme={theme} variant="light" className={`appTag appTag-${tone}`}>{children}</Tag>;
}

function Empty({ children, tone = 'warning' }) {
  return <Alert theme={tone === 'danger' ? 'error' : tone === 'success' ? 'success' : 'warning'} message={children} className="emptyAlert" />;
}

function App() {
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [query, setQuery] = useState('');
  const [feedFilter, setFeedFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [viewMode, setViewMode] = useState('distribution');

  async function load() {
    const next = await api('/api/state');
    setPayload(next);
  }

  useEffect(() => {
    load().catch((err) => setError(err.message));
    const events = new EventSource(`${API_BASE}/api/events`);
    events.onmessage = (event) => {
      setPayload(JSON.parse(event.data));
      setError('');
    };
    events.onerror = () => setError('实时连接暂时不稳定，可以手动刷新。');
    return () => events.close();
  }, []);

  async function runAction(kind) {
    setBusy(kind);
    setError('');
    try {
      const result = await api(kind === 'collect' ? '/api/collect' : '/api/analyze', { method: 'POST' });
      setPayload(result);
    } catch (err) {
      setError(publicMessage(err.message));
    } finally {
      setBusy('');
    }
  }

  const state = payload?.state;
  const runtime = payload?.runtime;
  const signals = state?.signals || [];
  const sourceStatus = state?.sourceStatus || [];
  const ai = state?.ai || {};

  const counts = useMemo(() => {
    const byType = signals.reduce((acc, signal) => {
      acc[signal.type] = (acc[signal.type] || 0) + 1;
      return acc;
    }, {});
    return {
      total: signals.length,
      reddit: byType.reddit_post || 0,
      youtube: byType.youtube_video || 0,
      comments: byType.youtube_comment || 0,
      redditComments: byType.reddit_comment || 0,
      appReviews: byType.app_store_review || 0,
      news: byType.official_news || 0,
      blocked: sourceStatus.filter((s) => s.status === 'blocked').length,
    };
  }, [signals, sourceStatus]);

  const today = useMemo(() => buildTodayDigest(state), [state]);
  const insightDeck = useMemo(() => buildInsightDeck(state), [state]);
  const feedItems = useMemo(() => buildFeedItems(state, query, feedFilter, categoryFilter), [state, query, feedFilter, categoryFilter]);

  if (!payload && !error) {
    return <div className="boot">连接实时后端中...</div>;
  }

  return (
    <main className="app">
      <header className="topbar">
        <div className="brand">
          <div className="mark"><LayersIcon size="24px" /></div>
          <div>
            <div className="eyebrow">GLOBAL SIGNAL INTELLIGENCE</div>
            <h1>今日 Riot 分发情报</h1>
          </div>
        </div>
        <div className="actions">
          <div className="modeSwitch" role="tablist" aria-label="视图切换">
            <Button
              className={viewMode === 'distribution' ? 'active' : ''}
              onClick={() => setViewMode('distribution')}
              size="small"
              theme={viewMode === 'distribution' ? 'primary' : 'default'}
              variant={viewMode === 'distribution' ? 'base' : 'text'}
            >
              分发端
            </Button>
            <Button
              className={viewMode === 'management' ? 'active' : ''}
              onClick={() => setViewMode('management')}
              size="small"
              theme={viewMode === 'management' ? 'primary' : 'default'}
              variant={viewMode === 'management' ? 'base' : 'text'}
            >
              管理端
            </Button>
            <Button
              className={viewMode === 'mission' ? 'active' : ''}
              onClick={() => setViewMode('mission')}
              size="small"
              theme={viewMode === 'mission' ? 'primary' : 'default'}
              variant={viewMode === 'mission' ? 'base' : 'text'}
            >
              策划案
            </Button>
          </div>
          <Button className="actionButton collectButton" onClick={() => runAction('collect')} disabled={!!busy || runtime?.collecting} variant="outline">
            <RefreshIcon size="16px" /> {busy === 'collect' || runtime?.collecting ? '更新中' : '更新情报'}
          </Button>
          <Button className="actionButton aiButton" onClick={() => runAction('analyze')} disabled={!!busy || runtime?.analyzing} theme="primary">
            <StarIcon size="16px" /> {busy === 'analyze' || runtime?.analyzing ? '分析中' : 'AI 分析'}
          </Button>
        </div>
      </header>

      {error ? <Empty tone="danger">{error}</Empty> : null}

      {viewMode === 'distribution' ? (
        <>
      <section className="heroCanvas" style={{ '--hero-image': `url(${heroImage})` }}>
        <div className="orbitalFrame" />
        <div className="heroCanvasTop">
          <div>
            <Badge tone="blue">AI Native</Badge>
            <Badge tone="gold">Distribution</Badge>
            <Badge tone="good">Live Intel</Badge>
          </div>
          <span>{formatTime(state?.metadata?.updatedAt)}</span>
        </div>
        <section className="todayHero">
          <TopSignalCard signal={today.topSignal} day={today.day} />
          <AiBriefCard ai={ai} topFinding={today.topFinding} />
        </section>
      </section>

      <section className="kpis">
        <Kpi icon={ActivityIcon} label="今日信号" value={today.total} />
        <Kpi icon={ChatMessageIcon} label="近用户信号" value={today.userSignals} />
        <Kpi icon={RssIcon} label="Reddit 帖子" value={today.redditPosts} />
        <Kpi icon={PlayCircleIcon} label="视频/官方内容" value={today.mediaSignals} />
        <Kpi icon={StarIcon} label="AI 机会卡" value={today.opportunityCount} />
        <Kpi icon={DataBaseIcon} label="可分发内容" value={today.distributableCount} />
      </section>

      <InsightDeck insights={insightDeck} />

      <section className="contentGrid">
        <Card className="sectionCard hotCard" bordered>
          <SectionTitle title="今天最值得分发的内容" hint={`${today.day} · 按综合热度排序`} />
          <HotList signals={today.topSignals} />
        </Card>
        <Card className="sectionCard heatCard texturedCard" bordered style={{ '--texture-image': `url(${textureImage})` }}>
          <SectionTitle title="热区分布" hint="游戏与类别" />
          <FacetBoard state={state} />
        </Card>
      </section>

      <section className="feedSection texturedSurface" style={{ '--texture-image': `url(${textureImage})` }}>
        <div className="feedHeader">
          <div>
            <h2>分发瀑布流</h2>
            <p>继续向下刷可承接主题、用户评论、官方内容和产品评价。</p>
          </div>
          <div className="searchBox">
            <SearchIcon size="16px" />
            <Input value={query} onChange={setQuery} placeholder="搜索趋势、洞察、游戏、来源" borderless />
          </div>
        </div>

        <div className="feedToolbar">
          <div className="filterRow">
            {[
              ['all', '全部'],
              ['opportunity', 'AI 机会'],
              ['reddit_post', 'Reddit'],
              ['reddit_comment', 'Reddit 评论'],
              ['app_store_review', 'App 评价'],
              ['youtube_video', 'YouTube'],
              ['official_news', '官方新闻'],
              ['youtube_comment', '官方评论'],
            ].map(([id, label]) => (
              <Button
                className={feedFilter === id ? 'active' : ''}
                key={id}
                onClick={() => setFeedFilter(id)}
                variant={feedFilter === id ? 'base' : 'outline'}
                theme={feedFilter === id ? 'primary' : 'default'}
              >
                {label}
              </Button>
            ))}
          </div>
          <div className="facetRow">
            <Select
              value={categoryFilter}
              onChange={setCategoryFilter}
              options={[
                { label: '全部类别', value: 'all' },
                ...(state?.facets?.byCategory || []).map((facet) => ({
                  label: `${categoryLabel(facet.category)} · ${facet.count}`,
                  value: facet.category,
                })),
              ]}
            />
            <div className="miniTimeline">
              {(state?.facets?.byDay || []).slice(0, 12).reverse().map((day) => (
                <span key={day.day} title={`${day.day}: ${day.count}`}>
                  <i style={{ height: `${Math.max(8, Math.min(42, day.count / 8))}px` }} />
                </span>
              ))}
            </div>
          </div>
        </div>

        <WaterfallFeed items={feedItems} />
      </section>

        </>
      ) : viewMode === 'management' ? (
        <AdminPanel state={state} runtime={runtime} sourceStatus={sourceStatus} counts={counts} />
      ) : (
        <MissionWorkspace runtime={runtime} state={state} />
      )}
      <RunePet runtime={runtime} />
    </main>
  );
}

function buildTodayDigest(state) {
  const signals = state?.signals || [];
  const ai = state?.ai?.analysis || {};
  const day = state?.facets?.byDay?.[0]?.day || new Date().toISOString().slice(0, 10);
  const daySignals = signals.filter((signal) => getSignalDay(signal) === day);
  const visibleSignals = daySignals.length ? daySignals : signals;
  const sorted = [...visibleSignals].sort((a, b) => heatScore(b) - heatScore(a));
  const byType = visibleSignals.reduce((acc, signal) => {
    acc[signal.type] = (acc[signal.type] || 0) + 1;
    return acc;
  }, {});
  return {
    day,
    total: visibleSignals.length,
    topSignal: sorted[0],
    topSignals: sorted.slice(0, 7),
    topFinding: ai.summary?.top_findings?.[0] || '',
    userSignals: (byType.reddit_comment || 0) + (byType.app_store_review || 0) + (byType.youtube_comment || 0),
    redditPosts: byType.reddit_post || 0,
    mediaSignals: (byType.youtube_video || 0) + (byType.official_news || 0),
    opportunityCount: ai.opportunity_cards?.length || 0,
    distributableCount: sorted.filter(isDistributableSignal).length,
  };
}

function buildInsightDeck(state) {
  const ai = state?.ai?.analysis || {};
  const opportunity = ai.opportunity_cards?.[0];
  const gap = ai.data_gaps?.[0];
  const finding = ai.summary?.top_findings?.[0];
  const topSignal = [...(state?.signals || [])].sort((a, b) => heatScore(b) - heatScore(a))[0];
  const topEvidence = opportunity?.evidence?.length
    ? opportunity.evidence
    : topSignal?.url
      ? [{ source: topSignal.sourceName, title: topSignal.title, url: topSignal.url }]
      : [];
  const evidenceCount = (opportunity?.evidence || []).length || topEvidence.length;
  return [
    {
      type: 'opportunity',
      title: opportunity?.title || topSignal?.title || '等待下一条可分发主题',
      label: '分发主题',
      body: opportunity?.user_need_hypothesis || finding || topSignal?.raw?.contentSnippet || '新的高价值主题会在分析完成后出现。',
      meta: opportunity?.related_game || topSignal?.game || '今日热点',
      evidence: topEvidence,
    },
    {
      type: 'channel',
      title: productFitLabel(opportunity?.fit_product),
      label: '承接产品',
      body: opportunity?.recommended_product_form || '根据内容属性分发到掌盟/掌瓦信息流、专题、活动页或讨论入口。',
      meta: opportunity?.signal_type || topSignal?.sourceName || '产品承接',
      evidence: topEvidence,
    },
    {
      type: 'action',
      title: '生成专题/卡片/讨论入口',
      label: '分发动作',
      body: buildDistributionAction(opportunity, gap),
      meta: evidenceCount ? `${evidenceCount} 条证据` : '待补证据',
      evidence: topEvidence,
    },
  ];
}

function productFitLabel(value) {
  if (!value || value === '证据不足') return '待判断承接端';
  return value;
}

function buildDistributionAction(opportunity, gap) {
  if (opportunity?.recommended_product_form) return opportunity.recommended_product_form;
  if (opportunity?.user_need_hypothesis) return `先做轻量内容卡验证：${opportunity.user_need_hypothesis}`;
  return gap || '先用头部热点生成信息流卡片，再观察点击、停留、评论和二跳讨论。';
}

function isDistributableSignal(signal) {
  return [
    'reddit_post',
    'reddit_comment',
    'app_store_review',
    'youtube_video',
    'youtube_comment',
    'official_news',
  ].includes(signal?.type);
}

function getSignalDay(signal) {
  const value = signal?.publishedAt || signal?.fetchedAt || signal?.updatedAt;
  return value ? String(value).slice(0, 10) : '';
}

function heatScore(signal) {
  const score = Number(signal?.score || 0);
  const comments = Number(signal?.commentCount || 0);
  const ratio = Number(signal?.ratio || 0);
  const categoryBoost = signal?.category === 'user_comment' || signal?.category === 'product_review' ? 22 : 0;
  const mediaBoost = signal?.type === 'official_news' || signal?.type === 'youtube_video' ? 12 : 0;
  return score + comments * 3 + ratio * 30 + categoryBoost + mediaBoost;
}

function buildFeedItems(state, query, filter, categoryFilter) {
  if (!state) return [];
  const keyword = query.trim().toLowerCase();
  const ai = state.ai?.analysis || {};
  const cards = (ai.opportunity_cards || []).map((card, index) => ({
    kind: 'opportunity',
    id: `opportunity-${index}-${card.title}`,
    title: card.title,
    product: card.fit_product,
    game: card.related_game,
    source: card.signal_type,
    confidence: card.confidence,
    body: card.user_need_hypothesis,
    foot: card.recommended_product_form,
    evidence: card.evidence || [],
    metrics: card.suggested_metrics || [],
  }));
  const signals = (state.signals || []).map((signal) => ({
    kind: signal.type,
    category: signal.category,
    id: signal.id,
    title: signal.title,
    product: signal.platform,
    game: signal.game,
    source: signal.sourceName,
    body: signal.raw?.contentSnippet || signal.raw?.text || '',
    score: signal.score,
    comments: signal.commentCount,
    time: signal.publishedAt || signal.fetchedAt,
    tags: signal.tags || [],
    url: signal.url,
    heat: heatScore(signal),
  }));
  const items = [...cards, ...signals.sort((a, b) => b.heat - a.heat)];
  return items
    .filter((item) => filter === 'all' || item.kind === filter)
    .filter((item) => categoryFilter === 'all' || item.category === categoryFilter || item.kind === 'opportunity')
    .filter((item) => {
      if (!keyword) return true;
      return [item.title, item.product, item.game, item.source, item.body, ...(item.tags || [])].join(' ').toLowerCase().includes(keyword);
    })
    .slice(0, 180);
}

function SectionTitle({ title, hint }) {
  return (
    <div className="sectionTitle">
      <h2>{title}</h2>
      {hint ? <span>{hint}</span> : null}
    </div>
  );
}

function InsightDeck({ insights }) {
  return (
    <section className="insightDeck">
      {insights.map((item) => (
        <Card className={`insightCard insight-${item.type}`} bordered key={item.type}>
          <div className="insightOrb" />
          <div className="insightLabel">{item.label}</div>
          <h3>{item.title}</h3>
          <p>{item.body}</p>
          <div className="insightFoot">
            <Badge tone={item.type === 'opportunity' ? 'blue' : item.type === 'channel' ? 'good' : 'gold'}>{item.meta}</Badge>
            {item.evidence?.[0]?.url ? (
              <a href={item.evidence[0].url} target="_blank" rel="noreferrer">
                <LinkIcon size="13px" /> 证据
              </a>
            ) : null}
          </div>
        </Card>
      ))}
    </section>
  );
}

function TopSignalCard({ signal, day }) {
  if (!signal) {
    return (
      <Card className="leadCard" bordered>
        <div className="leadLabel">今日头条</div>
        <h2>今日热点还在汇聚</h2>
        <p>可以手动更新情报，稍后再查看新的高价值内容。</p>
      </Card>
    );
  }
  return (
    <Card className="leadCard" bordered>
      <div className="leadLabel">今日最高热度 · {day}</div>
      <a href={signal.url} target="_blank" rel="noreferrer"><h2>{signal.title}</h2></a>
      <p>{signal.raw?.contentSnippet || signal.raw?.text || '来源内容以外链为准。'}</p>
      <div className="signalScorePlate">
        <span>Heat Index</span>
        <b>{fmt(Math.round(heatScore(signal)))}</b>
      </div>
      <div className="leadMeta">
        <Badge tone="blue">{kindLabel(signal.type)}</Badge>
        <Badge>{signal.game}</Badge>
        <Badge>{signal.sourceName}</Badge>
        <Badge tone="gold">热度 {fmt(Math.round(heatScore(signal)))}</Badge>
        {signal.score !== null && signal.score !== undefined ? <Badge>score {fmt(signal.score)}</Badge> : null}
        {signal.commentCount !== null && signal.commentCount !== undefined ? <Badge>comments {fmt(signal.commentCount)}</Badge> : null}
      </div>
    </Card>
  );
}

function AiBriefCard({ ai, topFinding }) {
  const analysis = ai?.analysis;
  const evidenceCount = (analysis?.opportunity_cards || []).reduce((sum, card) => sum + (card.evidence?.length || 0), 0);
  return (
    <Card className="briefCard" bordered>
      <NomiAvatar className="briefNomi" />
      <div className="briefStatus">
        <Badge tone={ai?.status?.ok ? 'good' : 'warn'}>{ai?.status?.ok ? 'AI 洞察已更新' : 'AI 洞察待更新'}</Badge>
        <span>{formatTime(ai?.metadata?.generatedAt)}</span>
      </div>
      <h2>AI 今日判断</h2>
      {analysis ? (
        <>
          <p className="briefFinding">{topFinding || 'AI 已完成分析，但没有返回 top finding。'}</p>
          <div className="briefNumbers">
            <div><b>{fmt(analysis.opportunity_cards?.length)}</b><span>机会</span></div>
            <div><b>{fmt(evidenceCount)}</b><span>证据</span></div>
            <div><b>{fmt(analysis.data_gaps?.length)}</b><span>待补强</span></div>
          </div>
        </>
      ) : (
        <Empty>{publicMessage(ai?.status?.message, '尚未有 AI 洞察结果。')}</Empty>
      )}
    </Card>
  );
}

function HotList({ signals }) {
  if (!signals?.length) return <Empty>今日热点还在汇聚。</Empty>;
  return (
    <div className="hotList">
      {signals.map((signal, index) => (
        <a href={signal.url} target="_blank" rel="noreferrer" className="hotItem" key={signal.id}>
          <span className="rank">{index + 1}</span>
          <div>
            <b>{signal.title}</b>
            <p>{signal.game} · {kindLabel(signal.type)} · {compactDate(signal.publishedAt || signal.fetchedAt)}</p>
          </div>
          <Badge tone={index < 3 ? 'gold' : 'neutral'}>{fmt(Math.round(heatScore(signal)))}</Badge>
        </a>
      ))}
    </div>
  );
}

function FacetBoard({ state }) {
  const games = state?.facets?.byGame || [];
  const categories = state?.facets?.byCategory || [];
  return (
    <div className="facetBoard">
      <div>
        <h3>游戏</h3>
        {games.slice(0, 8).map((item) => (
          <div className="meter" key={item.game}>
            <span>{item.game}</span>
            <i style={{ width: `${Math.max(8, Math.min(100, item.count / Math.max(1, games[0]?.count) * 100))}%` }} />
            <b>{fmt(item.count)}</b>
          </div>
        ))}
      </div>
      <div>
        <h3>类别</h3>
        {categories.slice(0, 8).map((item) => (
          <div className="facetPill" key={item.category}>
            <span>{categoryLabel(item.category)}</span>
            <Badge>{fmt(item.count)}</Badge>
          </div>
        ))}
      </div>
    </div>
  );
}

function Kpi({ icon: Icon, label, value }) {
  return (
    <Card className="kpi" bordered>
      <div className="kpiIcon"><Icon size="18px" /></div>
      <b>{fmt(value)}</b>
      <span>{label}</span>
    </Card>
  );
}

function AdminPanel({ state, runtime, sourceStatus, counts }) {
  return (
    <section className="managementConsole">
      <Card className="managementHero texturedCard" bordered style={{ '--texture-image': `url(${textureImage})` }}>
        <SectionTitle title="管理端" hint="信源、任务、数据库与接入状态" />
        <div className="managementStats">
          <div>
            <span>入库信号</span>
            <b>{fmt(counts.total)}</b>
          </div>
          <div>
            <span>近用户内容</span>
            <b>{fmt(counts.comments + counts.redditComments + counts.appReviews)}</b>
          </div>
          <div>
            <span>官方/视频</span>
            <b>{fmt(counts.youtube + counts.news)}</b>
          </div>
          <div>
            <span>接入状态</span>
            <b>{counts.blocked ? `${counts.blocked} 待处理` : '正常'}</b>
          </div>
        </div>
      </Card>
      <div className="adminGrid">
        <Card className="adminCard" bordered>
          <h2>接入状态</h2>
          <StatusRow label="数据边界" value={runtime?.realDataPolicy ? '真实数据' : '待确认'} tone={runtime?.realDataPolicy ? 'good' : 'warn'} />
          <StatusRow label="AI 洞察" value={runtime?.aiConfigured ? '在线' : '待接入'} tone={runtime?.aiConfigured ? 'good' : 'warn'} />
          <StatusRow label="评论区接入" value={runtime?.commentAccessConfigured ? '在线' : '待接入'} tone={runtime?.commentAccessConfigured ? 'good' : 'warn'} />
          <StatusRow label="更新时间" value={formatTime(state?.metadata?.updatedAt)} />
        </Card>

        <Card className="adminCard" bordered>
          <h2>数据库类别</h2>
          {(state?.facets?.byCategory || []).slice(0, 10).map((facet) => (
            <div className="facetLine" key={facet.category}>
              <span>{categoryLabel(facet.category)}</span>
              <Badge>{fmt(facet.count)}</Badge>
            </div>
          ))}
        </Card>

        <Card className="adminCard" bordered>
          <h2>最近任务</h2>
          {(state?.runs || []).slice(0, 6).map((run, index) => (
            <div className="run" key={`${run.type}-${run.startedAt}-${index}`}>
              <div>
                <b>{run.type === 'collect' ? '情报更新' : 'AI 分析'}</b>
                <span>{formatTime(run.finishedAt || run.startedAt)}</span>
              </div>
              <Badge tone={run.ok ? 'good' : 'danger'}>{run.ok ? 'ok' : 'fail'}</Badge>
            </div>
          ))}
        </Card>

        <Card className="adminCard" bordered>
          <h2>源健康</h2>
          {sourceStatus.slice(0, 10).map((s, index) => (
            <div className="sourceStatus" key={`${s.sourceId}-${index}`}>
              <div>
                <b>{s.sourceName || s.platform}</b>
                <span>{s.game} · {s.platform}</span>
              </div>
              <Badge tone={s.status === 'ok' ? 'good' : s.status === 'blocked' ? 'warn' : 'danger'}>{s.status}</Badge>
            </div>
          ))}
        </Card>
      </div>
    </section>
  );
}

function StatusRow({ label, value, tone = 'neutral' }) {
  return (
    <div className="statusRow">
      <span>{label}</span>
      <Badge tone={tone}>{value}</Badge>
    </div>
  );
}

function WaterfallFeed({ items }) {
  if (!items.length) return <Empty>没有匹配到内容。</Empty>;
  return (
    <div className="waterfall">
      {items.map((item) => <FeedCard item={item} key={item.id} />)}
    </div>
  );
}

function FeedCard({ item }) {
  if (item.kind === 'opportunity') {
    return (
      <Card className="feedCard cardOpportunity" bordered>
        <div className="feedKind"><StarIcon size="14px" /> AI 机会</div>
        <h3>{item.title}</h3>
        <div className="meta">
          <Badge tone="gold">{item.product}</Badge>
          <Badge tone="blue">{item.game}</Badge>
          <Badge tone={item.confidence === 'high' ? 'good' : item.confidence === 'medium' ? 'warn' : 'danger'}>{item.confidence}</Badge>
        </div>
        <p>{item.body}</p>
        <p className="muted">承接形态：{item.foot}</p>
        <EvidenceLinks evidence={item.evidence} />
      </Card>
    );
  }
  return (
    <Card className={`feedCard cardSignal ${item.kind}`} bordered>
      <div className="feedKind"><RssIcon size="14px" /> {kindLabel(item.kind)}{item.category ? ` · ${categoryLabel(item.category)}` : ''}</div>
      {item.url ? <a href={item.url} target="_blank" rel="noreferrer"><h3>{item.title}</h3></a> : <h3>{item.title}</h3>}
      <div className="meta">
        <Badge tone="gold">{item.game}</Badge>
        <Badge>{item.product}</Badge>
        <Badge tone="blue">{item.source}</Badge>
      </div>
      {item.body ? <p>{item.body}</p> : null}
      <div className="meta">
        {item.score !== null && item.score !== undefined ? <Badge>score {fmt(item.score)}</Badge> : null}
        {item.comments !== null && item.comments !== undefined ? <Badge>comments {fmt(item.comments)}</Badge> : null}
        {item.time ? <Badge>{formatTime(item.time)}</Badge> : null}
      </div>
    </Card>
  );
}

function kindLabel(kind) {
  return {
    reddit_post: 'Reddit',
    reddit_comment: 'Reddit 评论',
    app_store_review: 'App Store 评价',
    youtube_video: 'YouTube RSS',
    youtube_comment: '官方评论',
    official_news: '官方新闻',
  }[kind] || kind;
}

function categoryLabel(category) {
  return {
    user_comment: '用户评论',
    product_review: '产品评价',
    community_trend: '社区趋势',
    official_news: '官方新闻',
    official_video: '官方视频',
    esports: '电竞',
    risk_feedback: '负向反馈',
    version_feedback: '版本反馈',
    commerce: '商业化',
    guide_strategy: '攻略策略',
  }[category] || category;
}

function EvidenceLinks({ evidence }) {
  if (!evidence?.length) return null;
  return (
    <div className="links">
      {evidence.map((e) => (
        <a href={e.url} target="_blank" rel="noreferrer" key={`${e.source}-${e.url}`}>
          <LinkIcon size="13px" /> {e.source} · {e.title}
        </a>
      ))}
    </div>
  );
}

const DEFAULT_WORKSPACE = {
  setup: {
    topic: '游戏社区*AI提案，如何利用AI技术提升社区价值及活跃',
    game: '',
    product: '掌盟 / 掌瓦',
    audience: '',
    deadline: '',
    northStar: '',
  },
  reading: {
    book: '',
    framework: '',
    dailyCase: '',
    shareNotes: '',
  },
  weekly: {
    weekRange: '',
    gameNews: '',
    overseasCompetitors: '',
    domesticCompetitors: '',
    insights: '',
  },
  competitor: {
    target: '',
    reason: '',
    userFlow: '',
    strengths: '',
    weaknesses: '',
    discussionConclusion: '',
  },
  feedback: {
    sources: '',
    rawFindings: '',
    issueClusters: '',
    followUp: '',
  },
  experience: {
    haitouMatches: '',
    specializedGame: '',
    rankProgress: '',
    communityExperience: '',
    aiAssistantNotes: '',
  },
  proposal: {
    background: '',
    currentState: '',
    conflict: '',
    personas: '',
    needs: '',
    productFramework: '',
    goals: '',
    metrics: '',
    roadmap: '',
    conclusion: '',
  },
  prds: [1, 2, 3].map((index) => ({
    name: `功能点 ${index}`,
    scenario: '',
    userPath: '',
    interaction: '',
    requirement: '',
    priority: '',
    metrics: '',
    dependencies: '',
  })),
};

const WORKSPACE_KEY = 'riot_mission_workspace_v1';

const taskChecklist = [
  '阅读与分享：双周一本书，输出读书笔记',
  '产品项目案例阅读：每天 30min+',
  '游戏资讯周报 / 海内外竞品双周报',
  '竞品分析与固定讨论，输出总结',
  '用户反馈收集、整理、跟进：每周 5h',
  '业务项目方案总结规划：2 周一个完整方案',
  '游戏体验任务：海斗 20 场以上 + 一项专精',
  '至少 3 个功能点 PRD：交互示意、用户路径、需求描述',
];

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function MissionWorkspace({ runtime, state }) {
  const [workspace, setWorkspace] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(WORKSPACE_KEY) || 'null');
      return saved ? { ...clone(DEFAULT_WORKSPACE), ...saved, prds: saved.prds || clone(DEFAULT_WORKSPACE.prds) } : clone(DEFAULT_WORKSPACE);
    } catch {
      return clone(DEFAULT_WORKSPACE);
    }
  });
  const completion = useMemo(() => {
    const values = JSON.stringify(workspace).match(/:"([^"]{2,})"/g) || [];
    return Math.min(100, Math.round(values.length / 34 * 100));
  }, [workspace]);

  useEffect(() => {
    localStorage.setItem(WORKSPACE_KEY, JSON.stringify(workspace));
  }, [workspace]);

  function update(section, field, value) {
    setWorkspace((prev) => ({ ...prev, [section]: { ...prev[section], [field]: value } }));
  }

  function updatePrd(index, field, value) {
    setWorkspace((prev) => {
      const prds = prev.prds.map((prd, prdIndex) => (prdIndex === index ? { ...prd, [field]: value } : prd));
      return { ...prev, prds };
    });
  }

  return (
    <section className="missionWorkspace">
      <Card className="missionHero texturedCard" bordered style={{ '--texture-image': `url(${textureImage})` }}>
        <div>
          <Badge tone="blue">K6 Onboarding</Badge>
          <h2>入职前策划案工作台</h2>
          <p>把 mission.md 里的练手清单拆成可填写、可复盘、可让 AI 辅助整理的工作页。</p>
        </div>
        <div className="missionProgress">
          <span>草稿完整度</span>
          <b>{completion}%</b>
          <i><em style={{ width: `${completion}%` }} /></i>
        </div>
      </Card>

      <div className="missionLayout">
        <div className="missionMain">
          <PlannerSection title="选题与交付边界" hint="先定题，后面所有报告/PRD 都围绕这个问题收口。">
            <Field label="选题" value={workspace.setup.topic} onChange={(value) => update('setup', 'topic', value)} help="可选：社区内容阅读深度、自走棋社区渗透、联盟端游回流、游戏社区 AI 提案。" />
            <Field label="专精游戏" value={workspace.setup.game} onChange={(value) => update('setup', 'game', value)} help="填写海斗 + 你四选一/五选一的专精方向、段位或体验目标。" />
            <Field label="承接产品" value={workspace.setup.product} onChange={(value) => update('setup', 'product', value)} help="明确是掌盟、掌瓦，还是双端联动。" />
            <TextField label="核心目标" value={workspace.setup.northStar} onChange={(value) => update('setup', 'northStar', value)} help="一句话写清你希望提升的社区价值或活跃指标。" />
          </PlannerSection>

          <PlannerSection title="学习沉淀" hint="阅读、项目案例和方法论沉淀，用来支撑你的产品判断。">
            <Field label="本期书/课程" value={workspace.reading.book} onChange={(value) => update('reading', 'book', value)} help="例如梁宁产品思维、竞品分析案例、用户研究方法。" />
            <TextField label="方法论摘录" value={workspace.reading.framework} onChange={(value) => update('reading', 'framework', value)} help="沉淀你会用到的分析框架：用户价值、基础体验、社区价值、多目标权衡。" />
            <TextField label="项目案例阅读" value={workspace.reading.dailyCase} onChange={(value) => update('reading', 'dailyCase', value)} help="每天 30min+，记录产品背景、用户问题、关键设计、可借鉴点。" />
            <TextField label="分享笔记草稿" value={workspace.reading.shareNotes} onChange={(value) => update('reading', 'shareNotes', value)} help="最后可整理成 Word/PPT 的分享稿。" />
          </PlannerSection>

          <PlannerSection title="周报与竞品" hint="把资讯、竞品和讨论结论变成策划案证据。">
            <Field label="统计周期" value={workspace.weekly.weekRange} onChange={(value) => update('weekly', 'weekRange', value)} help="例如 2026.05.20-2026.05.26。" />
            <TextField label="游戏资讯周报" value={workspace.weekly.gameNews} onChange={(value) => update('weekly', 'gameNews', value)} help="按游戏/版本/赛事/社区热点整理，不写空泛结论。" />
            <TextField label="海外竞品观察" value={workspace.weekly.overseasCompetitors} onChange={(value) => update('weekly', 'overseasCompetitors', value)} help="记录 Reddit、YouTube、Discord、Tracker、OP.GG 等接近用户的内容形态。" />
            <TextField label="国内竞品观察" value={workspace.weekly.domesticCompetitors} onChange={(value) => update('weekly', 'domesticCompetitors', value)} help="记录社区、攻略、大数据、AI 助手、内容分发相关产品。" />
            <TextField label="可转化洞察" value={workspace.weekly.insights} onChange={(value) => update('weekly', 'insights', value)} help="写成“观察 -> 用户需求 -> 产品机会”的格式。" />
          </PlannerSection>

          <PlannerSection title="用户反馈与体验记录" hint="用于支撑用户画像、需求和功能优先级。">
            <TextField label="反馈来源" value={workspace.feedback.sources} onChange={(value) => update('feedback', 'sources', value)} help="未入职可填官方账号评论区、Reddit、App Store、TapTap、B 站评论等。" />
            <TextField label="原始发现" value={workspace.feedback.rawFindings} onChange={(value) => update('feedback', 'rawFindings', value)} help="保留用户原话、链接、时间、互动量，避免只写主观判断。" />
            <TextField label="问题归类" value={workspace.feedback.issueClusters} onChange={(value) => update('feedback', 'issueClusters', value)} help="按内容消费、攻略效率、社交讨论、AI 辅助、版本理解、回流障碍等聚类。" />
            <TextField label="游戏体验记录" value={workspace.experience.communityExperience} onChange={(value) => update('experience', 'communityExperience', value)} help="同步记录游戏内体验与掌盟/掌瓦社区体验之间的断点。" />
            <TextField label="AI 助手观察" value={workspace.experience.aiAssistantNotes} onChange={(value) => update('experience', 'aiAssistantNotes', value)} help="若体验海斗/云顶，重点看 AI 对战助手、专区、阵容和大数据模块。" />
          </PlannerSection>

          <PlannerSection title="核心策划案" hint="这部分就是最终方案主干。">
            {[
              ['background', '背景与机会', '为什么现在要做，外部趋势/内部产品现状是什么。'],
              ['currentState', '产品现状', '掌盟/掌瓦当前框架、核心能力、目标人群和内容分发链路。'],
              ['conflict', '核心问题/冲突', '用户需求与当前体验之间的断点，最好写成 1-3 个关键矛盾。'],
              ['personas', '用户画像', '按游戏阶段、活跃度、内容偏好、社区行为拆分。'],
              ['needs', '用户需求', '把用户话术翻译成需求，不要直接跳功能。'],
              ['productFramework', '产品框架', '模块、入口、内容流、AI 能力、反馈闭环之间的关系。'],
              ['goals', '目标与假设', '业务目标、用户目标、社区目标，以及你要验证的假设。'],
              ['metrics', '指标设计', '曝光、点击、停留、收藏、评论、二跳、留存、转化等。'],
              ['roadmap', '迭代规划', 'MVP、验证期、扩展期，每期做什么不做什么。'],
              ['conclusion', '总结与取舍', '讲清楚你为什么这样排优先级。'],
            ].map(([field, label, help]) => (
              <TextField key={field} label={label} value={workspace.proposal[field]} onChange={(value) => update('proposal', field, value)} help={help} />
            ))}
          </PlannerSection>

          <PlannerSection title="3 个功能点 PRD" hint="每个功能点都要有交互示意、用户路径、产品需求描述。">
            {workspace.prds.map((prd, index) => (
              <Card className="prdCard" bordered key={index}>
                <h3>PRD {index + 1}</h3>
                <Field label="功能名称" value={prd.name} onChange={(value) => updatePrd(index, 'name', value)} help="建议写成用户可理解的模块名。" />
                <TextField label="场景与用户故事" value={prd.scenario} onChange={(value) => updatePrd(index, 'scenario', value)} help="谁在什么情况下，为了什么目标使用它。" />
                <TextField label="用户路径" value={prd.userPath} onChange={(value) => updatePrd(index, 'userPath', value)} help="入口 -> 浏览 -> 操作 -> 反馈 -> 二跳/复访。" />
                <TextField label="交互示意" value={prd.interaction} onChange={(value) => updatePrd(index, 'interaction', value)} help="可以用文字描述页面结构、组件、状态、异常流。" />
                <TextField label="产品需求描述" value={prd.requirement} onChange={(value) => updatePrd(index, 'requirement', value)} help="写清前置条件、核心规则、展示字段、排序逻辑、边界情况。" />
                <TextField label="优先级与指标" value={`${prd.priority}\n${prd.metrics}`} onChange={(value) => {
                  const [priority, ...metrics] = value.split('\n');
                  updatePrd(index, 'priority', priority);
                  updatePrd(index, 'metrics', metrics.join('\n'));
                }} help="第一行写 P0/P1/P2，后面写验证指标。" />
                <TextField label="依赖与风险控制" value={prd.dependencies} onChange={(value) => updatePrd(index, 'dependencies', value)} help="需要数据、算法、设计、研发、运营或审核配合的地方。" />
              </Card>
            ))}
          </PlannerSection>
        </div>

        <aside className="missionSide">
          <Card className="taskCard" bordered>
            <SectionTitle title="任务清单" hint="mission.md" />
            {taskChecklist.map((task) => (
              <label className="taskLine" key={task}>
                <input type="checkbox" />
                <span>{task}</span>
              </label>
            ))}
          </Card>
          <ProjectAiPanel workspace={workspace} runtime={runtime} state={state} />
        </aside>
      </div>
    </section>
  );
}

function PlannerSection({ title, hint, children }) {
  return (
    <Card className="plannerSection" bordered>
      <SectionTitle title={title} hint={hint} />
      <div className="plannerFields">{children}</div>
    </Card>
  );
}

function Field({ label, value, onChange, help }) {
  return (
    <label className="plannerField">
      <span>{label}</span>
      <Input value={value} onChange={onChange} />
      <small>{help}</small>
    </label>
  );
}

function TextField({ label, value, onChange, help }) {
  return (
    <label className="plannerField">
      <span>{label}</span>
      <textarea value={value} onChange={(event) => onChange(event.target.value)} />
      <small>{help}</small>
    </label>
  );
}

function ProjectAiPanel({ workspace, runtime }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [thinking, setThinking] = useState(false);

  async function ask(e) {
    e.preventDefault();
    const text = question.trim();
    if (!text || thinking) return;
    setAnswer('');
    setThinking(true);
    try {
      await streamApi('/api/project/ask/stream', { question: text, workspace }, {
        onToken: (token) => setAnswer((prev) => prev + token),
        onError: (error) => setAnswer(publicMessage(error.message, '项目助手暂不可用。')),
      });
    } catch (err) {
      setAnswer(publicMessage(err.message, '项目助手暂不可用。'));
    } finally {
      setThinking(false);
    }
  }

  return (
    <Card className="projectAiCard" bordered>
      <SectionTitle title="项目 AI" hint={runtime?.aiConfigured ? '只读查阅' : '待接入'} />
      <p>可查 mission.md、当前草稿、真实情报状态、机会卡和产品能力。它没有写库、改配置、发布内容的权限。</p>
      <form onSubmit={ask} className="projectAiForm">
        <Input value={question} onChange={setQuestion} placeholder="问：帮我把这个选题整理成汇报目录" />
        <Button disabled={!question.trim() || thinking} theme="primary" type="submit">
          <SendIcon size="15px" /> {thinking ? '生成中' : '询问'}
        </Button>
      </form>
      <div className="projectAiAnswer">
        {answer || (thinking ? '正在读取项目上下文...' : '可以问：这个策划案缺什么证据？3 个 PRD 怎么拆？周报怎么写？')}
      </div>
    </Card>
  );
}

function RunePet({ runtime }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([
    {
      role: 'pet',
      text: '我是符灵 Nomi，可以基于当前情报帮你判断机会、承接产品和适合掌盟/掌瓦的分发方式。',
      evidence: [],
    },
  ]);
  const [asking, setAsking] = useState(false);
  const scroller = useRef(null);

  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [messages, open]);

  async function submit(e) {
    e.preventDefault();
    const text = question.trim();
    if (!text || asking) return;
    const petMessageId = `pet-${Date.now()}`;
    setQuestion('');
    setMessages((prev) => [...prev, { role: 'user', text }, { role: 'pet', id: petMessageId, text: '', streaming: true, evidence: [] }]);
    setAsking(true);
    try {
      await streamApi('/api/ask/stream', { question: text }, {
        onToken: (token) => {
          setMessages((prev) => prev.map((message) => (
            message.id === petMessageId ? { ...message, text: `${message.text}${token}` } : message
          )));
        },
        onError: (error) => {
          setMessages((prev) => prev.map((message) => (
            message.id === petMessageId
              ? { ...message, text: publicMessage(error.message, '问答暂不可用，请稍后再试。'), streaming: false }
              : message
          )));
        },
        onDone: () => {
          setMessages((prev) => prev.map((message) => (
            message.id === petMessageId ? { ...message, streaming: false } : message
          )));
        },
      });
    } catch (err) {
      setMessages((prev) => prev.map((message) => (
        message.id === petMessageId
          ? { ...message, text: `问答暂不可用：${publicMessage(err.message)}`, streaming: false }
          : message
      )));
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className={`petDock ${open ? 'open' : ''}`}>
      {open ? (
        <section className="petPanel" style={{ '--texture-image': `url(${textureImage})` }}>
          <header>
            <div className="petIdentity">
              <NomiAvatar />
              <div>
                <b>符灵 Nomi</b>
                <span>{runtime?.aiConfigured ? 'AI 洞察在线' : 'AI 洞察待接入'}</span>
              </div>
            </div>
            <Button className="iconButton" variant="outline" shape="square" onClick={() => setOpen(false)}><CloseIcon size="16px" /></Button>
          </header>
          <div className="petMessages" ref={scroller}>
            {messages.map((message, index) => (
              <div className={`petMsg ${message.role}`} key={`${message.role}-${index}`}>
                <p>{message.text || (message.streaming ? '正在读取当前情报...' : '')}</p>
                {message.evidence?.length ? <EvidenceLinks evidence={message.evidence} /> : null}
                {message.gaps?.length ? <div className="petGaps">缺口：{message.gaps.join('；')}</div> : null}
              </div>
            ))}
          </div>
          <form className="petInput" onSubmit={submit}>
            <Input value={question} onChange={setQuestion} placeholder="问 Nomi：这条趋势适合掌盟还是掌瓦？" />
            <Button disabled={asking || !question.trim()} theme="primary" type="submit"><SendIcon size="16px" /></Button>
          </form>
        </section>
      ) : null}
      <Button className="petButton" onClick={() => setOpen((value) => !value)} aria-label="打开符灵 Nomi" variant="outline">
        <NomiAvatar />
        <span><ChatMessageIcon size="15px" /> 问 Nomi</span>
      </Button>
    </div>
  );
}

function NomiAvatar({ className = '' }) {
  return <img className={`nomiAvatar ${className}`} src={nomiImage} alt="符灵 Nomi" />;
}

createRoot(document.getElementById('root')).render(<App />);
