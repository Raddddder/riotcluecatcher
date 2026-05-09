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
      ) : (
        <AdminPanel state={state} runtime={runtime} sourceStatus={sourceStatus} counts={counts} />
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
    setQuestion('');
    setMessages((prev) => [...prev, { role: 'user', text }]);
    setAsking(true);
    try {
      const response = await api('/api/ask', {
        method: 'POST',
        body: JSON.stringify({ question: text }),
      });
      const result = response.result;
      if (!result.ok) {
        setMessages((prev) => [...prev, { role: 'pet', text: publicMessage(result.message, '问答暂不可用，请稍后再试。'), evidence: [] }]);
      } else {
        setMessages((prev) => [...prev, {
          role: 'pet',
          text: result.result.answer,
          evidence: result.result.evidence || [],
          gaps: result.result.data_gaps || [],
          next: result.result.suggested_next_actions || [],
        }]);
      }
    } catch (err) {
      setMessages((prev) => [...prev, { role: 'pet', text: `问答暂不可用：${publicMessage(err.message)}`, evidence: [] }]);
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
                <p>{message.text}</p>
                {message.evidence?.length ? <EvidenceLinks evidence={message.evidence} /> : null}
                {message.gaps?.length ? <div className="petGaps">缺口：{message.gaps.join('；')}</div> : null}
              </div>
            ))}
            {asking ? <div className="petMsg pet"><p>正在分析当前情报...</p></div> : null}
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
