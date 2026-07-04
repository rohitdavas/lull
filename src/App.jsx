import { useEffect, useMemo, useRef, useState } from 'react';
import { loadBlogIndex, fetchBlogContent } from './blogs.js';
import {
  progressiveRender,
  titleFromHeading,
  firstLineTitle,
  readTime,
  excerpt,
  slug,
} from './lib/markdown.js';

const THEMES = {
  sepia: { '--bg': '#f4ecd8', '--surface': '#faf4e3', '--fg': '#41372a', '--fg-soft': '#8c7a5f', '--border': '#e4d8bd', '--accent': '#a07d4f' },
  light: { '--bg': '#fcfcfb', '--surface': '#ffffff', '--fg': '#1b1b19', '--fg-soft': '#77756e', '--border': '#e9e8e3', '--accent': '#3a3a37' },
  dark: { '--bg': '#16161a', '--surface': '#1f1f24', '--fg': '#d8d6cf', '--fg-soft': '#8b8983', '--border': '#2e2e35', '--accent': '#c2b48f' },
};
const THEME_ORDER = ['sepia', 'light', 'dark'];
const GLYPH = { sepia: '◐', light: '☀', dark: '☾' };
const USER_SCROLL_EVENTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'];

function load(k, fb) {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch { return fb; }
}
function save(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ }
}
function uid() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

export default function App() {
  const prefs0 = load('mdreader.prefs', {}) || {};

  const [view, setView] = useState('library');
  const [currentId, setCurrentId] = useState(null);
  const [userPosts, setUserPosts] = useState(() => { const p = load('mdreader.posts', []); return Array.isArray(p) ? p : []; });
  const [blogPosts, setBlogPosts] = useState([]);
  const [blogsLoaded, setBlogsLoaded] = useState(false);
  const [blogContent, setBlogContent] = useState({}); // id -> raw markdown (cache)
  const [progress, setProgress] = useState(() => load('mdreader.progress', {}) || {});
  const [theme, setTheme] = useState(prefs0.theme || 'sepia');
  const [fontSize, setFontSize] = useState(prefs0.fontSize || 19);
  const [lineWidth, setLineWidth] = useState(prefs0.lineWidth || 66);
  const [showSettings, setShowSettings] = useState(false);
  const [showToc, setShowToc] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [addTitle, setAddTitle] = useState('');
  const [addBody, setAddBody] = useState('');
  const [toc, setToc] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [scrollPct, setScrollPct] = useState(0);

  const articleRef = useRef(null);
  const scrollRef = useRef(null);
  const headingsRef = useRef([]);
  const progressRef = useRef(progress);
  useEffect(() => { progressRef.current = progress; }, [progress]);

  const allPosts = useMemo(() => [...blogPosts, ...userPosts], [blogPosts, userPosts]);
  const findPost = (id) => allPosts.find((p) => p.id === id) || null;
  const cur = findPost(currentId);

  // ---- load the blog index once ----
  useEffect(() => {
    let alive = true;
    loadBlogIndex()
      .then((list) => { if (alive) { setBlogPosts(list); setBlogsLoaded(true); } })
      .catch(() => { if (alive) setBlogsLoaded(true); });
    return () => { alive = false; };
  }, []);

  // ---- persistence ----
  useEffect(() => { save('mdreader.prefs', { theme, fontSize, lineWidth }); }, [theme, fontSize, lineWidth]);
  useEffect(() => { save('mdreader.posts', userPosts); }, [userPosts]);
  useEffect(() => { const t = setTimeout(() => save('mdreader.progress', progress), 350); return () => clearTimeout(t); }, [progress]);

  // ---- reader: fetch (if needed) + progressively render + restore scroll ----
  useEffect(() => {
    if (view !== 'reader') return;
    const el = articleRef.current, sc = scrollRef.current;
    const post = findPost(currentId);
    if (!el || !post) return;

    const content = post.content != null ? post.content : blogContent[post.id];

    // Not loaded yet → fetch, then this effect re-runs when blogContent updates.
    if (content == null) {
      el.innerHTML = '<p style="color:var(--fg-soft)">Loading…</p>';
      if (post.source === 'blog' && post.url) {
        const ctrl = new AbortController();
        fetchBlogContent(post.url, ctrl.signal)
          .then((text) => setBlogContent((m) => ({ ...m, [post.id]: text })))
          .catch(() => { if (!ctrl.signal.aborted && el) el.innerHTML = '<p style="color:var(--fg-soft)">This piece could not be loaded.</p>'; });
        return () => ctrl.abort();
      }
      return;
    }

    // Progressive render.
    const ctrl = new AbortController();
    const savedPct = (progressRef.current[post.id] && progressRef.current[post.id].scroll) || 0;
    let userTook = savedPct <= 0.001; // nothing to restore → let the reader stay at top
    const markUser = () => { userTook = true; };
    if (sc) USER_SCROLL_EVENTS.forEach((ev) => sc.addEventListener(ev, markUser, { passive: true }));

    const syncToc = () => {
      const hs = Array.from(el.querySelectorAll('h1, h2, h3'));
      hs.forEach((h, i) => { if (!h.id) h.id = 'sec-' + i; });
      headingsRef.current = hs;
      setToc(hs.map((h, i) => ({ id: h.id || 'sec-' + i, text: h.textContent, level: +h.tagName[1] })));
    };
    const anchor = () => {
      if (userTook || !sc) return;
      const max = sc.scrollHeight - sc.clientHeight;
      if (max > 0) sc.scrollTop = savedPct * max; // keep near saved position as content streams in
    };

    setActiveId(null);
    progressiveRender(el, content, { onBatch: () => { syncToc(); anchor(); }, signal: ctrl.signal }).then((r) => {
      if (r.aborted) return;
      if (!userTook && sc) requestAnimationFrame(() => { anchor(); setScrollPct(savedPct); });
      if (headingsRef.current[0]) setActiveId((a) => a || headingsRef.current[0].id);
    });

    return () => {
      ctrl.abort();
      if (sc) USER_SCROLL_EVENTS.forEach((ev) => sc.removeEventListener(ev, markUser));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, currentId, blogContent]);

  const onScroll = (e) => {
    const sc = e.currentTarget;
    const max = sc.scrollHeight - sc.clientHeight;
    const pct = max > 0 ? Math.min(1, sc.scrollTop / max) : 0;
    let active = activeId;
    const y = sc.scrollTop + 90;
    const hs = headingsRef.current;
    for (let i = 0; i < hs.length; i++) if (hs[i].offsetTop <= y) active = hs[i].id;
    setScrollPct(pct);
    setActiveId(active);
    const done = pct >= 0.985;
    setProgress((prev) => ({ ...prev, [currentId]: { scroll: pct, done, lastRead: Date.now() } }));
  };

  // ---- nav ----
  const openPost = (id) => { setView('reader'); setCurrentId(id); setShowToc(false); setShowSettings(false); setScrollPct(0); };
  const openLibrary = () => { save('mdreader.progress', progressRef.current); setView('library'); setShowToc(false); setShowSettings(false); };
  const cycleTheme = () => setTheme((t) => THEME_ORDER[(THEME_ORDER.indexOf(t) + 1) % THEME_ORDER.length]);
  const incFont = () => setFontSize((f) => Math.min(26, f + 1));
  const decFont = () => setFontSize((f) => Math.max(15, f - 1));

  const jumpTo = (id) => {
    const sc = scrollRef.current, el = articleRef.current;
    if (!sc || !el) return;
    const h = el.querySelector('#' + id);
    if (h) sc.scrollTo({ top: h.offsetTop - 24, behavior: 'smooth' });
    setShowToc(false);
  };

  const downloadCurrent = () => {
    if (!cur) return;
    const content = cur.content != null ? cur.content : blogContent[cur.id];
    if (content == null) return;
    const blob = new Blob([content], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = slug(cur.title) + '.md';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  // ---- add / delete ----
  const openAdd = () => { setAddTitle(''); setAddBody(''); setShowAdd(true); };
  const onFile = (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      const text = String(r.result || '');
      const t = titleFromHeading(text) || f.name.replace(/\.(md|markdown|txt)$/i, '');
      setAddBody(text);
      setAddTitle((cur0) => cur0 || t);
    };
    r.readAsText(f);
  };
  const saveAdd = () => {
    const body = addBody.trim();
    if (!body) { setShowAdd(false); return; }
    const title = addTitle.trim() || titleFromHeading(body) || firstLineTitle(body) || 'Untitled';
    const post = { id: uid(), title, content: body, source: 'user', createdAt: Date.now() };
    setUserPosts((prev) => [post, ...prev]);
    setShowAdd(false);
    openPost(post.id);
  };
  const delPost = (id) => {
    setUserPosts((prev) => prev.filter((p) => p.id !== id));
    setProgress((prev) => { const n = { ...prev }; delete n[id]; return n; });
  };

  // ---- derived ----
  const postReadTime = (p) => p.readTimeMin || (p.content ? readTime(p.content) : 1);
  const postExcerpt = (p) => (p.excerpt != null && p.excerpt !== '' ? p.excerpt : (p.content ? excerpt(p.content) : ''));
  const sourceLabel = (p) => (p.source === 'user' ? 'Your file' : p.source === 'blog' ? 'Blog' : 'From me');

  const cards = allPosts
    .map((p) => { const pr = progress[p.id] || {}; return { p, last: pr.lastRead || p.createdAt || 0 }; })
    .sort((a, b) => b.last - a.last)
    .map(({ p }) => {
      const pr = progress[p.id] || {};
      const rt = postReadTime(p);
      const pct = pr.scroll || 0;
      const done = !!pr.done;
      const started = pct > 0.01 && !done;
      let meta;
      if (done) meta = rt + ' min · read';
      else if (started) meta = 'Resume · ' + Math.max(1, Math.ceil(rt * (1 - pct))) + ' min left';
      else meta = rt + ' min read';
      return { id: p.id, title: p.title, excerpt: postExcerpt(p), sourceLabel: sourceLabel(p), meta, pctStr: Math.round(pct * 100) + '%', done, isUser: p.source === 'user' };
    });

  const rt = cur ? postReadTime(cur) : 0;
  let minLeftLabel = '';
  if (cur) {
    if (scrollPct >= 0.985) minLeftLabel = 'You’ve reached the end · Finished';
    else if (scrollPct < 0.02) minLeftLabel = rt + ' min read';
    else minLeftLabel = Math.max(1, Math.ceil(rt * (1 - scrollPct))) + ' min left';
  }

  const rootStyle = { ...THEMES[theme], '--reader-fs': fontSize + 'px', '--reader-w': lineWidth + 'ch', height: '100dvh', minHeight: '100%', background: 'var(--bg)' };

  return (
    <div style={rootStyle}>
      <div style={{ height: '100%', background: 'var(--bg)', color: 'var(--fg)', fontFamily: "ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif", position: 'relative', overflow: 'hidden', transition: 'background .35s ease,color .35s ease' }}>

        {/* ============ LIBRARY ============ */}
        {view === 'library' && (
          <div className="mdr-scroll" style={{ height: '100%', overflowY: 'auto' }}>
            <div style={{ maxWidth: 1080, margin: '0 auto', padding: 'clamp(28px,6vw,72px) clamp(20px,5vw,48px) 96px' }}>
              <header style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginBottom: 'clamp(32px,6vw,64px)' }}>
                <div>
                  <h1 style={{ fontFamily: 'Newsreader,Georgia,serif', fontWeight: 500, fontSize: 'clamp(38px,7vw,58px)', lineHeight: .95, letterSpacing: '-.025em', margin: '0 0 8px' }}>Lull</h1>
                  <div style={{ fontSize: 13, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--fg-soft)' }}>Where I left off</div>
                </div>
                <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
                  <button onClick={cycleTheme} title="Change theme" style={{ width: 42, height: 42, borderRadius: 999, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--fg)', cursor: 'pointer', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{GLYPH[theme]}</button>
                  <button onClick={openAdd} style={{ height: 42, padding: '0 18px', borderRadius: 999, border: '1px solid var(--border)', background: 'var(--fg)', color: 'var(--bg)', cursor: 'pointer', fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ fontSize: 18, lineHeight: 0 }}>+</span> Add markdown</button>
                </div>
              </header>

              {cards.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,260px),1fr))', gap: 'clamp(14px,2.5vw,20px)' }}>
                  {cards.map((c) => (
                    <div key={c.id} style={{ position: 'relative', border: '1px solid var(--border)', background: 'var(--surface)', borderRadius: 14, overflow: 'hidden' }}>
                      <div onClick={() => openPost(c.id)} style={{ cursor: 'pointer', padding: '24px 24px 20px', minHeight: 190, display: 'flex', flexDirection: 'column' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                          <span style={{ fontSize: 11, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--accent)', fontWeight: 600 }}>{c.sourceLabel}</span>
                          {c.done && <span style={{ fontSize: 11, color: 'var(--fg-soft)' }}>· Finished</span>}
                        </div>
                        <h2 style={{ fontFamily: 'Newsreader,Georgia,serif', fontWeight: 600, fontSize: 22, lineHeight: 1.22, letterSpacing: '-.01em', margin: '0 0 10px' }}>{c.title}</h2>
                        <p style={{ fontFamily: 'Newsreader,Georgia,serif', fontSize: 15, lineHeight: 1.55, color: 'var(--fg-soft)', margin: '0 0 16px', flex: 1, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{c.excerpt}</p>
                        <div style={{ fontSize: 13, color: 'var(--fg-soft)' }}>{c.meta}</div>
                      </div>
                      <div style={{ height: 3, background: 'var(--border)' }}><div style={{ height: '100%', width: c.pctStr, background: 'var(--accent)', transition: 'width .3s ease' }} /></div>
                      {c.isUser && (
                        <button onClick={() => delPost(c.id)} title="Remove" style={{ position: 'absolute', top: 14, right: 14, width: 26, height: 26, borderRadius: 999, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--fg-soft)', cursor: 'pointer', fontSize: 14, lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {cards.length === 0 && blogsLoaded && (
                <div style={{ textAlign: 'center', padding: '80px 20px', color: 'var(--fg-soft)' }}>
                  <div style={{ fontFamily: 'Newsreader,Georgia,serif', fontSize: 24, color: 'var(--fg)', marginBottom: 10 }}>Nothing to read yet.</div>
                  <div style={{ fontSize: 15, marginBottom: 24 }}>Add a markdown file to begin.</div>
                  <button onClick={openAdd} style={{ height: 42, padding: '0 20px', borderRadius: 999, border: '1px solid var(--border)', background: 'var(--fg)', color: 'var(--bg)', cursor: 'pointer', fontSize: 14, fontWeight: 500 }}>+ Add markdown</button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ============ READER ============ */}
        {view === 'reader' && (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
            <div style={{ height: 3, background: 'transparent', flexShrink: 0, position: 'relative', zIndex: 5 }}><div style={{ height: '100%', width: Math.round(scrollPct * 100) + '%', background: 'var(--accent)' }} /></div>

            <header style={{ flexShrink: 0, height: 54, display: 'flex', alignItems: 'center', gap: 4, padding: '0 clamp(12px,3vw,20px)', borderBottom: '1px solid var(--border)', position: 'relative', zIndex: 4 }}>
              <button onClick={openLibrary} title="Library" style={{ width: 38, height: 38, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontSize: 19 }}>←</button>
              <div style={{ flex: 1, minWidth: 0, textAlign: 'center', fontSize: 13, color: 'var(--fg-soft)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', padding: '0 8px' }}>{cur ? cur.title : ''}</div>
              <button onClick={downloadCurrent} title="Download .md" style={{ width: 38, height: 38, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontSize: 17 }}>↓</button>
              <button onClick={() => { setShowSettings((s) => !s); setShowToc(false); }} title="Display" style={{ width: 40, height: 38, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontFamily: 'Newsreader,Georgia,serif', fontSize: 19, fontWeight: 500 }}>Aa</button>
              <button onClick={() => { setShowToc((s) => !s); setShowSettings(false); }} title="Contents" style={{ width: 38, height: 38, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontSize: 17 }}>☰</button>
            </header>

            <div className="mdr-scroll" ref={scrollRef} onScroll={onScroll} style={{ flex: 1, overflowY: 'auto', position: 'relative' }}>
              <div style={{ maxWidth: 'var(--reader-w,66ch)', margin: '0 auto', padding: 'clamp(40px,7vw,88px) clamp(22px,6vw,32px) 40vh' }}>
                <div style={{ fontSize: 12, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--accent)', fontWeight: 600, marginBottom: 18 }}>{cur ? sourceLabel(cur) : ''}</div>
                <div ref={articleRef} data-article="" />
              </div>
            </div>

            <div style={{ flexShrink: 0, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', borderTop: '1px solid var(--border)', fontSize: 12, letterSpacing: '.02em', color: 'var(--fg-soft)' }}>{minLeftLabel}</div>

            {showSettings && (
              <>
                <div onClick={() => setShowSettings(false)} style={{ position: 'absolute', inset: 0, zIndex: 20 }} />
                <div style={{ position: 'absolute', top: 60, right: 'clamp(12px,3vw,20px)', zIndex: 21, width: 'min(280px,calc(100vw - 24px))', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 18, boxShadow: '0 12px 40px rgba(0,0,0,.14)' }}>
                  <div style={{ fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--fg-soft)', marginBottom: 10 }}>Theme</div>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 20 }}>
                    {THEME_ORDER.map((t) => (
                      <button key={t} onClick={() => setTheme(t)} style={{ flex: 1, height: 38, borderRadius: 9, cursor: 'pointer', fontSize: 13, border: `1px solid ${theme === t ? 'var(--accent)' : 'var(--border)'}`, background: theme === t ? 'var(--accent)' : 'var(--bg)', color: theme === t ? 'var(--surface)' : 'var(--fg)' }}>{t[0].toUpperCase() + t.slice(1)}</button>
                    ))}
                  </div>
                  <div style={{ fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--fg-soft)', marginBottom: 10 }}>Text size</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
                    <button onClick={decFont} style={{ width: 40, height: 40, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--fg)', cursor: 'pointer', fontFamily: 'Newsreader,serif', fontSize: 15 }}>A</button>
                    <div style={{ flex: 1, textAlign: 'center', fontSize: 13, color: 'var(--fg-soft)' }}>{fontSize}px</div>
                    <button onClick={incFont} style={{ width: 40, height: 40, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--fg)', cursor: 'pointer', fontFamily: 'Newsreader,serif', fontSize: 22 }}>A</button>
                  </div>
                  <div style={{ fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--fg-soft)', marginBottom: 10, display: 'flex', justifyContent: 'space-between' }}><span>Line width</span><span>{lineWidth} ch</span></div>
                  <input type="range" min="48" max="88" step="2" value={lineWidth} onChange={(e) => setLineWidth(+e.target.value)} style={{ width: '100%' }} />
                </div>
              </>
            )}

            {showToc && (
              <>
                <div onClick={() => setShowToc(false)} style={{ position: 'absolute', inset: 0, zIndex: 20, background: 'rgba(0,0,0,.12)' }} />
                <div className="mdr-scroll" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, zIndex: 21, width: 'min(320px,80vw)', background: 'var(--surface)', borderLeft: '1px solid var(--border)', padding: '24px 20px', overflowY: 'auto', boxShadow: '-12px 0 40px rgba(0,0,0,.14)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
                    <div style={{ fontSize: 11, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--fg-soft)' }}>Contents</div>
                    <button onClick={() => setShowToc(false)} style={{ width: 30, height: 30, borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontSize: 18 }}>×</button>
                  </div>
                  {toc.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      {toc.map((h) => (
                        <button key={h.id} onClick={() => jumpTo(h.id)} style={{ textAlign: 'left', border: 'none', background: activeId === h.id ? 'var(--bg)' : 'transparent', cursor: 'pointer', fontSize: 14, lineHeight: 1.35, padding: '7px 10px', borderRadius: 8, paddingLeft: (h.level - 1) * 14 + 10, color: activeId === h.id ? 'var(--fg)' : 'var(--fg-soft)', fontWeight: activeId === h.id ? 600 : 400 }}>{h.text}</button>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 14, color: 'var(--fg-soft)' }}>No sections in this piece.</div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* ============ ADD MODAL ============ */}
        {showAdd && (
          <div onClick={() => setShowAdd(false)} style={{ position: 'absolute', inset: 0, zIndex: 40, background: 'rgba(0,0,0,.28)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div onClick={(e) => e.stopPropagation()} className="mdr-scroll" style={{ width: '100%', maxWidth: 560, maxHeight: '86vh', overflowY: 'auto', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: 28, boxShadow: '0 20px 60px rgba(0,0,0,.25)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
                <h2 style={{ fontFamily: 'Newsreader,Georgia,serif', fontWeight: 600, fontSize: 22, margin: 0 }}>Add markdown</h2>
                <button onClick={() => setShowAdd(false)} style={{ width: 32, height: 32, borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontSize: 20 }}>×</button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 16, marginBottom: 20, background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 12 }}>
                <div style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--fg)' }}>New to this? <strong style={{ fontWeight: 600 }}>Plain text works perfectly.</strong> Just paste whatever you’ve written — a note, an article, an email — and read it here. No formatting needed.</div>
                <div style={{ fontSize: 12.5, lineHeight: 1.55, color: 'var(--fg-soft)' }}>“Markdown” is simply plain text with a few optional marks — put <code style={{ fontFamily: 'ui-monospace,Menlo,monospace', fontSize: '.9em', color: 'var(--fg)' }}># </code> before a line to make it a heading, or <code style={{ fontFamily: 'ui-monospace,Menlo,monospace', fontSize: '.9em', color: 'var(--fg)' }}>**word**</code> to make it bold. That’s it.</div>
                <div style={{ fontSize: 12.5, lineHeight: 1.55, color: 'var(--fg-soft)', paddingTop: 10, borderTop: '1px solid var(--border)' }}><span style={{ color: 'var(--accent)', fontWeight: 600 }}>Tip:</span> want it to look really polished? Ask ChatGPT (or any AI) to <em>“convert this into clean markdown for readability,”</em> then paste the result below.</div>
              </div>
              <label style={{ display: 'block', fontSize: 12, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--fg-soft)', marginBottom: 8 }}>Title <span style={{ textTransform: 'none', letterSpacing: 0 }}>(optional — taken from first heading)</span></label>
              <input value={addTitle} onChange={(e) => setAddTitle(e.target.value)} placeholder="Untitled" style={{ width: '100%', height: 44, padding: '0 14px', border: '1px solid var(--border)', borderRadius: 10, background: 'var(--bg)', color: 'var(--fg)', fontSize: 15, fontFamily: 'inherit', marginBottom: 18 }} />
              <label style={{ display: 'block', fontSize: 12, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--fg-soft)', marginBottom: 8 }}>Paste markdown</label>
              <textarea value={addBody} onChange={(e) => setAddBody(e.target.value)} placeholder={'Paste or type anything here — plain text is fine.\n\n# A heading (optional)\n\nThen just write…'} style={{ width: '100%', height: 220, padding: '12px 14px', border: '1px solid var(--border)', borderRadius: 10, background: 'var(--bg)', color: 'var(--fg)', fontSize: 14, fontFamily: "ui-monospace,'SF Mono',Menlo,monospace", lineHeight: 1.5, resize: 'vertical', marginBottom: 16 }} />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <label style={{ fontSize: 13, color: 'var(--fg-soft)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ border: '1px dashed var(--border)', borderRadius: 8, padding: '8px 12px' }}>⬆ Upload .md file</span>
                  <input type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" onChange={onFile} style={{ display: 'none' }} />
                </label>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={() => setShowAdd(false)} style={{ height: 42, padding: '0 18px', borderRadius: 999, border: '1px solid var(--border)', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontSize: 14 }}>Cancel</button>
                  <button onClick={saveAdd} style={{ height: 42, padding: '0 22px', borderRadius: 999, border: 'none', background: 'var(--fg)', color: 'var(--bg)', cursor: 'pointer', fontSize: 14, fontWeight: 500 }}>Save &amp; read</button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
