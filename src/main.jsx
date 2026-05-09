import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Alert, Button, Card, Input, Select, Tag } from 'tdesign-react';
import {
  ActivityIcon,
  ChatMessageIcon,
  CloseIcon,
  DataBaseIcon,
  ErrorCircleIcon,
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
    .replace(/deepseek[-_\w]*/gi, 'AI 引擎')
    .replace(/DEEPSEEK_API_KEY/gi, 'AI 配置')
    .replace(/YOUTUBE_API_KEY/gi, '评论区配置')
    .replace(/no[-_\s]?mock/gi, '数据策略')
    .replace(/mock/gi, '占位内容')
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
            <h1>今日 Riot 热点情报</h1>
          </div>
        </div>
        <div className="actions">
          <Button className="actionButton collectButton" onClick={() => runAction('collect')} disabled={!!busy || runtime?.collecting} variant="outline">
            <RefreshIcon size="16px" /> {busy === 'collect' || runtime?.collecting ? '更新中' : '更新情报'}
          </Button>
          <Button className="actionButton aiButton" onClick={() => runAction('analyze')} disabled={!!busy || runtime?.analyzing} theme="primary">
            <StarIcon size="16px" /> {busy === 'analyze' || runtime?.analyzing ? '分析中' : 'AI 分析'}
          </Button>
        </div>
      </header>

      {error ? <Empty tone="danger">{error}</Empty> : null}

      <section className="heroCanvas" style={{ '--hero-image': `url(${heroImage})` }}>
        <div className="orbitalFrame" />
        <div className="heroCanvasTop">
          <div>
            <Badge tone="blue">AI Native</Badge>
            <Badge tone="gold">Global Signals</Badge>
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
        <Kpi icon={ErrorCircleIcon} label="风险提示" value={today.riskCount} />
      </section>

      <InsightDeck insights={insightDeck} />

      <section className="contentGrid">
        <Card className="sectionCard hotCard" bordered>
          <SectionTitle title="今天最值得看的内容" hint={`${today.day} · 按综合热度排序`} />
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
            <h2>趋势瀑布流</h2>
            <p>继续向下刷完整洞察、用户评论、官方内容和产品评价。</p>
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
              ['risk', '风险'],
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

      <AdminPanel state={state} runtime={runtime} sourceStatus={sourceStatus} counts={counts} />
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
    riskCount: ai.risk_notes?.length || 0,
  };
}

function buildInsightDeck(state) {
  const ai = state?.ai?.analysis || {};
  const opportunity = ai.opportunity_cards?.[0];
  const risk = ai.risk_notes?.[0];
  const gap = ai.data_gaps?.[0];
  const finding = ai.summary?.top_findings?.[0];
  return [
    {
      type: 'opportunity',
      title: opportunity?.title || '等待下一条产品机会',
      label: '产品机会',
      body: opportunity?.recommended_product_form || opportunity?.user_need_hypothesis || finding || '新的高价值机会会在分析完成后出现。',
      meta: opportunity?.fit_product || opportunity?.related_game || '待判断',
      evidence: opportunity?.evidence || [],
    },
    {
      type: 'risk',
      title: risk?.risk || '风险雷达稳定',
      label: '风险雷达',
      body: risk?.recommendation || '暂未发现需要立即处理的高优风险。',
      meta: risk?.evidence?.[0]?.source || '持续监控',
      evidence: risk?.evidence || [],
    },
    {
      type: 'gap',
      title: '下一步补强',
      label: '数据缺口',
      body: gap || ai.next_real_collection_steps?.[0] || '继续扩大近用户讨论与官方评论区覆盖。',
      meta: '采集建议',
      evidence: [],
    },
  ];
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
  const risks = (ai.risk_notes || []).map((risk, index) => ({
    kind: 'risk',
    id: `risk-${index}-${risk.risk}`,
    title: risk.risk,
    body: risk.recommendation,
    evidence: risk.evidence || [],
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
  const items = [...cards, ...risks, ...signals.sort((a, b) => b.heat - a.heat)];
  return items
    .filter((item) => filter === 'all' || item.kind === filter)
    .filter((item) => categoryFilter === 'all' || item.category === categoryFilter || item.kind === 'opportunity' || item.kind === 'risk')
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
            <Badge tone={item.type === 'risk' ? 'warn' : item.type === 'opportunity' ? 'blue' : 'gold'}>{item.meta}</Badge>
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
            <div><b>{fmt(analysis.risk_notes?.length)}</b><span>风险</span></div>
            <div><b>{fmt(analysis.data_gaps?.length)}</b><span>缺口</span></div>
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
    <details className="adminPanel">
      <summary>
        <span>后台管理与信源状态</span>
        <Badge tone={counts.blocked ? 'warn' : 'good'}>{counts.blocked ? `${counts.blocked} blocked` : 'ok'}</Badge>
      </summary>
      <div className="adminGrid">
        <Card className="adminCard" bordered>
          <h2>运行状态</h2>
          <StatusRow label="数据策略" value={runtime?.noMockPolicy ? '已启用' : '待确认'} tone={runtime?.noMockPolicy ? 'good' : 'warn'} />
          <StatusRow label="AI 引擎" value={runtime?.deepseekConfigured ? '在线' : '待接入'} tone={runtime?.deepseekConfigured ? 'good' : 'warn'} />
          <StatusRow label="评论区接入" value={runtime?.youtubeKeyConfigured ? '在线' : '待接入'} tone={runtime?.youtubeKeyConfigured ? 'good' : 'warn'} />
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
    </details>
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
  if (item.kind === 'risk') {
    return (
      <Card className="feedCard cardRisk" bordered>
        <div className="feedKind"><ErrorCircleIcon size="14px" /> 风险</div>
        <h3>{item.title}</h3>
        <p>{item.body}</p>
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
    risk_feedback: '风险反馈',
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
      text: '我是符灵 Nomi，可以基于当前情报帮你判断机会、风险和适合掌盟/掌瓦的承接方式。',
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
                <span>{runtime?.deepseekConfigured ? 'AI 洞察在线' : 'AI 洞察待接入'}</span>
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
