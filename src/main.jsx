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

const API_BASE = import.meta.env.VITE_API_BASE || 'http://127.0.0.1:8787';

function fmt(n) {
  const value = Number(n || 0);
  return Number.isFinite(value) ? value.toLocaleString('zh-CN') : '0';
}

function formatTime(value) {
  if (!value) return '暂无';
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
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
    events.onerror = () => setError('SSE 连接异常，仍可手动刷新。');
    return () => events.close();
  }, []);

  async function runAction(kind) {
    setBusy(kind);
    setError('');
    try {
      const result = await api(kind === 'collect' ? '/api/collect' : '/api/analyze', { method: 'POST' });
      setPayload(result);
    } catch (err) {
      setError(err.message);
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
            <div className="eyebrow">REALTIME · NO MOCK</div>
            <h1>今日 Riot 热点情报</h1>
          </div>
        </div>
        <div className="actions">
          <Button onClick={() => runAction('collect')} disabled={!!busy || runtime?.collecting} variant="outline">
            <RefreshIcon size="16px" /> {busy === 'collect' || runtime?.collecting ? '采集中' : '真实采集'}
          </Button>
          <Button onClick={() => runAction('analyze')} disabled={!!busy || runtime?.analyzing} theme="primary">
            <StarIcon size="16px" /> {busy === 'analyze' || runtime?.analyzing ? '分析中' : 'AI 分析'}
          </Button>
        </div>
      </header>

      {error ? <Empty tone="danger">{error}</Empty> : null}

      <section className="todayHero">
        <TopSignalCard signal={today.topSignal} day={today.day} />
        <AiBriefCard ai={ai} topFinding={today.topFinding} />
      </section>

      <section className="kpis">
        <Kpi icon={ActivityIcon} label="今日真实信号" value={today.total} />
        <Kpi icon={ChatMessageIcon} label="近用户信号" value={today.userSignals} />
        <Kpi icon={RssIcon} label="Reddit 帖子" value={today.redditPosts} />
        <Kpi icon={PlayCircleIcon} label="视频/官方内容" value={today.mediaSignals} />
        <Kpi icon={StarIcon} label="AI 机会卡" value={today.opportunityCount} />
        <Kpi icon={ErrorCircleIcon} label="风险提示" value={today.riskCount} />
      </section>

      <section className="contentGrid">
        <Card className="sectionCard hotCard" bordered>
          <SectionTitle title="今天最值得看的内容" hint={`${today.day} · 按真实热度排序`} />
          <HotList signals={today.topSignals} />
        </Card>
        <Card className="sectionCard heatCard" bordered>
          <SectionTitle title="热区分布" hint="游戏与类别" />
          <FacetBoard state={state} />
        </Card>
      </section>

      <section className="feedSection">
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

function TopSignalCard({ signal, day }) {
  if (!signal) {
    return (
      <Card className="leadCard" bordered>
        <div className="leadLabel">今日头条</div>
        <h2>还没有抓到今日真实热点</h2>
        <p>不会使用模拟内容补齐。可以手动触发真实采集。</p>
      </Card>
    );
  }
  return (
    <Card className="leadCard" bordered>
      <div className="leadLabel">今日最高热度 · {day}</div>
      <a href={signal.url} target="_blank" rel="noreferrer"><h2>{signal.title}</h2></a>
      <p>{signal.raw?.contentSnippet || signal.raw?.text || '该信号来自真实采集，原始内容以外链为准。'}</p>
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
      <div className="briefStatus">
        <Badge tone={ai?.status?.ok ? 'good' : 'warn'}>{ai?.metadata?.model || 'DeepSeek'}</Badge>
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
        <Empty>{ai?.status?.message || '尚未有真实 AI 分析结果。'}</Empty>
      )}
    </Card>
  );
}

function HotList({ signals }) {
  if (!signals?.length) return <Empty>没有今日真实热点。不会用模拟数据补齐。</Empty>;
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
      <Icon size="18px" />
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
          <StatusRow label="No mock" value={runtime?.noMockPolicy ? '启用' : '未启用'} tone={runtime?.noMockPolicy ? 'good' : 'danger'} />
          <StatusRow label="DeepSeek" value={runtime?.deepseekConfigured ? '已配置' : '未配置'} tone={runtime?.deepseekConfigured ? 'good' : 'warn'} />
          <StatusRow label="YouTube API" value={runtime?.youtubeKeyConfigured ? '已配置' : '未配置'} tone={runtime?.youtubeKeyConfigured ? 'good' : 'warn'} />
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
                <b>{run.type === 'collect' ? '真实采集' : 'AI 分析'}</b>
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
  if (!items.length) return <Empty>没有匹配到真实内容。不会用模拟数据补齐。</Empty>;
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
      text: '我是符灵 Nomi，只基于真实抓取和真实 AI 分析回答。你可以问我：今天掌瓦最值得看的机会是什么？哪些话题不适合放大？',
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
        setMessages((prev) => [...prev, { role: 'pet', text: result.message || '真实 API 没有返回可用结果。', evidence: [] }]);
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
      setMessages((prev) => [...prev, { role: 'pet', text: `真实问答失败：${err.message}`, evidence: [] }]);
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className={`petDock ${open ? 'open' : ''}`}>
      {open ? (
        <section className="petPanel">
          <header>
            <div className="petIdentity">
              <RuneSprite />
              <div>
                <b>符灵 Nomi</b>
                <span>{runtime?.deepseekConfigured ? 'DeepSeek V4 Pro 在线' : '等待真实模型 key'}</span>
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
            {asking ? <div className="petMsg pet"><p>正在调用真实 DeepSeek，不会生成模拟回答...</p></div> : null}
          </div>
          <form className="petInput" onSubmit={submit}>
            <Input value={question} onChange={setQuestion} placeholder="问 Nomi：这条趋势适合掌盟还是掌瓦？" />
            <Button disabled={asking || !question.trim()} theme="primary" type="submit"><SendIcon size="16px" /></Button>
          </form>
        </section>
      ) : null}
      <Button className="petButton" onClick={() => setOpen((value) => !value)} aria-label="打开符灵 Nomi" variant="outline">
        <RuneSprite />
        <span><ChatMessageIcon size="15px" /> 问 Nomi</span>
      </Button>
    </div>
  );
}

function RuneSprite() {
  return (
    <svg className="runeSprite" viewBox="0 0 120 120" role="img" aria-label="原创符灵 Nomi">
      <defs>
        <radialGradient id="bodyGlow" cx="50%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#e8f3ff" />
          <stop offset="55%" stopColor="#5e8fff" />
          <stop offset="100%" stopColor="#0052d9" />
        </radialGradient>
        <linearGradient id="leaf" x1="0" x2="1">
          <stop offset="0%" stopColor="#00a870" />
          <stop offset="100%" stopColor="#0052d9" />
        </linearGradient>
      </defs>
      <path d="M33 33 C24 16 31 10 47 25" fill="none" stroke="#0052d9" strokeWidth="7" strokeLinecap="round" />
      <path d="M87 33 C96 16 89 10 73 25" fill="none" stroke="#0052d9" strokeWidth="7" strokeLinecap="round" />
      <ellipse cx="60" cy="65" rx="38" ry="42" fill="url(#bodyGlow)" />
      <path d="M34 51 C42 35 78 35 86 51 C78 45 42 45 34 51Z" fill="#e8f3ff" opacity=".92" />
      <circle cx="47" cy="62" r="6" fill="#1f2933" />
      <circle cx="73" cy="62" r="6" fill="#1f2933" />
      <circle cx="49" cy="60" r="2" fill="#fff" />
      <circle cx="75" cy="60" r="2" fill="#fff" />
      <path d="M54 78 Q60 84 66 78" fill="none" stroke="#1f2933" strokeWidth="4" strokeLinecap="round" />
      <path d="M26 76 C11 73 10 57 27 55" fill="none" stroke="url(#leaf)" strokeWidth="8" strokeLinecap="round" />
      <path d="M94 76 C109 73 110 57 93 55" fill="none" stroke="url(#leaf)" strokeWidth="8" strokeLinecap="round" />
      <path d="M45 99 Q60 111 75 99" fill="none" stroke="#00a870" strokeWidth="6" strokeLinecap="round" />
      <circle cx="60" cy="30" r="7" fill="#00a870" />
    </svg>
  );
}

createRoot(document.getElementById('root')).render(<App />);
