import {useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties} from 'react';
import {ROLES, LABELS, selectedIds} from './selection';
import {initialSnapshot, Reader} from './reader';
import {EvidenceCrop} from './EvidenceCrop';
import {overlappingRoles} from './highlightGeometry';
import type {Candidate, Mode, Role} from './types';

const facet = (role: Role) => ({'--facet': `var(--${role})`} as CSSProperties);
const roles: Record<Role, string> = {
  objective: 'What is being asked', novelty: 'What the paper adds', method: 'How it was studied',
  result: 'What the study found', caveat: 'What qualifies the result',
};

const roleZh: Record<Role, string> = {objective: '研究问题', method: '研究方法', result: '研究发现', caveat: '局限', novelty: '贡献'};

const readingCues = {
  topic: ['What is this paper about?', '这篇论文研究什么？'],
  reason: ['Why was this research conducted?', '为什么开展这项研究？'],
  subjects: ['Who or what was studied?', '研究对象是谁或是什么？'],
  method: ['How was the study conducted?', '研究是如何开展的？'],
  result: ['What did the researchers find?', '研究者发现了什么？'],
  caveat: ['What are the limitations?', '这项研究有哪些局限？'],
  novelty: ['What does this work contribute?', '这项研究有哪些贡献？'],
} as const;

const headerText = {
  topic: ['What', '主题', 'What', '什么'],
  reason: ['Why', '缘由', 'Why', '为什么'],
  subjects: ['Who / What', '研究对象', 'Who or what', '研究对象'],
  method: ['How', '方法', 'How', '如何'],
  result: ['Findings', '发现', 'find', '发现'],
  caveat: ['Limits', '局限', 'limitations', '局限'],
  novelty: ['Contribution', '贡献', 'contribute', '贡献'],
} as const;

function cueFor(node: Candidate, opening: string[]): keyof typeof readingCues {
  if (node.role === 'result' || node.role === 'caveat' || node.role === 'novelty') return node.role;
  if (/\b(gap|motivation|research rationale)\b/i.test(node.id + ' ' + node.label)) return 'reason';
  if (/\b(sample|population|subjects|participants)\b/i.test(node.id) ||
      /why (?:study|recruit|select|sample)\b|how .*chose|who took part|selection criteria/i.test(node.label)) return 'subjects';
  if (opening.includes(node.id) || node.role === 'objective') return 'topic';
  return 'method';
}

function Passage({candidate, secondary, jump, translations, inNode = false}: {candidate: Candidate; translations?: string[]; inNode?: boolean; secondary: Role[]; jump: (index: number) => void}) {
  return <div className="source-quote" style={facet(candidate.role)}>
    {!inNode && <span className="source-role"><i className="swatch" />{translations ? roleZh[candidate.role] : LABELS[candidate.role]}{secondary.length > 0 && <small>Also {secondary.map(role => LABELS[role]).join(", ")}</small>}</span>}
    {candidate.anchors.map((anchor, index) => {
      return <button className="source-fragment" key={index}
        aria-label={translations ? `查看原文，第 ${anchor.page} 页，选段 ${index + 1}` : `View ${anchor.region ?? candidate.label}, page ${anchor.page}, selection ${index + 1}`}
        onClick={() => jump(index)}>
        <span lang={translations ? 'zh-CN' : 'en'}>{translations?.[index] ?? anchor.region ?? anchor.text.replace(/\s+/g, ' ')}</span>
        <small>{translations ? '第 ' : 'p. '}{anchor.page}{translations && ' 页'} ↗</small>
      </button>;
    })}
  </div>;
}

export default function App() {
  const container = useRef<HTMLDivElement>(null);
  const viewer = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const focusReadingHeading = useRef(false);
  const reader = useRef<Reader | null>(null);
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [sidebar, setSidebar] = useState(true);
  const previousMode = useRef<Exclude<Mode, 'original'>>('focus');
  const [chinese, setChinese] = useState(false);
  const [expandedCue, setExpandedCue] = useState<{paper: string; index: number; nodeId?: string} | null>(null);
  const [zoom, setZoom] = useState('auto');
  const [pageInput, setPageInput] = useState('1');

  useEffect(() => {
    let lastPage = 1;
    const instance = new Reader(container.current!, viewer.current!, next => {
      if (next.page !== lastPage) {
        lastPage = next.page;
        setPageInput(String(next.page));
      }
      setSnapshot(next);
    });
    reader.current = instance;
    void instance.start();
    return () => { instance.dispose(); reader.current = null; };
  }, []);

  const {data, selection, ready} = snapshot;
  const mode = selection?.mode ?? 'focus';
  const paper = snapshot.library.find(entry => entry.id === snapshot.paper);
  const translated = chinese && Boolean(snapshot.passagesZh);
  const t = (en: string, zh: string) => translated ? zh : en;
  const label = (en: string) => translated ? paper?.labelsZh?.[en] ?? en : en;
  const roleLabel = (role: Role) => translated ? roleZh[role] : LABELS[role];
  const cues = useMemo(() => {
    if (!data) return [];
    const groups = new Map<keyof typeof readingCues, Candidate[]>();
    for (const node of data.candidates) {
      const key = cueFor(node, data.opening);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(node);
    }
    return (Object.keys(readingCues) as (keyof typeof readingCues)[])
      .filter(key => groups.has(key)).map(key => ({title: readingCues[key], header: headerText[key], nodes: groups.get(key)!}));
  }, [data]);
  const selected = data?.candidates.find(node => node.id === selection?.selected);
  const stopIndex = mode === 'focus' && selected ? cues.findIndex(cue => cue.nodes.includes(selected))
    : expandedCue?.paper === snapshot.paper ? expandedCue.index : -1;
  useLayoutEffect(() => {
    const trigger = panel.current?.querySelector<HTMLButtonElement>('.question-toggle[aria-expanded="true"]');
    if (trigger && panel.current) {
      panel.current.scrollTop += trigger.getBoundingClientRect().top - panel.current.getBoundingClientRect().top;
    } else panel.current?.scrollTo(0, 0);
    if (focusReadingHeading.current) {
      focusReadingHeading.current = false;
      const target = trigger ?? panel.current?.querySelector<HTMLElement>('.question-toggle, h1[tabindex="-1"]');
      target?.focus({preventScroll: true});
    }
  }, [snapshot.paper, mode, stopIndex]);
  const secondaryRoles = useMemo(() => new Map(data?.candidates.map(candidate =>
    [candidate.id, overlappingRoles(candidate, data.candidates)])), [data]);
  const shown = data && selection ? selectedIds(data, selection) : new Set<string>();
  const availableRoles = ROLES.filter(role => data?.candidates.some(candidate => candidate.role === role));
  const legendRoles = availableRoles.filter(role => data?.candidates.some(candidate => candidate.role === role && shown.has(candidate.id)));
  const explore = (data?.candidates ?? []).filter(candidate => shown.has(candidate.id));
  if (data?.candidateOrder !== 'document') {
    explore.sort((a, b) => a.anchors[0].page - b.anchors[0].page || a.anchors[0].boxes[0][1] - b.anchors[0].boxes[0][1]);
  }
  const showGuidedNode = (index: number, node?: Candidate) => {
    setExpandedCue({paper: snapshot.paper, index, nodeId: node?.id});
    if (node?.anchors.length === 1) reader.current?.jumpTo(node.id, 0);
    else {
      reader.current?.clearStop();
      if (node && node.anchors.length > 1) reader.current?.scrollToAnchor(node.id, 0, 'smooth');
    }
  };
  const step = (index: number, focusHeading = true) => {
    focusReadingHeading.current = focusHeading;
    const nodes = cues[index]?.nodes;
    showGuidedNode(index, nodes?.length === 1 ? nodes[0] : undefined);
  };
  const overview = () => step(-1);
  const jump = (id: string, index = 0) => {
    reader.current?.jumpTo(id, index);
  };
  const navigate = (number: number) => {
    reader.current?.page(number);
    setPageInput(String(reader.current?.snapshot.page ?? 1));
  };
  const setMode = (nextMode: Exclude<Mode, 'original'>) => {
    if (mode === nextMode) return;
    setExpandedCue(cue => cue?.nodeId ? {...cue, nodeId: undefined} : cue);
    reader.current?.clearStop();
    reader.current?.setMode(nextMode);
  };
  const showPanel = () => {
    reader.current?.setMode(previousMode.current);
    setSidebar(true);
  };
  const togglePanel = () => {
    if (!sidebar) {
      showPanel();
      return;
    }
    if (mode !== 'original') previousMode.current = mode;
    reader.current?.setMode('original');
    setSidebar(false);
  };
  const guidedPassage = (candidate: Candidate) => {
    const sourceStop = data?.route.find(item => item.id === candidate.id);
    return <div key={candidate.id} className="passage-group">
      <Passage inNode translations={translated ? snapshot.passagesZh?.[candidate.id] : undefined} candidate={candidate} secondary={secondaryRoles.get(candidate.id) ?? []}
        jump={index => reader.current?.jumpTo(candidate.id, index, 'guided-excerpt')} />
      {sourceStop?.note && <details className="evidence-note"><summary>{t('Reading note', '阅读提示')}</summary>
        <p>{label(sourceStop.note)}</p></details>}
      {sourceStop?.visual?.map(visual => <EvidenceCrop key={visual.page + '-' + visual.box.join(',')}
        reader={reader.current!} visual={visual} chinese={translated} label={label} />)}
    </div>;
  };
  const questionList = <nav className="question-list" aria-label="Guiding questions">
    {cues.map((cue, index) => {
      const expanded = index === stopIndex;
      const shortLabel = t(cue.header[0], cue.header[1]);
      const fullQuestion = t(cue.title[0], cue.title[1]);
      const emphasis = t(cue.header[2], cue.header[3]);
      const [before, after] = fullQuestion.split(emphasis);
      return <section className="guided-question" data-expanded={expanded} key={index}>
        <h2><button id={`question-${index}`} className="question-toggle" aria-expanded={expanded}
          aria-label={`${shortLabel}: ${fullQuestion}`} aria-controls={`answer-${index}`}
          onClick={() => expanded ? step(-1, false) : step(index)}>
          <span className="cue-copy">
            <span className="cue-short">{shortLabel}</span>
            <span className="cue-full">{before}<strong>{emphasis}</strong>{after}</span>
          </span>
          <span aria-hidden="true">{expanded ? '−' : '+'}</span>
        </button></h2>
        <div className="question-nodes" id={`answer-${index}`} hidden={!expanded} aria-labelledby={`question-${index}`}>
          {expanded && <>
            {cue.nodes.map(candidate => {
              const open = selected ? selected === candidate
                : expandedCue?.paper === snapshot.paper && expandedCue.nodeId === candidate.id;
              const nodeId = `node-${index}-${candidate.id}`;
              const pages = [...new Set(candidate.anchors.map(anchor => anchor.page))];
              const pageText = pages.length > 1 && pages.every((page, i) => page === pages[0] + i)
                ? `${pages[0]}–${pages[pages.length - 1]}` : pages.join(', ');
              return <div className="reading-node" key={nodeId} style={facet(candidate.role)}>
                <button type="button" className="node-toggle" aria-expanded={open} aria-controls={nodeId}
                  aria-describedby={`${nodeId}-role`}
                  onClick={() => showGuidedNode(index, open ? undefined : candidate)}>
                  <i className="swatch" aria-hidden="true"/>
                  <span className="node-label">{label(candidate.label)}</span>
                  <small>{translated ? '第 ' : pages.length === 1 ? 'p. ' : 'pp. '}{pageText}{translated && ' 页'}</small>
                  <span aria-hidden="true">{open ? '▾' : '▸'}</span>
                </button>
                <span id={`${nodeId}-role`} hidden>{roleLabel(candidate.role)}</span>
                <div id={nodeId} hidden={!open}>{open && guidedPassage(candidate)}</div>
              </div>;
            })}
          </>}
        </div>
      </section>;
    })}
  </nav>;
  const nextCue = cues[stopIndex + 1];
  const nextTitle = nextCue && t(nextCue.title[0], nextCue.title[1]);
  const tools = (<div className="pdf-toolbar">
          <nav aria-label="PDF navigation">
            <button aria-label="Previous page" disabled={!ready || snapshot.page === 1} onClick={() => navigate(snapshot.page - 1)}>‹</button>
            <label>{t('Page','页码')} <input id="page-number" type="number" aria-label="Page number" min="1" max={snapshot.pages || 1}
              disabled={!ready} value={pageInput} onChange={e => setPageInput(e.target.value)} onBlur={() => navigate(Number(pageInput))}
              onKeyDown={e => {if (e.key === 'Enter') navigate(Number(pageInput));}}/></label>
            <span className="page-total">{snapshot.pages ? `/ ${snapshot.pages}` : ''}</span>
            <button aria-label="Next page" disabled={!ready || snapshot.page === snapshot.pages} onClick={() => navigate(snapshot.page + 1)}>›</button>
            <select id="zoom" aria-label="Zoom" value={zoom} onChange={e => {setZoom(e.target.value); reader.current?.setZoom(e.target.value);}}>
              <option value="auto">{t('Auto','自动')}</option><option value="page-width">{t('Fit width','适合宽度')}</option><option value="0.75">75%</option>
              <option value="1">100%</option><option value="1.25">125%</option><option value="1.5">150%</option><option value="2">200%</option>
            </select>
          </nav>
          {snapshot.original && <a id="original" href={snapshot.original} target="_blank" rel="noopener">{t('Original PDF','原文 PDF')} ↗</a>}
        </div>);

  return <div className="app">
    <header className="masthead">
      <label className="paper-picker"><select id="paper" aria-label="Choose paper" title={paper?.title} value={snapshot.paper}
        disabled={!snapshot.library.length} onChange={e => {if (!sidebar) showPanel(); void reader.current?.openPaper(e.target.value);}}>
        {snapshot.library.length ? snapshot.library.map(p => <option key={p.id} value={p.id}>{p.shortTitle}</option>) : <option value="">Loading papers…</option>}
      </select></label>
      {!sidebar && tools}
      <div className="panel-options">
      {snapshot.passagesZh && <button type="button" className="language-toggle" aria-label="中文阅读 / Chinese reading"
        title={translated ? 'Read in English' : '用中文阅读'} aria-pressed={chinese} onClick={() => setChinese(!chinese)}>{translated ? 'English' : '中文'}</button>}
      <button className="panel-toggle" aria-controls="sidebar" aria-expanded={sidebar} disabled={!ready} onClick={togglePanel}>
        {sidebar ? t('PDF only','仅看 PDF') : t('Show reading panel','显示阅读面板')}
      </button></div>
    </header>
    <main className="workspace">
      <section className="reading-surface" aria-label={paper?.title ?? 'Original PDF'}>
        <div className="pdf-stage">
          <div id="pdf-container" tabIndex={0} ref={container}><div id="viewer" className="pdfViewer" ref={viewer}/></div>
          <div id="distribution" aria-label="Highlighted locations" hidden={mode === 'original'}><div id="viewport-marker"/><div id="markers"/></div>
        </div>
      </section>
      <aside id="sidebar" aria-label="Paper reading panel" hidden={!sidebar}>
        <div className="mode-tabs" role="group" aria-label="Reading mode">
          {([['focus', t('Guided skim','导读')], ['explore', t('Explore','浏览')]] as const).map(([id, label]) =>
            <button key={id} disabled={!ready} onClick={() => setMode(id)} aria-pressed={mode === id}>{label}</button>)}
        </div>
        {tools}
        {ready && legendRoles.length > 0 && <div className="legend" aria-label="Highlight colors">
          {legendRoles.map(role => <span key={role} style={facet(role)} title={roles[role]}><i className="swatch"/>{roleLabel(role)}</span>)}
        </div>}
        <div className="panel-content" ref={panel} key={snapshot.paper}>
          {snapshot.status.startsWith('Unable') ? <p className="message">{snapshot.status}</p> : !ready || !data ? <p className="message">Opening the original paper…</p> :
            mode === 'focus' ? questionList : mode === 'explore' ? <>
              <div className="filters" role="group" aria-label="Highlight categories">
                {availableRoles.map(role => <button key={role} title={roles[role]} style={facet(role)} aria-pressed={selection?.enabled.has(role)}
                  onClick={() => reader.current?.toggle(role)}><i className="swatch"/>{roleLabel(role)}</button>)}
              </div>
              <div className="explore-meta">
                <span>{shown.size} {t('shown · use the page margin for local changes','组高亮 · 可在页边调整')}</span>
                <button className="quiet" onClick={() => reader.current?.reset()}>{t('Reset','重置')}</button>
              </div>
              <nav aria-label={t('Highlighted passages', '高亮选段')}>
                {explore.map(candidate => <div className="explore-item" key={candidate.id}>
                  <button className="explore-title" onClick={() => jump(candidate.id)} aria-current={candidate === selected ? 'location' : undefined}>
                    <i className="swatch" style={facet(candidate.role)}/><span>{label(candidate.label)}</span><small>p. {candidate.anchors[0].page}</small>
                  </button>
                </div>)}
              </nav>
              {!explore.length && <p className="message">{t('Enable a category to show passages here.', '选择一个类别即可查看高亮。')}</p>}
            </> : null}
        </div>
        {ready && mode === 'focus' && stopIndex >= 0 && <nav className="stop-nav" aria-label="Reading stops">
          <button className="quiet" onClick={overview}>{t('Overview', '总览')}</button>
          <button onClick={() => step(stopIndex - 1)} disabled={stopIndex === 0}>← {t('Previous','上一项')}</button>
          {nextTitle
            ? <button className="primary stop-next" onClick={() => step(stopIndex + 1)}>
              <span>{t('Next question','下一问题')} →</span>
              <small title={nextTitle}>{nextTitle}</small>
            </button>
            : <button className="primary" onClick={() => setMode('explore')}>{t('Explore more','浏览全部')} →</button>}
        </nav>}
      </aside>
    </main>
    <div id="status" className="sr-only" role="status">{snapshot.status}</div>
  </div>;
}
