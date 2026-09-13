import { useEffect, useMemo, useRef, useState } from 'react';
import { loadBlogIndex, fetchBlogContent, loadEpubIndex } from './blogs.js';
import {
  progressiveRender,
  splitFrontmatter,
  titleFromHeading,
  firstLineTitle,
  readTime,
  excerpt,
  slug,
} from './lib/markdown.js';
import { rangeOffsets, applyHighlights, unwrapHighlight, exportWithHighlights } from './lib/highlight.js';
import { openEpub, chapterText, loadChapter, resolveTocLink } from './lib/epub.js';
import { idbPutBlob, idbGetBlob, idbDeleteBlob } from './lib/idb.js';
import { accentForTheme } from './lib/cover.js';
import { buildAsset, deleteAsset } from './lib/bookAsset.js';
import { BookSpine, Book3DViewer } from './Book3D.jsx';
import { SUPPORT, isSupporter, redeemSupporterCode } from './support.js';

const THEMES = {
  sepia: { '--bg': '#f4ecd8', '--surface': '#faf4e3', '--fg': '#41372a', '--fg-soft': '#8c7a5f', '--border': '#e4d8bd', '--accent': '#a07d4f' },
  light: { '--bg': '#fcfcfb', '--surface': '#ffffff', '--fg': '#1b1b19', '--fg-soft': '#77756e', '--border': '#e9e8e3', '--accent': '#3a3a37' },
  dark: { '--bg': '#16161a', '--surface': '#1f1f24', '--fg': '#d8d6cf', '--fg-soft': '#8b8983', '--border': '#2e2e35', '--accent': '#c2b48f' },
  // supporter-only
  forest: { '--bg': '#eaf0e6', '--surface': '#f4f8ef', '--fg': '#2b352a', '--fg-soft': '#6a7862', '--border': '#d3ddca', '--accent': '#5b7d4e' },
  nord: { '--bg': '#2e3440', '--surface': '#3b4252', '--fg': '#e5e9f0', '--fg-soft': '#9098a6', '--border': '#434c5e', '--accent': '#88c0d0' },
  rose: { '--bg': '#fbf1f0', '--surface': '#fff7f6', '--fg': '#3d2b2b', '--fg-soft': '#8c6f6d', '--border': '#efd9d6', '--accent': '#c0687e' },
};
const BASE_THEMES = ['sepia', 'light', 'dark'];
const BONUS_THEMES = ['forest', 'nord', 'rose'];
const THEME_ORDER = [...BASE_THEMES, ...BONUS_THEMES];
const GLYPH = { sepia: '◐', light: '☀', dark: '☾', forest: '❦', nord: '❄', rose: '✿' };
const SUPPORT_LINKS = [
  { key: 'buyMeACoffee', label: '☕ Buy me a coffee', primary: true },
  { key: 'koFi', label: 'Ko-fi' },
  { key: 'githubSponsors', label: 'GitHub Sponsors' },
  { key: 'stripeMonthly', label: 'Monthly (€3)' },
  { key: 'stripeOneTime', label: 'One-time' },
].filter((l) => SUPPORT[l.key] && SUPPORT[l.key].trim());
const USER_SCROLL_EVENTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
const popBtn = { border: 'none', background: 'transparent', color: 'var(--bg)', cursor: 'pointer', fontSize: 13.5, fontWeight: 500, padding: '7px 12px', borderRadius: 7, whiteSpace: 'nowrap' };
const popDiv = { width: 1, height: 18, background: 'color-mix(in srgb, var(--bg) 30%, transparent)' };

// ---- inline stroke icons (modern, monochrome, follow currentColor) ----
// `size` may be a number (px) or any CSS length — pass a clamp() to make an
// icon scale with the viewport (smaller on phones, capped on desktop).
const Icon = ({ path, size = 24, sw = 1.6, fill = 'none' }) => {
  const dim = typeof size === 'number' ? size + 'px' : size;
  return (
    <svg viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ width: dim, height: dim, flexShrink: 0 }}>
      {Array.isArray(path) ? path.map((d, i) => <path key={i} d={d} />) : <path d={path} />}
    </svg>
  );
};
const ICONS = {
  book: ['M6 4h11a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H6.5A2.5 2.5 0 0 1 4 18.5V6a2 2 0 0 1 2-2z', 'M8 4v16'],
  doc: ['M8 3h6l5 5v12a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M14 3v5h5', 'M9.5 13h6', 'M9.5 16.5h6'],
  coffee: ['M4 8h13v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z', 'M17 9h1.5a2.5 2.5 0 0 1 0 5H17', 'M8 2.5c-.6.8-.6 1.7 0 2.5M12 2.5c-.6.8-.6 1.7 0 2.5'],
  library: ['M4 5h6v6H4z', 'M14 5h6v6h-6z', 'M4 15h6v4H4z', 'M14 15h6v4h-6z'],
  more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  lock: ['M5.5 11.5a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z', 'M8 10.5V8a4 4 0 0 1 8 0v2.5'],
  chevron: 'M9 6l6 6-6 6',
  plus: ['M12 5v14', 'M5 12h14'],
  sun: ['M12 4v2', 'M12 18v2', 'M4 12H2', 'M22 12h-2', 'M6 6l-1.5-1.5', 'M18 6l1.5-1.5', 'M6 18l-1.5 1.5', 'M18 18l1.5 1.5', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z'],
};
// Perceived lightness of a #rrggbb colour (0–1), to tell light themes from dark.
function hexLum(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  return (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
}

// ---- home-screen shared styles ----
const topBarBtn = { height: 42, display: 'inline-flex', alignItems: 'center', gap: 9, padding: '0 14px', borderRadius: 999, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--fg)', cursor: 'pointer', fontSize: 14 };
const countPill = { fontSize: 11.5, fontWeight: 600, lineHeight: 1, padding: '3px 7px', borderRadius: 999, background: 'color-mix(in srgb, var(--accent) 16%, transparent)', color: 'var(--accent)' };
const moreRow ={ display: 'flex', alignItems: 'center', gap: 11, width: '100%', textAlign: 'left', border: 'none', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontSize: 14, padding: '10px 8px', borderRadius: 9 };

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
  const [chapterIdx, setChapterIdx] = useState(0);   // current EPUB chapter
  const [epubDoc, setEpubDoc] = useState(null);      // { id, labels:[], count } for the open book
  const [bookLoading, setBookLoading] = useState(false); // unzipping/opening a book
  const [chapterLoading, setChapterLoading] = useState(false);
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
  const [dragging, setDragging] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false); // left slide-over with all books
  const [showMore, setShowMore] = useState(false);       // top-right settings panel
  const [assets, setAssets] = useState({});          // id -> { thumb, hsl, pages } (the 3D "Lull cover")
  const [genProgress, setGenProgress] = useState(null); // { done, total } while building assets
  const [viewerId, setViewerId] = useState(null);    // book shown in the 3D viewer
  const genRef = useRef({ running: false, done: new Set() });
  const shelfRef = useRef(null);                     // the shelf's horizontal scroller
  const [shelfEdge, setShelfEdge] = useState({ l: false, r: false }); // which "more →" hints to show
  const [dataLossDismissed, setDataLossDismissed] = useState(() => !!load('mdreader.dismissedDataLoss', false));
  const [showSupport, setShowSupport] = useState(false);
  const [supporter, setSupporter] = useState(() => isSupporter());
  const [supportCode, setSupportCode] = useState('');
  const [codeError, setCodeError] = useState(false);
  const [isWide, setIsWide] = useState(() => (typeof matchMedia === 'function' ? matchMedia('(min-width: 900px)').matches : true));
  const [tocDocked, setTocDocked] = useState(prefs0.tocDocked !== false); // docked by default on desktop
  const [immersive, setImmersive] = useState(false); // chrome hidden (tap to toggle on phones)
  const [isFs, setIsFs] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [collections, setCollections] = useState(() => { const c = load('mdreader.collections', []); return Array.isArray(c) ? c : []; });
  const [activeFolder, setActiveFolder] = useState(null); // collection id, or null for "All"
  const [collModal, setCollModal] = useState(null); // { postId } while managing collections
  const [newCollName, setNewCollName] = useState('');
  const [highlights, setHighlights] = useState(() => load('mdreader.highlights', {}) || {});
  const [popover, setPopover] = useState(null); // { type:'select'|'hl'|'lookup', rect, text, off?, hlId? }
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState(null);
  const noticeTimer = useRef(null);
  const isSafari = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent;
    return /safari/i.test(ua) && !/chrome|crios|chromium|android|edg|fxios|opr|opera|samsung/i.test(ua);
  }, []);

  const articleRef = useRef(null);
  const scrollRef = useRef(null);
  const fileInputRef = useRef(null);
  const headingsRef = useRef([]);
  const progressRef = useRef(progress);
  useEffect(() => { progressRef.current = progress; }, [progress]);
  const highlightsRef = useRef(highlights);
  useEffect(() => { highlightsRef.current = highlights; }, [highlights]);
  const voiceRef = useRef({ chunks: [], idx: 0, on: false });
  // Current EPUB session (one book at a time to bound memory).
  const epubRef = useRef(null);           // { id, spine, files, opfPath }
  const chapterCacheRef = useRef({});     // idx -> html (parsed chapters)
  const imageUrlsRef = useRef([]);        // blob URLs to revoke on leaving the book
  const chapterIdxRef = useRef(0);
  useEffect(() => { chapterIdxRef.current = chapterIdx; }, [chapterIdx]);
  const pendingAnchorRef = useRef(null);  // #id to scroll to after the next chapter renders
  const chapterRenderRef = useRef(null);

  const allPosts = useMemo(() => [...blogPosts, ...userPosts], [blogPosts, userPosts]);
  // Collections curated by blog frontmatter (`collection:`). Derived, read-only,
  // and merged with the user's own collections for the chip bar / filtering.
  const blogCollections = useMemo(() => {
    const map = new Map();
    for (const p of blogPosts) {
      if (!p.collection) continue;
      if (!map.has(p.collection)) map.set(p.collection, { id: 'coll:' + p.collection.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: p.collection, items: [], derived: true });
      map.get(p.collection).items.push(p.id);
    }
    return [...map.values()];
  }, [blogPosts]);
  const findPost = (id) => allPosts.find((p) => p.id === id) || null;
  const cur = findPost(currentId);

  // ---- load the built-in library index once (blog posts + sample books) ----
  useEffect(() => {
    let alive = true;
    Promise.all([loadBlogIndex(), loadEpubIndex().catch(() => [])])
      .then(([blogs, books]) => { if (alive) { setBlogPosts([...books, ...blogs]); setBlogsLoaded(true); } })
      .catch(() => { if (alive) setBlogsLoaded(true); });
    return () => { alive = false; };
  }, []);

  // ---- paste markdown anywhere (outside a text field) to read it ----
  useEffect(() => {
    const onPaste = (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (showAdd) return;
      const dt = e.clipboardData;
      if (!dt) return;
      const file = Array.from(dt.files || []).find((f) => looksLikeEpub(f) || looksLikeText(f));
      if (file) { e.preventDefault(); ingestFile(file); return; }
      const text = dt.getData('text/plain');
      if (text && text.trim()) { e.preventDefault(); setAddTitle(''); setAddBody(text); setShowAdd(true); }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showAdd]);

  // ---- responsive / fullscreen / clock ----
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia('(min-width: 900px)');
    const on = () => setIsWide(mq.matches);
    mq.addEventListener ? mq.addEventListener('change', on) : mq.addListener(on);
    return () => { mq.removeEventListener ? mq.removeEventListener('change', on) : mq.removeListener(on); };
  }, []);
  useEffect(() => {
    const on = () => setIsFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 20000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => () => { if (window.speechSynthesis) window.speechSynthesis.cancel(); }, []);
  // Keep the mobile status-bar colour in sync with the theme.
  useEffect(() => {
    let m = document.querySelector('meta[name="theme-color"]');
    if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); }
    m.content = THEMES[theme]['--bg'];
  }, [theme]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) { document.exitFullscreen && document.exitFullscreen(); }
    else { const el = document.documentElement; el.requestFullscreen && el.requestFullscreen().catch(() => {}); }
  };

  // ---- persistence ----
  useEffect(() => { save('mdreader.prefs', { theme, fontSize, lineWidth, tocDocked }); }, [theme, fontSize, lineWidth, tocDocked]);
  useEffect(() => { save('mdreader.posts', userPosts); }, [userPosts]);
  useEffect(() => { save('mdreader.collections', collections); }, [collections]);
  useEffect(() => { save('mdreader.highlights', highlights); }, [highlights]);
  useEffect(() => { const t = setTimeout(() => save('mdreader.progress', progress), 350); return () => clearTimeout(t); }, [progress]);

  // ---- background generation of the 3D "Lull cover" assets ----
  // Non-blocking: builds one book at a time (cached in IndexedDB after the
  // first pass), most-recently-read first so the shelf/home fill in early.
  useEffect(() => {
    if (!blogsLoaded) return;
    const g = genRef.current;
    if (g.running) return;
    const pending = allPosts
      .filter((p) => !g.done.has(p.id))
      .sort((a, b) => ((progressRef.current[b.id]?.lastRead || b.createdAt || 0) - (progressRef.current[a.id]?.lastRead || a.createdAt || 0)));
    if (!pending.length) return;
    g.running = true;
    let cancelled = false;
    (async () => {
      let done = 0, builtAny = false;
      const total = pending.length;
      for (const post of pending) {
        if (cancelled) break;
        try {
          const asset = await buildAsset(post, epubBlobFor);
          if (cancelled) break;
          setAssets((prev) => ({ ...prev, [post.id]: asset }));
          if (asset.built) builtAny = true;
        } catch { /* skip this book */ }
        g.done.add(post.id);
        done++;
        if (builtAny) setGenProgress({ done, total }); // only surface real work, not cache hits
        await new Promise((r) => setTimeout(r, 20)); // yield to keep the UI responsive
      }
      if (!cancelled) setGenProgress(null);
      g.running = false;
    })();
    return () => { cancelled = true; g.running = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blogsLoaded, allPosts]);

  // ---- reader (markdown / blog): fetch if needed + progressively render ----
  useEffect(() => {
    if (view !== 'reader') return;
    const el = articleRef.current, sc = scrollRef.current;
    const post = findPost(currentId);
    if (!el || !post || post.format === 'epub') return; // EPUBs handled below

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

    const ctrl = new AbortController();
    const savedPct = (progressRef.current[post.id] && progressRef.current[post.id].scroll) || 0;
    let userTook = savedPct <= 0.001;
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
      if (max > 0) sc.scrollTop = savedPct * max;
    };
    const applyHl = () => { const hs = highlightsRef.current[post.id] || []; if (hs.length) applyHighlights(el, hs); };
    setActiveId(null);
    const body = splitFrontmatter(content).body; // don't render YAML frontmatter
    progressiveRender(el, body, { onBatch: () => { syncToc(); anchor(); applyHl(); }, signal: ctrl.signal }).then((r) => {
      if (r.aborted) return;
      applyHl();
      if (!userTook && sc) requestAnimationFrame(() => { anchor(); setScrollPct(savedPct); });
      if (headingsRef.current[0]) setActiveId((a) => a || headingsRef.current[0].id);
    });

    return () => {
      ctrl.abort();
      if (sc) USER_SCROLL_EVENTS.forEach((ev) => sc.removeEventListener(ev, markUser));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, currentId, blogContent]);

  // ---- reader (EPUB): open the book, then render the current chapter lazily ----
  useEffect(() => {
    if (view !== 'reader') return;
    const post = findPost(currentId);
    if (!post || post.format !== 'epub') return;
    const el = articleRef.current, sc = scrollRef.current;
    if (!el) return;
    let cancelled = false;

    (async () => {
      // Ensure this book's session is open (structure only — bytes kept for lazy chapters).
      if (!epubRef.current || epubRef.current.id !== post.id) {
        freeEpubSession();
        setBookLoading(true);
        el.innerHTML = '';
        // Let the spinner paint before any synchronous decompression work.
        await new Promise((r) => setTimeout(r, 0));
        if (cancelled) return;
        try {
          const blob = await epubBlobFor(post);
          const u8 = new Uint8Array(await blob.arrayBuffer());
          const book = openEpub(u8);
          if (cancelled) return;
          epubRef.current = { id: post.id, u8, spine: book.spine };
          chapterCacheRef.current = {};
          imageUrlsRef.current = [];
          setEpubDoc({ id: post.id, labels: book.spine.map((s) => s.label), count: book.spine.length });
        } catch {
          if (!cancelled) { setBookLoading(false); el.innerHTML = '<p style="color:var(--fg-soft)">This book could not be opened.</p>'; }
          return;
        }
        setBookLoading(false);
      }
      if (cancelled) return;
      renderChapterNow(post.id, chapterIdxRef.current);
    })();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, currentId, chapterIdx]);

  const onScroll = (e) => {
    const sc = e.currentTarget;
    if (popover) setPopover(null); // its anchor rect goes stale as content moves
    const max = sc.scrollHeight - sc.clientHeight;
    const pct = max > 0 ? Math.min(1, sc.scrollTop / max) : 0;
    setScrollPct(pct);
    const curPost = findPost(currentId);
    if (curPost && curPost.format === 'epub') {
      const ch = chapterIdxRef.current;
      const done = ch >= (epubDoc ? epubDoc.count - 1 : 0) && pct >= 0.985;
      setProgress((prev) => ({ ...prev, [currentId]: { chapter: ch, scroll: pct, done, lastRead: Date.now() } }));
      return;
    }
    let active = activeId;
    const y = sc.scrollTop + 90;
    const hs = headingsRef.current;
    for (let i = 0; i < hs.length; i++) if (hs[i].offsetTop <= y) active = hs[i].id;
    setActiveId(active);
    const done = pct >= 0.985;
    setProgress((prev) => ({ ...prev, [currentId]: { scroll: pct, done, lastRead: Date.now() } }));
  };

  // ---- nav ----
  const openPost = (id) => {
    stopVoice(); setPopover(null);
    if (epubRef.current && epubRef.current.id !== id) freeEpubSession();
    const p = findPost(id);
    const savedCh = (progressRef.current[id] && progressRef.current[id].chapter) || 0;
    setChapterIdx(p && p.format === 'epub' ? savedCh : 0);
    setView('reader'); setCurrentId(id); setShowToc(false); setShowSettings(false); setScrollPct(0); setImmersive(false);
    setShowLibrary(false); setShowMore(false);
  };

  // Scroll to an element by id within the current chapter. Returns whether it hit.
  const scrollToAnchor = (id, smooth = true) => {
    const art = articleRef.current;
    if (!art || !id) return false;
    const el = art.querySelector('#' + (window.CSS && CSS.escape ? CSS.escape(id) : id));
    if (el) el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: smooth ? 'center' : 'start' });
    return !!el;
  };

  const onReaderTap = (e) => {
    // Tapping an existing highlight → actions (remove / copy / look up).
    const hlEl = e.target.closest('mark.user-hl');
    if (hlEl) {
      e.preventDefault();
      setPopover({ type: 'hl', rect: hlEl.getBoundingClientRect(), text: hlEl.textContent, hlId: hlEl.getAttribute('data-hl') });
      return;
    }
    // [[wikilink]] → open a library item whose title matches, if any.
    const wl = e.target.closest('a.wikilink');
    if (wl) {
      e.preventDefault();
      const target = (wl.getAttribute('data-wikilink') || '').toLowerCase();
      const match = allPosts.find((p) => (p.title || '').toLowerCase() === target);
      if (match) openPost(match.id);
      return;
    }
    // In-article anchor (e.g. footnote refs/backrefs) → smooth-scroll within the reader.
    const anchor = e.target.closest('a[href^="#"]');
    if (anchor && articleRef.current) {
      const id = decodeURIComponent(anchor.getAttribute('href').slice(1));
      const el = id && articleRef.current.querySelector('#' + (window.CSS && CSS.escape ? CSS.escape(id) : id));
      if (el) { e.preventDefault(); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      return;
    }
    // EPUB internal link (e.g. the book's own contents page) → jump to that chapter
    // instead of letting the browser follow a relative URL and navigate out of the app.
    const bookLink = e.target.closest('a[href]');
    const sess = epubRef.current;
    if (bookLink && sess) {
      const tgt = resolveTocLink(sess.spine, sess.spine[chapterIdxRef.current].path, bookLink.getAttribute('href'));
      if (tgt) {
        e.preventDefault();
        if (tgt.index < 0 || tgt.index === chapterIdxRef.current) {
          scrollToAnchor(tgt.fragment); // within current chapter
        } else {
          pendingAnchorRef.current = tgt.fragment || null;
          goChapter(tgt.index);
        }
        return;
      }
    }
    if (e.target.closest('a, button')) return;
    if (window.getSelection && String(window.getSelection())) return; // ignore taps mid-selection
    // Bottom-right corner → advance one paragraph (Kindle-style tap-to-page).
    const sc = scrollRef.current;
    if (sc) {
      const rect = sc.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / rect.width;
      const relY = (e.clientY - rect.top) / rect.height;
      if (relX > 0.55 && relY > 0.66) { e.preventDefault(); nextParagraph(); return; }
    }
    // Otherwise, on phones a plain tap on the text hides/shows the chrome.
    if (isWide) return;
    setImmersive((v) => !v);
    setShowSettings(false);
  };
  // Scroll the reader to the next block (paragraph, heading, list item, …).
  // At the end of an EPUB chapter, roll on to the next chapter instead.
  const nextParagraph = () => {
    const sc = scrollRef.current, art = articleRef.current;
    if (!sc || !art) return;
    const scTop = sc.getBoundingClientRect().top;
    const pad = 20;
    const blocks = art.querySelectorAll('p, li, h1, h2, h3, h4, blockquote, pre, table, figure, img');
    let target = null;
    for (const el of blocks) {
      if (el.getBoundingClientRect().top - scTop > pad + 8) { target = el; break; }
    }
    if (target) {
      sc.scrollBy({ top: target.getBoundingClientRect().top - scTop - pad, behavior: 'smooth' });
      return;
    }
    // No paragraph left below: for an EPUB, go to the next chapter; else bottom.
    const sess = epubRef.current;
    if (sess && chapterIdxRef.current < sess.spine.length - 1) goChapter(chapterIdxRef.current + 1);
    else sc.scrollTo({ top: sc.scrollHeight, behavior: 'smooth' });
  };
  const toggleContents = () => {
    if (isWide) setTocDocked((d) => !d);
    else { setShowToc((s) => !s); setShowSettings(false); }
  };

  // ---- highlighting (Apple Books / Kindle style) ----
  // On selection, show a toolbar; highlighting is the primary action, but Copy
  // and Look up stay available so a plain selection isn't forced into a highlight.
  const onSelectionEnd = () => {
    const art = articleRef.current;
    const sel = window.getSelection();
    if (!art || !sel || sel.isCollapsed || !sel.rangeCount) { setPopover((p) => (p && p.type === 'select' ? null : p)); return; }
    const range = sel.getRangeAt(0);
    if (!art.contains(range.commonAncestorContainer)) return;
    const text = range.toString().trim();
    if (!text) return;
    const rect = range.getBoundingClientRect();
    setPopover({ type: 'select', rect, text, off: rangeOffsets(art, range) });
  };
  const addHighlight = () => {
    const art = articleRef.current;
    if (!popover || !popover.off || !art) { setPopover(null); return; }
    const id = 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const curPost = findPost(currentId);
    const h = { id, start: popover.off.start, end: popover.off.end, text: popover.text };
    if (curPost && curPost.format === 'epub') h.chapter = chapterIdxRef.current;
    setHighlights((prev) => ({ ...prev, [currentId]: [...(prev[currentId] || []), h] }));
    applyHighlights(art, [h]);
    const sel = window.getSelection(); if (sel) sel.removeAllRanges();
    setPopover(null);
  };
  const removeHighlight = (id) => {
    const art = articleRef.current;
    setHighlights((prev) => {
      const list = (prev[currentId] || []).filter((h) => h.id !== id);
      const n = { ...prev };
      if (list.length) n[currentId] = list; else delete n[currentId];
      return n;
    });
    if (art) unwrapHighlight(art, id);
    setPopover(null);
  };
  const copyText = (t) => { if (navigator.clipboard) navigator.clipboard.writeText(t).catch(() => {}); setPopover(null); };
  const showNotice = (msg) => {
    setNotice(msg);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 3800);
  };
  const openLookup = (source, t) => {
    const term = (t || '').trim();
    if (!term) { setPopover(null); return; }
    if (source === 'system') {
      // macOS/iOS Safari: hand the word to the OS dictionary (Dictionary.app).
      const a = document.createElement('a');
      a.href = 'dict://' + encodeURIComponent(term);
      document.body.appendChild(a); a.click(); a.remove();
    } else {
      const url = source === 'mw'
        ? 'https://www.merriam-webster.com/dictionary/' + encodeURIComponent(term)
        : 'https://en.wiktionary.org/wiki/' + encodeURIComponent(term);
      window.open(url, '_blank', 'noopener');
    }
    setPopover(null);
  };

  // ---- voice / read-aloud ----
  const stopVoice = () => {
    voiceRef.current.on = false;
    voiceRef.current.pendingResume = false;
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    const art = articleRef.current;
    if (art) art.querySelectorAll('.speaking').forEach((e) => e.classList.remove('speaking'));
    setSpeaking(false);
  };
  const buildVoiceChunks = () => {
    const art = articleRef.current;
    if (!art) return [];
    return Array.from(art.querySelectorAll('p, li, h1, h2, h3, blockquote, td'))
      .filter((el) => el.textContent.trim() && !el.closest('.markdown-alert-title'))
      .map((el) => ({ el, text: el.textContent.trim() }));
  };
  const speakFrom = (i) => {
    const v = voiceRef.current;
    const sc = scrollRef.current;
    if (!v.on) { stopVoice(); return; }
    if (i >= v.chunks.length) {
      // End of chapter: in an EPUB, roll on to the next chapter automatically.
      const sess = epubRef.current;
      if (sess && chapterIdxRef.current < sess.spine.length - 1) {
        voiceRef.current.pendingResume = true;
        goChapter(chapterIdxRef.current + 1);
        return;
      }
      stopVoice();
      return;
    }
    v.idx = i;
    const { el, text } = v.chunks[i];
    const art = articleRef.current;
    if (art) art.querySelectorAll('.speaking').forEach((e) => e.classList.remove('speaking'));
    el.classList.add('speaking');
    if (sc) sc.scrollTo({ top: Math.max(0, el.offsetTop - sc.clientHeight * 0.32), behavior: 'smooth' });
    const u = new SpeechSynthesisUtterance(text);
    u.onend = () => { if (voiceRef.current.on) speakFrom(i + 1); };
    u.onerror = () => { if (voiceRef.current.on) speakFrom(i + 1); };
    window.speechSynthesis.speak(u);
  };
  const startVoiceFrom = (startIdx) => {
    const chunks = buildVoiceChunks();
    if (!chunks.length) { stopVoice(); return; }
    const idx = Math.max(0, Math.min(startIdx, chunks.length - 1));
    voiceRef.current = { chunks, idx, on: true, pendingResume: false };
    setSpeaking(true);
    window.speechSynthesis.cancel();
    speakFrom(idx);
  };
  const startVoice = () => {
    const art = articleRef.current, sc = scrollRef.current;
    if (!art) return;
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      showNotice('Read-aloud isn’t supported in this browser.');
      return;
    }
    const chunks = buildVoiceChunks();
    if (!chunks.length) return;
    // Resume from what's on screen: first block at/below the current scroll top.
    const top = (sc ? sc.scrollTop : 0) + 8;
    let startIdx = chunks.findIndex((c) => c.el.offsetTop >= top);
    if (startIdx < 0) startIdx = 0;
    startVoiceFrom(startIdx);
  };
  const toggleVoice = () => { if (speaking) stopVoice(); else startVoice(); };
  const openLibrary = () => { stopVoice(); setPopover(null); freeEpubSession(); setEpubDoc(null); save('mdreader.progress', progressRef.current); setView('library'); setShowToc(false); setShowSettings(false); };
  const themeList = supporter ? THEME_ORDER : BASE_THEMES;
  const cycleTheme = () => setTheme((t) => { const list = supporter ? THEME_ORDER : BASE_THEMES; const i = list.indexOf(t); return list[(i + 1) % list.length]; });
  const chooseTheme = (t) => { if (BONUS_THEMES.includes(t) && !supporter) { openSupport(); return; } setTheme(t); };
  const openSupport = () => { setSupportCode(''); setCodeError(false); setShowSupport(true); };
  const redeemCode = () => { if (redeemSupporterCode(supportCode)) { setSupporter(true); setCodeError(false); } else setCodeError(true); };
  const incFont = () => setFontSize((f) => Math.min(26, f + 1));
  const decFont = () => setFontSize((f) => Math.max(15, f - 1));

  const jumpTo = (id) => {
    const sc = scrollRef.current, el = articleRef.current;
    if (!sc || !el) return;
    const h = el.querySelector('#' + id);
    if (h) sc.scrollTo({ top: h.offsetTop - 24, behavior: 'smooth' });
    setShowToc(false);
  };

  // Save the current piece to disk. Uses the File System Access API (real
  // "Save As…" dialog) where available, else falls back to a download.
  const saveToDisk = async () => {
    if (!cur) return;
    // EPUB: hand back the original book file.
    if (cur.format === 'epub') {
      let blob;
      try { blob = await epubBlobFor(cur); } catch { return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = slug(cur.title) + '.epub';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      return;
    }
    const raw = cur.content != null ? cur.content : blogContent[cur.id];
    if (raw == null) return;
    const hs = highlights[cur.id] || [];
    const content = hs.length ? exportWithHighlights(raw, hs) : raw;
    const name = slug(cur.title) + '.md';
    if (window.showSaveFilePicker) {
      try {
        const h = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'Markdown', accept: { 'text/markdown': ['.md'] } }] });
        const w = await h.createWritable();
        await w.write(content);
        await w.close();
        return;
      } catch (e) { if (e && e.name === 'AbortError') return; /* else fall through to download */ }
    }
    const blob = new Blob([content], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  // ---- opening files (drag-drop / paste / picker) ----
  // Turn raw markdown text into a post and start reading it immediately.
  const ingestText = (text, name) => {
    const body = (text || '').trim();
    if (!body) return;
    const title = titleFromHeading(body) || (name ? name.replace(/\.(md|markdown|txt|text)$/i, '') : '') || firstLineTitle(body) || 'Untitled';
    const post = { id: uid(), title, content: body, source: 'user', createdAt: Date.now() };
    setUserPosts((prev) => [post, ...prev]);
    setShowAdd(false);
    openPost(post.id);
  };
  const looksLikeEpub = (f) => /\.epub$/i.test(f.name) || f.type === 'application/epub+zip';
  const looksLikeText = (f) => /\.(md|markdown|txt|text)$/i.test(f.name) || (f.type || '').startsWith('text');
  // The raw .epub for a post as a Blob. Built-in sample books (post.url) are
  // fetched from static assets; user-opened books live in IndexedDB.
  const epubBlobFor = async (post) => {
    if (post && post.url) {
      const res = await fetch(post.url);
      if (!res.ok) throw new Error('epub ' + res.status);
      return res.blob();
    }
    const blob = await idbGetBlob(post.id);
    if (!blob) throw new Error('missing');
    return blob;
  };
  // Free the current book's decompressed files and image blob URLs.
  const freeEpubSession = () => {
    imageUrlsRef.current.forEach((u) => { try { URL.revokeObjectURL(u); } catch { /* ignore */ } });
    imageUrlsRef.current = [];
    chapterCacheRef.current = {};
    epubRef.current = null;
    if (chapterRenderRef.current) { chapterRenderRef.current.abort(); chapterRenderRef.current = null; }
  };
  // Render one chapter of the open book into the reader (lazy: parse on demand).
  const renderChapterNow = (id, idx) => {
    const sess = epubRef.current;
    const el = articleRef.current, sc = scrollRef.current;
    if (!sess || sess.id !== id || !el) return;
    const clamp = Math.max(0, Math.min(idx, sess.spine.length - 1));
    if (chapterRenderRef.current) chapterRenderRef.current.abort();
    const ctrl = new AbortController();
    chapterRenderRef.current = ctrl;
    setChapterLoading(true);
    const wantAnchor = pendingAnchorRef.current; // a #id from a contents link, if any
    pendingAnchorRef.current = null;

    let html = chapterCacheRef.current[clamp];
    if (html == null) {
      const parsed = loadChapter(sess.u8, sess.spine[clamp].path);
      html = parsed.html || '<p style="color:var(--fg-soft)">(This section has no text.)</p>';
      chapterCacheRef.current[clamp] = html;
      if (parsed.imageUrls.length) imageUrlsRef.current.push(...parsed.imageUrls);
    }

    const savedPr = progressRef.current[id] || {};
    const savedPct = (savedPr.chapter || 0) === clamp ? (savedPr.scroll || 0) : 0;
    let userTook = savedPct <= 0.001;
    const markUser = () => { userTook = true; };
    if (sc) { sc.scrollTop = 0; USER_SCROLL_EVENTS.forEach((ev) => sc.addEventListener(ev, markUser, { passive: true })); }
    const cleanupUser = () => { if (sc) USER_SCROLL_EVENTS.forEach((ev) => sc.removeEventListener(ev, markUser)); };

    const anchor = () => { if (userTook || !sc) return; const max = sc.scrollHeight - sc.clientHeight; if (max > 0) sc.scrollTop = savedPct * max; };
    const applyHl = () => {
      const hs = (highlightsRef.current[id] || []).filter((h) => (h.chapter || 0) === clamp);
      if (hs.length) applyHighlights(el, hs);
    };

    setScrollPct(savedPct);
    setActiveId(null);
    progressiveRender(el, html, { html: true, onBatch: () => { anchor(); applyHl(); }, signal: ctrl.signal }).then((r) => {
      cleanupUser();
      if (r.aborted) return;
      applyHl();
      if (wantAnchor && scrollToAnchor(wantAnchor, false)) {
        // Jumped to a specific spot from a contents link — that wins over saved scroll.
      } else if (!userTook && sc) {
        requestAnimationFrame(() => { anchor(); setScrollPct(savedPct); });
      }
      setChapterLoading(false);
      if (voiceRef.current.pendingResume) { voiceRef.current.pendingResume = false; startVoiceFrom(0); }
    });
  };
  const goChapter = (idx) => {
    const sess = epubRef.current;
    if (!sess) return;
    const clamp = Math.max(0, Math.min(idx, sess.spine.length - 1));
    if (clamp === chapterIdxRef.current) return;
    if (voiceRef.current.on && !voiceRef.current.pendingResume) stopVoice(); // manual nav stops read-aloud
    setPopover(null);
    setShowToc(false);
    setChapterIdx(clamp); // → EPUB effect re-runs → renderChapterNow
  };

  const ingestEpub = async (file) => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    setNotice('Opening book…');
    // Let the notice paint before the synchronous decompression.
    await new Promise((r) => setTimeout(r, 0));
    try {
      const u8 = new Uint8Array(await file.arrayBuffer());
      const book = openEpub(u8); // structure only (bytes kept for lazy chapters)
      const id = uid();
      await idbPutBlob(id, file);
      const firstText = book.spine[0] ? chapterText(u8, book.spine[0].path) : '';
      // Prime the session so the first chapter opens without re-reading the zip.
      freeEpubSession();
      epubRef.current = { id, u8, spine: book.spine };
      setEpubDoc({ id, labels: book.spine.map((s) => s.label), count: book.spine.length });
      const post = {
        id, source: 'user', format: 'epub',
        title: book.title || file.name.replace(/\.epub$/i, ''),
        author: book.author || '',
        excerpt: firstText.replace(/\s+/g, ' ').trim().slice(0, 180) || (book.author ? 'by ' + book.author : ''),
        readTimeMin: 0, // unknown up front (lazy); shown as the book is read
        chapters: book.chapters,        // real chapters (front/back matter excluded) — for display
        sections: book.spine.length,    // all spine documents — for progress/nav math
        createdAt: Date.now(),
      };
      setNotice(null);
      setUserPosts((prev) => [post, ...prev]);
      setShowAdd(false);
      openPost(id);
    } catch (e) {
      showNotice('Could not read this EPUB file.');
    }
  };
  const ingestFile = (f) => {
    if (!f) return;
    if (looksLikeEpub(f)) { ingestEpub(f); return; }
    if (looksLikeText(f)) { f.text().then((txt) => ingestText(txt, f.name)).catch(() => {}); return; }
    showNotice('Unsupported file — open a .md, .txt or .epub.');
  };
  const openFromDisk = () => {
    // A plain <input type="file"> is a single, reliable picker on every browser
    // and already filters to EPUB / Markdown / text via its `accept`. We don't
    // keep a file handle around (Save uses its own picker), so the File System
    // Access API's showOpenFilePicker would only add flakiness here with no
    // benefit — and its handle.getFile() failing was what made EPUBs "ask twice
    // and load on the second try". The <input> avoids all of that.
    if (fileInputRef.current) { fileInputRef.current.accept = '.md,.markdown,.txt,.text,.epub,text/markdown,text/plain,application/epub+zip'; fileInputRef.current.click(); }
  };
  // Home actions: narrow the OS file dialog to the kind being opened.
  const openEpubPicker = () => { setShowMore(false); if (fileInputRef.current) { fileInputRef.current.accept = '.epub,application/epub+zip'; fileInputRef.current.click(); } };
  const openMarkdown = () => { setShowMore(false); openAdd(); }; // paste-or-open-file modal
  const onHiddenFileChange = (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = ''; // reset so re-selecting the same file fires change again
    ingestFile(f);
  };
  const onDragOver = (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) { e.preventDefault(); setDragging(true); }
  };
  const onDragLeave = (e) => { if (e.target === e.currentTarget) setDragging(false); };
  const onDrop = (e) => {
    if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    const f = files.find(looksLikeEpub) || files.find(looksLikeText);
    if (f) ingestFile(f);
  };

  // ---- add / delete ----
  const openAdd = () => { setAddTitle(''); setAddBody(''); setShowAdd(true); };
  const dismissDataLoss = () => { setDataLossDismissed(true); save('mdreader.dismissedDataLoss', true); };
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
    const post = userPosts.find((p) => p.id === id);
    if (post && post.format === 'epub') {
      idbDeleteBlob(id).catch(() => {});
      if (epubRef.current && epubRef.current.id === id) freeEpubSession();
    }
    setUserPosts((prev) => prev.filter((p) => p.id !== id));
    setProgress((prev) => { const n = { ...prev }; delete n[id]; return n; });
    setCollections((prev) => prev.map((f) => ({ ...f, items: f.items.filter((x) => x !== id) })));
    deleteAsset(id); genRef.current.done.delete(id);
    setAssets((prev) => { const n = { ...prev }; delete n[id]; return n; });
    if (viewerId === id) setViewerId(null);
  };
  const openViewer = (id) => { setViewerId(id); };

  // ---- collections (Kindle-style folders) ----
  const createCollection = (name, addPostId) => {
    const n = (name || '').trim();
    if (!n) return;
    const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    setCollections((prev) => [...prev, { id, name: n, items: addPostId ? [addPostId] : [] }]);
    setNewCollName('');
  };
  const toggleMembership = (postId, folderId) => {
    setCollections((prev) => prev.map((f) => (f.id === folderId
      ? { ...f, items: f.items.includes(postId) ? f.items.filter((x) => x !== postId) : [...f.items, postId] }
      : f)));
  };
  const deleteCollection = (id) => {
    setCollections((prev) => prev.filter((f) => f.id !== id));
    setActiveFolder((a) => (a === id ? null : a));
  };

  // ---- derived ----
  const postReadTime = (p) => p.readTimeMin || (p.content ? readTime(p.content) : 1);
  const postExcerpt = (p) => (p.excerpt != null && p.excerpt !== '' ? p.excerpt : (p.content ? excerpt(p.content) : ''));
  const sourceLabel = (p) => (p.format === 'epub' ? 'EPUB' : p.source === 'user' ? 'Your file' : p.source === 'blog' ? 'Blog' : 'From me');

  const cards = allPosts
    .map((p) => { const pr = progress[p.id] || {}; return { p, last: pr.lastRead || p.createdAt || 0 }; })
    .sort((a, b) => b.last - a.last)
    .map(({ p }) => {
      const pr = progress[p.id] || {};
      const rt = postReadTime(p);
      // EPUB progress spans all spine documents (sections); markdown is one scroll.
      const sections = p.sections || p.chapters || 1;
      const pct = p.format === 'epub'
        ? Math.min(1, ((pr.chapter || 0) + (pr.scroll || 0)) / Math.max(1, sections))
        : (pr.scroll || 0);
      const done = !!pr.done;
      const started = pct > 0.01 && !done;
      let meta;
      if (p.format === 'epub') {
        const n = p.chapters || 0; // real chapter count (front/back matter excluded)
        const chLabel = n ? n + ' chapter' + (n === 1 ? '' : 's') : 'Book';
        if (done) meta = chLabel + ' · read';
        else if (started) meta = 'Resume · Section ' + ((pr.chapter || 0) + 1) + ' of ' + (sections || '…');
        else meta = chLabel;
      } else if (done) meta = rt + ' min · read';
      else if (started) meta = 'Resume · ' + Math.max(1, Math.ceil(rt * (1 - pct))) + ' min left';
      else meta = rt + ' min read';
      return { id: p.id, title: p.title, excerpt: postExcerpt(p), sourceLabel: sourceLabel(p), meta, pct, pctStr: Math.round(pct * 100) + '%', done, isUser: p.source === 'user' };
    });

  const shownCollections = [...blogCollections, ...collections];
  const activeColl = activeFolder ? shownCollections.find((f) => f.id === activeFolder) : null;
  const visibleCards = activeColl ? cards.filter((c) => activeColl.items.includes(c.id)) : cards;
  const collectionsOf = (postId) => collections.filter((f) => f.items.includes(postId)).length;

  const rt = cur ? postReadTime(cur) : 0;
  let minLeftLabel = '';
  if (cur) {
    if (scrollPct >= 0.985) minLeftLabel = 'You’ve reached the end · Finished';
    else if (scrollPct < 0.02) minLeftLabel = rt + ' min read';
    else minLeftLabel = Math.max(1, Math.ceil(rt * (1 - scrollPct))) + ' min left';
  }
  const clock = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const showDock = isWide && tocDocked;
  const isEpubReader = !!(cur && cur.format === 'epub');
  const chapterCount = epubDoc ? epubDoc.count : 0;

  // ---- home screen: recent book, shelf & cover-derived accent (from assets) ----
  const recentCard = cards[0] || null;
  const recentPost = recentCard ? findPost(recentCard.id) : null;
  const recentId = recentCard ? recentCard.id : null;
  const recentAsset = recentId ? assets[recentId] : null;
  const isDarkTheme = hexLum(THEMES[theme]['--bg']) < 0.42;
  const homeAccent = (recentAsset && recentAsset.hsl) ? accentForTheme(recentAsset.hsl, isDarkTheme) : null;
  const viewerCard = viewerId ? cards.find((c) => c.id === viewerId) : null;
  const viewerPost = viewerId ? findPost(viewerId) : null;

  // Show a shelf edge-fade only when there's actually more to scroll that way,
  // so the last spine reads as a shadow hinting "more books →".
  const updateShelfEdge = () => {
    const el = shelfRef.current;
    if (!el) return;
    const l = el.scrollLeft > 4;
    const r = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setShelfEdge((s) => (s.l === l && s.r === r ? s : { l, r }));
  };
  useEffect(() => {
    updateShelfEdge();
    window.addEventListener('resize', updateShelfEdge);
    return () => window.removeEventListener('resize', updateShelfEdge);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, cards.length, assets]);

  const rootStyle = { ...THEMES[theme], '--reader-fs': fontSize + 'px', '--reader-w': lineWidth + 'ch', height: '100dvh', minHeight: '100%', background: 'var(--bg)' };

  return (
    <div style={rootStyle} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
      <input ref={fileInputRef} type="file" accept=".md,.markdown,.txt,.text,.epub,text/markdown,text/plain,application/epub+zip" onChange={onHiddenFileChange} style={{ display: 'none' }} />
      <div style={{ height: '100%', background: 'var(--bg)', color: 'var(--fg)', fontFamily: "ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif", position: 'relative', overflow: 'hidden', transition: 'background .35s ease,color .35s ease' }}>

        {/* ---- drag-and-drop overlay ---- */}
        {dragging && (
          <div style={{ position: 'absolute', inset: 0, zIndex: 60, background: 'color-mix(in srgb, var(--bg) 82%, transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
            <div style={{ border: '2px dashed var(--accent)', borderRadius: 18, padding: '48px 64px', textAlign: 'center', background: 'var(--surface)' }}>
              <div style={{ fontFamily: 'Newsreader,Georgia,serif', fontSize: 26, color: 'var(--fg)', marginBottom: 6 }}>Drop to read</div>
              <div style={{ fontSize: 14, color: 'var(--fg-soft)' }}>Release a Markdown, text or EPUB file</div>
            </div>
          </div>
        )}

        {/* ---- transient notice ---- */}
        {notice && (
          <div style={{ position: 'fixed', left: '50%', bottom: 28, transform: 'translateX(-50%)', zIndex: 70, background: 'var(--fg)', color: 'var(--bg)', padding: '10px 18px', borderRadius: 999, fontSize: 13.5, boxShadow: '0 8px 28px rgba(0,0,0,.28)', maxWidth: 'calc(100vw - 32px)', textAlign: 'center' }}>{notice}</div>
        )}

        {/* ---- 3D book viewer (view-only) ---- */}
        {viewerId && viewerPost && (
          <Book3DViewer post={viewerPost} asset={assets[viewerId]} pct={viewerCard ? viewerCard.pct : 0} onClose={() => setViewerId(null)} />
        )}

        {/* ---- floating "building 3D covers" progress (non-blocking) ---- */}
        {genProgress && genProgress.total > 0 && (
          <div className="book-gen">
            <span>Preparing books · {genProgress.done}/{genProgress.total}</span>
            <span className="book-gen__bar"><i style={{ width: Math.round((genProgress.done / genProgress.total) * 100) + '%' }} /></span>
          </div>
        )}

        {/* ============ HOME ============ */}
        {view === 'library' && (
          <div className="mdr-scroll" style={{ height: '100%', overflowY: 'auto', display: 'flex', flexDirection: 'column', transition: 'background .5s ease', ...(homeAccent ? { '--accent': homeAccent } : {}), background: homeAccent ? `linear-gradient(180deg, color-mix(in srgb, ${homeAccent} 13%, var(--bg)) 0%, var(--bg) 46%)` : 'var(--bg)' }}>

            {/* top bar: Library (left) · More (right) */}
            <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 'clamp(14px,3vw,20px) clamp(14px,4vw,26px)' }}>
              <button onClick={() => setShowLibrary(true)} title="Your library — all books & collections" style={topBarBtn}>
                <Icon path={ICONS.library} size="clamp(16px,4.4vw,18px)" />
                <span style={{ fontWeight: 500 }}>Library</span>
                {cards.length > 0 && <span style={countPill}>{cards.length}</span>}
              </button>
              <button onClick={() => setShowMore(true)} title="More — themes, privacy, fullscreen" aria-label="More" style={{ ...topBarBtn, padding: 0, width: 42, justifyContent: 'center' }}>
                <Icon path={ICONS.more} size="clamp(19px,5vw,22px)" sw={2.4} />
              </button>
            </div>

            {/* bookshelf: spines out (tap one to view the book in 3D). Its own
                bordered rail; edges fade so the next spine hints as a shadow. */}
            {cards.length > 0 && (
              <div className="shelf">
                <div className="shelf__scroll" ref={shelfRef} onScroll={updateShelfEdge}>
                  <div className="shelf__row">
                    {cards.map((c) => (
                      <button key={c.id} className="shelf__book" onClick={() => openViewer(c.id)} title={c.title}>
                        <BookSpine asset={assets[c.id]} title={c.title} height={116} />
                      </button>
                    ))}
                  </div>
                </div>
                <span className={'shelf__fade shelf__fade--l' + (shelfEdge.l ? ' shelf__fade--on' : '')} />
                <span className={'shelf__fade shelf__fade--r' + (shelfEdge.r ? ' shelf__fade--on' : '')} />
              </div>
            )}

            {/* centred hero: wordmark · recent book · three actions */}
            <div className="home-hero">
              <div style={{ textAlign: 'center' }}>
                <h1 className="home-wordmark">Lull</h1>
                <div className="home-tagline">Where I left off</div>
              </div>

              {recentCard && recentPost && (
                <button onClick={() => openPost(recentCard.id)} className="mdr-home-action home-recent">
                  <span className="home-recent__cover">
                    {recentAsset && recentAsset.thumb
                      ? <img src={recentAsset.thumb} alt="" />
                      : <span className="home-recent__mono">{(recentPost.title || '?').trim().charAt(0).toUpperCase()}</span>}
                  </span>
                  <span className="home-recent__body">
                    <span className="home-recent__kicker">{recentCard.sourceLabel}{recentCard.done ? ' · Finished' : ''}</span>
                    <span className="home-recent__title">{recentCard.title}</span>
                    {recentPost.author ? <span className="home-recent__author">{recentPost.author}</span> : null}
                    <span className="home-recent__meta">
                      <span style={{ color: 'var(--accent)', fontWeight: 500 }}>{recentCard.done ? 'Read again' : /^Resume/.test(recentCard.meta) ? 'Continue' : 'Start reading'}</span>
                      <Icon path={ICONS.chevron} size={15} />
                      <span className="home-recent__metasub">· {recentCard.meta}</span>
                    </span>
                  </span>
                </button>
              )}
              {!recentCard && blogsLoaded && (
                <div style={{ textAlign: 'center', color: 'var(--fg-soft)', padding: '4px 0' }}>
                  <div style={{ fontFamily: 'Newsreader,Georgia,serif', fontSize: 22, color: 'var(--fg)', marginBottom: 6 }}>Nothing open yet.</div>
                  <div style={{ fontSize: 14.5 }}>Open a book or some markdown to begin.</div>
                </div>
              )}

              <div className="home-actions">
                <button onClick={openEpubPicker} className="mdr-home-action home-action">
                  <span className="home-action__icon"><Icon path={ICONS.book} size="clamp(20px,5.4vw,24px)" /></span>
                  <span className="home-action__text"><span className="home-action__label">Open EPUB</span><span className="home-action__sub">A book file</span></span>
                </button>
                <button onClick={openMarkdown} className="mdr-home-action home-action">
                  <span className="home-action__icon"><Icon path={ICONS.doc} size="clamp(20px,5.4vw,24px)" /></span>
                  <span className="home-action__text"><span className="home-action__label">Open Markdown</span><span className="home-action__sub">Paste, or a .md / .txt</span></span>
                </button>
                <button onClick={openSupport} className="mdr-home-action home-action home-action--accent">
                  <span className="home-action__icon"><Icon path={ICONS.coffee} size="clamp(20px,5.4vw,24px)" /></span>
                  <span className="home-action__text"><span className="home-action__label">{supporter ? 'You support Lull' : 'Buy me a coffee'}</span><span className="home-action__sub">{supporter ? 'Thank you ♥' : 'Keep Lull going'}</span></span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ============ LIBRARY DRAWER (all books + collections) ============ */}
        {showLibrary && (
          <>
            <div onClick={() => setShowLibrary(false)} className="mdr-fade" style={{ position: 'absolute', inset: 0, zIndex: 44, background: 'rgba(0,0,0,.32)' }} />
            <div className="mdr-scroll mdr-drawer" style={{ position: 'absolute', top: 0, left: 0, bottom: 0, zIndex: 45, width: 'min(420px,88vw)', background: 'var(--bg)', borderRight: '1px solid var(--border)', overflowY: 'auto', boxShadow: '14px 0 44px rgba(0,0,0,.2)' }}>
              <div style={{ position: 'sticky', top: 0, zIndex: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '18px clamp(16px,4vw,22px)', background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Icon path={ICONS.library} size={19} />
                  <span style={{ fontFamily: 'Newsreader,Georgia,serif', fontSize: 21, fontWeight: 600 }}>Library</span>
                  {cards.length > 0 && <span style={countPill}>{cards.length}</span>}
                </div>
                <button onClick={() => setShowLibrary(false)} aria-label="Close" style={{ width: 34, height: 34, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon path={ICONS.close} size={20} /></button>
              </div>

              <div style={{ padding: 'clamp(16px,4vw,22px)' }}>
                {cards.length > 0 && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 18 }}>
                    <button onClick={() => setActiveFolder(null)} style={{ height: 32, padding: '0 13px', borderRadius: 999, cursor: 'pointer', fontSize: 12.5, fontWeight: 500, border: `1px solid ${activeFolder === null ? 'var(--accent)' : 'var(--border)'}`, background: activeFolder === null ? 'var(--accent)' : 'var(--surface)', color: activeFolder === null ? 'var(--surface)' : 'var(--fg)' }}>All Reading</button>
                    {shownCollections.map((f) => (
                      <button key={f.id} onClick={() => setActiveFolder((a) => (a === f.id ? null : f.id))} style={{ height: 32, padding: '0 13px', borderRadius: 999, cursor: 'pointer', fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6, border: `1px solid ${activeFolder === f.id ? 'var(--accent)' : 'var(--border)'}`, background: activeFolder === f.id ? 'var(--accent)' : 'var(--surface)', color: activeFolder === f.id ? 'var(--surface)' : 'var(--fg)' }}>{f.derived ? '♥' : '📁'} {f.name}<span style={{ opacity: .65, fontSize: 11.5 }}>{f.items.length}</span></button>
                    ))}
                    <button onClick={() => { setNewCollName(''); setCollModal({ postId: null }); }} title="New collection" style={{ height: 32, width: 32, borderRadius: 999, cursor: 'pointer', fontSize: 17, lineHeight: 1, border: '1px dashed var(--border)', background: 'transparent', color: 'var(--fg-soft)' }}>＋</button>
                  </div>
                )}

                {userPosts.length > 0 && !dataLossDismissed && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 14px', marginBottom: 16, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12 }}>
                    <div style={{ flex: 1, minWidth: 160, fontSize: 12.5, lineHeight: 1.5, color: 'var(--fg-soft)' }}>Files you add live only in this browser. Open a piece and use <strong style={{ color: 'var(--fg)', fontWeight: 600 }}>Save (↓)</strong> to keep a copy on disk.</div>
                    <button onClick={dismissDataLoss} style={{ height: 32, padding: '0 13px', borderRadius: 999, border: '1px solid var(--border)', background: 'var(--bg)', color: 'var(--fg)', cursor: 'pointer', fontSize: 12.5, flexShrink: 0 }}>Got it</button>
                  </div>
                )}

                {visibleCards.length > 0 && (
                  <div className="calibre-grid">
                    {visibleCards.map((c) => (
                      <button key={c.id} className="calibre-cell" onClick={() => openPost(c.id)} title={c.title}>
                        <span className="calibre-cell__cover">
                          {assets[c.id] && assets[c.id].thumb
                            ? <img src={assets[c.id].thumb} alt={c.title} />
                            : <span style={{ display: 'flex', width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center', fontFamily: 'Newsreader,Georgia,serif', fontSize: 26, color: 'var(--fg-soft)' }}>{(c.title || '?').trim().charAt(0).toUpperCase()}</span>}
                        </span>
                        <span className="calibre-cell__bar"><i style={{ width: c.pctStr }} /></span>
                        <span onClick={(e) => { e.stopPropagation(); setNewCollName(''); setCollModal({ postId: c.id }); }} title="Add to collection" className="calibre-cell__folder" style={collectionsOf(c.id) ? { display: 'flex', background: 'var(--accent)' } : undefined}>📁</span>
                        {c.isUser && <span onClick={(e) => { e.stopPropagation(); delPost(c.id); }} title="Remove" className="calibre-cell__x">×</span>}
                      </button>
                    ))}
                  </div>
                )}

                {cards.length > 0 && visibleCards.length === 0 && (
                  <div style={{ textAlign: 'center', padding: '48px 12px', color: 'var(--fg-soft)' }}>
                    <div style={{ fontFamily: 'Newsreader,Georgia,serif', fontSize: 20, color: 'var(--fg)', marginBottom: 8 }}>This collection is empty.</div>
                    <div style={{ fontSize: 13.5 }}>Open a piece and use its 📁 button to add it here.</div>
                  </div>
                )}
                {cards.length === 0 && blogsLoaded && (
                  <div style={{ textAlign: 'center', padding: '56px 12px', color: 'var(--fg-soft)' }}>
                    <div style={{ fontFamily: 'Newsreader,Georgia,serif', fontSize: 21, color: 'var(--fg)', marginBottom: 8 }}>Your library is empty.</div>
                    <div style={{ fontSize: 14 }}>Open a book or markdown from the home screen.</div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* ============ MORE PANEL (themes · privacy · fullscreen) ============ */}
        {showMore && (
          <>
            <div onClick={() => setShowMore(false)} style={{ position: 'absolute', inset: 0, zIndex: 44 }} />
            <div className="mdr-fade" style={{ position: 'absolute', top: 'clamp(60px,10vw,68px)', right: 'clamp(14px,4vw,26px)', zIndex: 45, width: 'min(288px,calc(100vw - 28px))', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: 18, boxShadow: '0 16px 48px rgba(0,0,0,.18)' }}>
              <div style={{ fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--fg-soft)', marginBottom: 10 }}>Theme</div>
              <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                {BASE_THEMES.map((t) => (
                  <button key={t} onClick={() => setTheme(t)} title={t[0].toUpperCase() + t.slice(1)} style={{ flex: 1, height: 40, borderRadius: 10, cursor: 'pointer', fontSize: 17, border: `1px solid ${theme === t ? 'var(--accent)' : 'var(--border)'}`, background: THEMES[t]['--bg'], color: THEMES[t]['--accent'] }}>{GLYPH[t]}</button>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--fg-soft)', marginBottom: 10 }}><span>♥ Supporter themes</span>{!supporter && <span style={{ fontSize: 10, opacity: .7 }}>· locked</span>}</div>
              <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
                {BONUS_THEMES.map((t) => (
                  <button key={t} onClick={() => chooseTheme(t)} title={supporter ? t[0].toUpperCase() + t.slice(1) : 'Support Lull to unlock'} style={{ flex: 1, height: 40, borderRadius: 10, cursor: 'pointer', fontSize: 15, border: `1px solid ${theme === t ? 'var(--accent)' : 'var(--border)'}`, background: THEMES[t]['--bg'], color: THEMES[t]['--accent'], opacity: supporter ? 1 : .55 }}>{supporter ? GLYPH[t] : '🔒'}</button>
                ))}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                <button onClick={() => { setShowMore(false); toggleFullscreen(); }} style={moreRow}><Icon path={ICONS.chevron} size={17} /><span>{isFs ? 'Exit fullscreen' : 'Fullscreen'}</span></button>
                <button onClick={() => { setShowMore(false); setShowPrivacy(true); }} style={moreRow}><Icon path={ICONS.lock} size={17} /><span>Privacy &amp; your data</span></button>
                <button onClick={() => { setShowMore(false); openSupport(); }} style={moreRow}><Icon path={ICONS.coffee} size={17} /><span>{supporter ? 'You support Lull ♥' : 'Support Lull'}</span></button>
              </div>
            </div>
          </>
        )}

        {/* ============ READER ============ */}
        {view === 'reader' && (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
            {(bookLoading || chapterLoading)
              ? <div className="mdr-loadbar" style={{ height: 3, flexShrink: 0, background: 'var(--border)', zIndex: 5 }} />
              : <div style={{ height: 3, background: 'transparent', flexShrink: 0, position: 'relative', zIndex: 5 }}><div style={{ height: '100%', width: Math.round(scrollPct * 100) + '%', background: 'var(--accent)', transition: 'width .15s ease' }} /></div>}

            {!immersive && (
              <header style={{ flexShrink: 0, height: 54, display: 'flex', alignItems: 'center', gap: 4, padding: '0 clamp(12px,3vw,20px)', borderBottom: '1px solid var(--border)', position: 'relative', zIndex: 4 }}>
                <button onClick={openLibrary} title="Library" style={{ width: 38, height: 38, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontSize: 19 }}>←</button>
                <div style={{ flex: 1, minWidth: 0, textAlign: 'center', fontSize: 13, color: 'var(--fg-soft)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', padding: '0 8px' }}>{cur ? cur.title : ''}</div>
                <button onClick={toggleVoice} title={speaking ? 'Stop reading aloud' : 'Read aloud'} style={{ width: 38, height: 38, borderRadius: 9, border: 'none', background: speaking ? 'var(--bg)' : 'transparent', color: speaking ? 'var(--accent)' : 'var(--fg)', cursor: 'pointer', fontSize: 15 }}>{speaking ? '◼' : '▶'}</button>
                <button onClick={saveToDisk} title="Save to disk" style={{ width: 38, height: 38, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontSize: 17 }}>↓</button>
                <button onClick={toggleFullscreen} title={isFs ? 'Exit fullscreen' : 'Fullscreen'} style={{ width: 38, height: 38, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontSize: 16 }}>{isFs ? '⤡' : '⤢'}</button>
                <button onClick={() => { setShowSettings((s) => !s); setShowToc(false); }} title="Display" style={{ width: 40, height: 38, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontFamily: 'Newsreader,Georgia,serif', fontSize: 19, fontWeight: 500 }}>Aa</button>
                <button onClick={toggleContents} title="Contents" style={{ width: 38, height: 38, borderRadius: 9, border: 'none', background: showDock ? 'var(--bg)' : 'transparent', color: 'var(--fg)', cursor: 'pointer', fontSize: 17 }}>☰</button>
              </header>
            )}

            <div style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}>
              {/* docked table of contents (desktop) */}
              {showDock && (
                <aside className="mdr-scroll" style={{ width: 280, flexShrink: 0, borderRight: '1px solid var(--border)', overflowY: 'auto', padding: '22px 14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 8px', marginBottom: 12 }}>
                    <div style={{ fontSize: 11, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--fg-soft)' }}>Contents</div>
                    <button onClick={() => setTocDocked(false)} title="Hide contents" style={{ width: 26, height: 26, borderRadius: 7, border: 'none', background: 'transparent', color: 'var(--fg-soft)', cursor: 'pointer', fontSize: 16 }}>⇤</button>
                  </div>
                  {isEpubReader && epubDoc ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      {epubDoc.labels.map((lbl, i) => (
                        <button key={i} onClick={() => goChapter(i)} style={{ textAlign: 'left', border: 'none', background: chapterIdx === i ? 'var(--bg)' : 'transparent', cursor: 'pointer', fontSize: 13.5, lineHeight: 1.35, padding: '6px 8px', borderRadius: 7, color: chapterIdx === i ? 'var(--fg)' : 'var(--fg-soft)', fontWeight: chapterIdx === i ? 600 : 400 }}>{lbl}</button>
                      ))}
                    </div>
                  ) : toc.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      {toc.map((h) => (
                        <button key={h.id} onClick={() => jumpTo(h.id)} style={{ textAlign: 'left', border: 'none', background: activeId === h.id ? 'var(--bg)' : 'transparent', cursor: 'pointer', fontSize: 13.5, lineHeight: 1.35, padding: '6px 8px', borderRadius: 7, paddingLeft: (h.level - 1) * 12 + 8, color: activeId === h.id ? 'var(--fg)' : 'var(--fg-soft)', fontWeight: activeId === h.id ? 600 : 400 }}>{h.text}</button>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, color: 'var(--fg-soft)', padding: '0 8px' }}>No sections in this piece.</div>
                  )}
                </aside>
              )}

              {bookLoading && (
                <div style={{ position: 'absolute', inset: 0, zIndex: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, background: 'var(--bg)' }}>
                  <div className="mdr-spinner" />
                  <div style={{ fontSize: 14, color: 'var(--fg-soft)' }}>Opening book…</div>
                </div>
              )}

              <div className="mdr-scroll" ref={scrollRef} onScroll={onScroll} onClick={onReaderTap} onMouseUp={onSelectionEnd} onTouchEnd={onSelectionEnd} style={{ flex: 1, overflowY: 'auto', position: 'relative' }}>
                <div style={{ maxWidth: 'var(--reader-w,66ch)', margin: '0 auto', padding: 'clamp(40px,7vw,88px) clamp(22px,6vw,32px) 40vh' }}>
                  <div style={{ fontSize: 12, letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--accent)', fontWeight: 600, marginBottom: 18 }}>{cur ? sourceLabel(cur) : ''}</div>
                  <div ref={articleRef} data-article="" />
                </div>
              </div>
            </div>

            {!immersive && (
              <div style={{ flexShrink: 0, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, borderTop: '1px solid var(--border)', fontSize: 12, letterSpacing: '.02em', color: 'var(--fg-soft)' }}>
                {isEpubReader ? (
                  <>
                    <button onClick={() => goChapter(chapterIdx - 1)} disabled={chapterIdx <= 0} title="Previous chapter" style={{ border: 'none', background: 'transparent', color: chapterIdx <= 0 ? 'var(--border)' : 'var(--fg)', cursor: chapterIdx <= 0 ? 'default' : 'pointer', fontSize: 15, padding: '0 4px' }}>‹</button>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{clock}</span>
                    <span style={{ opacity: .5 }}>·</span>
                    <span>Section {chapterIdx + 1} of {chapterCount || '…'}</span>
                    <button onClick={() => goChapter(chapterIdx + 1)} disabled={chapterCount ? chapterIdx >= chapterCount - 1 : true} title="Next chapter" style={{ border: 'none', background: 'transparent', color: (chapterCount && chapterIdx < chapterCount - 1) ? 'var(--fg)' : 'var(--border)', cursor: (chapterCount && chapterIdx < chapterCount - 1) ? 'pointer' : 'default', fontSize: 15, padding: '0 4px' }}>›</button>
                  </>
                ) : (
                  <>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{clock}</span>
                    {minLeftLabel && <><span style={{ opacity: .5 }}>·</span><span>{minLeftLabel}</span></>}
                    {scrollPct >= 0.985 && !supporter && <><span style={{ opacity: .5 }}>·</span><button onClick={openSupport} style={{ border: 'none', background: 'transparent', color: 'var(--accent)', cursor: 'pointer', fontSize: 12, padding: 0 }}>♥ Support Lull</button></>}
                  </>
                )}
              </div>
            )}

            {showSettings && (
              <>
                <div onClick={() => setShowSettings(false)} style={{ position: 'absolute', inset: 0, zIndex: 20 }} />
                <div style={{ position: 'absolute', top: 60, right: 'clamp(12px,3vw,20px)', zIndex: 21, width: 'min(280px,calc(100vw - 24px))', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 18, boxShadow: '0 12px 40px rgba(0,0,0,.14)' }}>
                  <div style={{ fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--fg-soft)', marginBottom: 10 }}>Theme</div>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
                    {BASE_THEMES.map((t) => (
                      <button key={t} onClick={() => setTheme(t)} style={{ flex: 1, height: 38, borderRadius: 9, cursor: 'pointer', fontSize: 13, border: `1px solid ${theme === t ? 'var(--accent)' : 'var(--border)'}`, background: theme === t ? 'var(--accent)' : 'var(--bg)', color: theme === t ? 'var(--surface)' : 'var(--fg)' }}>{t[0].toUpperCase() + t.slice(1)}</button>
                    ))}
                  </div>
                  <div style={{ fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--fg-soft)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}><span>♥ Supporter themes</span>{!supporter && <span style={{ fontSize: 10, opacity: .7 }}>· locked</span>}</div>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 20 }}>
                    {BONUS_THEMES.map((t) => (
                      <button key={t} onClick={() => chooseTheme(t)} title={supporter ? THEMES[t] && t : 'Support Lull to unlock'} style={{ flex: 1, height: 38, borderRadius: 9, cursor: 'pointer', fontSize: 15, position: 'relative', border: `1px solid ${theme === t ? 'var(--accent)' : 'var(--border)'}`, background: THEMES[t]['--bg'], color: THEMES[t]['--accent'], opacity: supporter ? 1 : .55 }}>{supporter ? GLYPH[t] : '🔒'}</button>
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
                  {isEpubReader && epubDoc ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      {epubDoc.labels.map((lbl, i) => (
                        <button key={i} onClick={() => goChapter(i)} style={{ textAlign: 'left', border: 'none', background: chapterIdx === i ? 'var(--bg)' : 'transparent', cursor: 'pointer', fontSize: 14, lineHeight: 1.35, padding: '7px 10px', borderRadius: 8, color: chapterIdx === i ? 'var(--fg)' : 'var(--fg-soft)', fontWeight: chapterIdx === i ? 600 : 400 }}>{lbl}</button>
                      ))}
                    </div>
                  ) : toc.length > 0 ? (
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

            {/* selection / highlight toolbar */}
            {popover && (
              <>
                <div onClick={() => setPopover(null)} onWheel={() => setPopover(null)} style={{ position: 'fixed', inset: 0, zIndex: 30 }} />
                <div style={{ position: 'fixed', zIndex: 31, left: Math.max(10, Math.min((popover.rect.left + popover.rect.right) / 2, (typeof window !== 'undefined' ? window.innerWidth : 400) - 10)), top: popover.rect.top - 8, transform: 'translate(-50%,-100%)', display: 'flex', alignItems: 'center', gap: 2, background: 'var(--fg)', color: 'var(--bg)', borderRadius: 10, padding: 4, boxShadow: '0 8px 28px rgba(0,0,0,.28)', whiteSpace: 'nowrap' }}>
                  {popover.type === 'lookup' ? (
                    <>
                      {isSafari && <><button onClick={() => openLookup('system', popover.text)} style={popBtn}>Look Up</button><span style={popDiv} /></>}
                      <button onClick={() => openLookup('mw', popover.text)} style={popBtn}>Merriam-Webster</button>
                      <span style={popDiv} />
                      <button onClick={() => openLookup('wikt', popover.text)} style={popBtn}>Wiktionary</button>
                    </>
                  ) : popover.type === 'select' ? (
                    <>
                      <button onClick={addHighlight} style={popBtn}>Highlight</button>
                      <span style={popDiv} />
                      <button onClick={() => copyText(popover.text)} style={popBtn}>Copy</button>
                      <span style={popDiv} />
                      <button onClick={() => setPopover((p) => ({ ...p, type: 'lookup' }))} style={popBtn}>Look up</button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => removeHighlight(popover.hlId)} style={popBtn}>Remove</button>
                      <span style={popDiv} />
                      <button onClick={() => copyText(popover.text)} style={popBtn}>Copy</button>
                      <span style={popDiv} />
                      <button onClick={() => setPopover((p) => ({ ...p, type: 'lookup' }))} style={popBtn}>Look up</button>
                    </>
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
                <button onClick={openFromDisk} style={{ fontSize: 13, color: 'var(--fg)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8, border: '1px dashed var(--border)', borderRadius: 8, padding: '8px 12px', background: 'transparent' }}>⬆ Open a file (.md, .txt, .epub)</button>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={() => setShowAdd(false)} style={{ height: 42, padding: '0 18px', borderRadius: 999, border: '1px solid var(--border)', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontSize: 14 }}>Cancel</button>
                  <button onClick={saveAdd} style={{ height: 42, padding: '0 22px', borderRadius: 999, border: 'none', background: 'var(--fg)', color: 'var(--bg)', cursor: 'pointer', fontSize: 14, fontWeight: 500 }}>Save &amp; read</button>
                </div>
              </div>
              <div style={{ marginTop: 14, fontSize: 12, color: 'var(--fg-soft)', lineHeight: 1.5 }}>You can also <strong style={{ color: 'var(--fg)', fontWeight: 600 }}>drag a file</strong> anywhere onto this window, or <strong style={{ color: 'var(--fg)', fontWeight: 600 }}>paste</strong> text to open it.</div>
            </div>
          </div>
        )}

        {/* ============ PRIVACY MODAL ============ */}
        {showPrivacy && (
          <div onClick={() => setShowPrivacy(false)} style={{ position: 'absolute', inset: 0, zIndex: 50, background: 'rgba(0,0,0,.28)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div onClick={(e) => e.stopPropagation()} className="mdr-scroll" style={{ width: '100%', maxWidth: 500, maxHeight: '86vh', overflowY: 'auto', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: 28, boxShadow: '0 20px 60px rgba(0,0,0,.25)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
                <h2 style={{ fontFamily: 'Newsreader,Georgia,serif', fontWeight: 600, fontSize: 22, margin: 0 }}>🔒 Private by design</h2>
                <button onClick={() => setShowPrivacy(false)} style={{ width: 32, height: 32, borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontSize: 20 }}>×</button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 14.5, lineHeight: 1.6, color: 'var(--fg)' }}>
                <p style={{ margin: 0 }}>Lull runs entirely in your browser. The files you add — by pasting, dropping, or opening from disk — <strong style={{ fontWeight: 600 }}>never leave this device</strong>. There is no server, no account, and nothing is uploaded. Your texts are your own.</p>
                <p style={{ margin: 0, color: 'var(--fg-soft)' }}>You don’t even need an internet connection to read files you’ve added.</p>
                <div style={{ padding: 14, background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 13.5, lineHeight: 1.55, color: 'var(--fg-soft)' }}>
                  <div style={{ color: 'var(--accent)', fontWeight: 600, marginBottom: 6 }}>Keep your work safe</div>
                  Because everything is stored locally, your added files <strong style={{ color: 'var(--fg)', fontWeight: 600 }}>are not synced</strong> and won’t follow you to another browser or device. Clearing your browser data will erase them. Use <strong style={{ color: 'var(--fg)', fontWeight: 600 }}>Save (↓)</strong> in the reader to keep a copy on your disk.
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 22 }}>
                <button onClick={() => setShowPrivacy(false)} style={{ height: 42, padding: '0 22px', borderRadius: 999, border: 'none', background: 'var(--fg)', color: 'var(--bg)', cursor: 'pointer', fontSize: 14, fontWeight: 500 }}>Got it</button>
              </div>
            </div>
          </div>
        )}

        {/* ============ SUPPORT MODAL ============ */}
        {showSupport && (
          <div onClick={() => setShowSupport(false)} style={{ position: 'absolute', inset: 0, zIndex: 50, background: 'rgba(0,0,0,.28)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div onClick={(e) => e.stopPropagation()} className="mdr-scroll" style={{ width: '100%', maxWidth: 480, maxHeight: '86vh', overflowY: 'auto', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: 28, boxShadow: '0 20px 60px rgba(0,0,0,.25)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
                <h2 style={{ fontFamily: 'Newsreader,Georgia,serif', fontWeight: 600, fontSize: 22, margin: 0 }}>{supporter ? '♥ Thank you' : 'Support Lull'}</h2>
                <button onClick={() => setShowSupport(false)} style={{ width: 32, height: 32, borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontSize: 20 }}>×</button>
              </div>

              {supporter ? (
                <div style={{ fontSize: 14.5, lineHeight: 1.6, color: 'var(--fg)' }}>
                  <p style={{ margin: '0 0 12px' }}>You’re a supporter — the bonus themes are unlocked in the reader’s <strong style={{ fontWeight: 600 }}>Aa</strong> menu. Thank you for keeping Lull calm, private, and free.</p>
                  {SUPPORT_LINKS.length > 0 && <p style={{ margin: 0, color: 'var(--fg-soft)', fontSize: 13.5 }}>Want to give again? The links are still below.</p>}
                </div>
              ) : (
                <p style={{ margin: '0 0 18px', fontSize: 14.5, lineHeight: 1.6, color: 'var(--fg)' }}>Lull is free and stays that way — no accounts, no tracking, your files never leave your device. If it’s earned you some quiet reading time, a small gift keeps it going.</p>
              )}

              {SUPPORT_LINKS.length > 0 ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, margin: '18px 0 6px' }}>
                  {SUPPORT_LINKS.map((l) => (
                    <a key={l.key} href={/^https?:\/\//.test(SUPPORT[l.key]) ? SUPPORT[l.key] : `https://${SUPPORT[l.key]}`} target="_blank" rel="noopener noreferrer" style={{ height: 44, padding: '0 18px', borderRadius: 999, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', fontSize: 14, fontWeight: 500, border: l.primary ? 'none' : '1px solid var(--border)', background: l.primary ? 'var(--fg)' : 'transparent', color: l.primary ? 'var(--bg)' : 'var(--fg)' }}>{l.label}</a>
                  ))}
                </div>
              ) : (
                <div style={{ padding: 14, background: 'var(--bg)', border: '1px dashed var(--border)', borderRadius: 12, fontSize: 13, color: 'var(--fg-soft)', lineHeight: 1.55, margin: '4px 0' }}>No donation links are set yet. Add your Buy Me a Coffee / Ko-fi / GitHub Sponsors links in <code style={{ fontFamily: 'ui-monospace,Menlo,monospace' }}>src/support.js</code> — see <strong style={{ color: 'var(--fg)', fontWeight: 600 }}>MONETIZATION.md</strong>.</div>
              )}

              <div style={{ marginTop: 20, paddingTop: 18, borderTop: '1px solid var(--border)' }}>
                <div style={{ fontSize: 12, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--fg-soft)', marginBottom: 10 }}>{supporter ? 'Unlocked perks' : 'Already supported? Unlock the extras'}</div>
                {supporter ? (
                  <div style={{ fontSize: 13.5, color: 'var(--fg-soft)' }}>{BONUS_THEMES.length} bonus reading themes — {BONUS_THEMES.map((t) => t[0].toUpperCase() + t.slice(1)).join(', ')}.</div>
                ) : (
                  <>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input value={supportCode} onChange={(e) => { setSupportCode(e.target.value); setCodeError(false); }} onKeyDown={(e) => { if (e.key === 'Enter') redeemCode(); }} placeholder="Supporter code" style={{ flex: 1, height: 42, padding: '0 14px', border: `1px solid ${codeError ? 'var(--accent)' : 'var(--border)'}`, borderRadius: 10, background: 'var(--bg)', color: 'var(--fg)', fontSize: 14, fontFamily: 'inherit' }} />
                      <button onClick={redeemCode} style={{ height: 42, padding: '0 18px', borderRadius: 10, border: 'none', background: 'var(--fg)', color: 'var(--bg)', cursor: 'pointer', fontSize: 14, fontWeight: 500 }}>Unlock</button>
                    </div>
                    <div style={{ marginTop: 8, fontSize: 12.5, color: codeError ? 'var(--accent)' : 'var(--fg-soft)', lineHeight: 1.5 }}>{codeError ? 'That code isn’t recognized.' : 'Unlocks ' + BONUS_THEMES.length + ' bonus themes. You’ll find your code on the thank-you page after giving.'}</div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ============ COLLECTIONS MODAL ============ */}
        {collModal && (
          <div onClick={() => setCollModal(null)} style={{ position: 'absolute', inset: 0, zIndex: 50, background: 'rgba(0,0,0,.28)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div onClick={(e) => e.stopPropagation()} className="mdr-scroll" style={{ width: '100%', maxWidth: 460, maxHeight: '86vh', overflowY: 'auto', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: 26, boxShadow: '0 20px 60px rgba(0,0,0,.25)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
                <h2 style={{ fontFamily: 'Newsreader,Georgia,serif', fontWeight: 600, fontSize: 21, margin: 0 }}>{collModal.postId ? 'Add to a collection' : 'Collections'}</h2>
                <button onClick={() => setCollModal(null)} style={{ width: 32, height: 32, borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--fg)', cursor: 'pointer', fontSize: 20 }}>×</button>
              </div>
              <form onSubmit={(e) => { e.preventDefault(); createCollection(newCollName, collModal.postId); }} style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
                <input value={newCollName} onChange={(e) => setNewCollName(e.target.value)} placeholder="New collection name" style={{ flex: 1, height: 42, padding: '0 14px', border: '1px solid var(--border)', borderRadius: 10, background: 'var(--bg)', color: 'var(--fg)', fontSize: 14, fontFamily: 'inherit' }} />
                <button type="submit" style={{ height: 42, padding: '0 18px', borderRadius: 10, border: 'none', background: 'var(--fg)', color: 'var(--bg)', cursor: 'pointer', fontSize: 14, fontWeight: 500 }}>Create</button>
              </form>
              {collections.length === 0 ? (
                <div style={{ fontSize: 14, color: 'var(--fg-soft)', padding: '8px 2px' }}>No collections yet. Create one above to organize your reading.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {collections.map((f) => {
                    const inIt = collModal.postId && f.items.includes(collModal.postId);
                    return (
                      <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 10, border: '1px solid var(--border)', background: inIt ? 'var(--bg)' : 'transparent' }}>
                        {collModal.postId && (
                          <button onClick={() => toggleMembership(collModal.postId, f.id)} title={inIt ? 'Remove from collection' : 'Add to collection'} style={{ width: 24, height: 24, flexShrink: 0, borderRadius: 6, cursor: 'pointer', border: `1px solid ${inIt ? 'var(--accent)' : 'var(--border)'}`, background: inIt ? 'var(--accent)' : 'var(--bg)', color: 'var(--surface)', fontSize: 14, lineHeight: 1 }}>{inIt ? '✓' : ''}</button>
                        )}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 14, color: 'var(--fg)' }}>📁 {f.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--fg-soft)' }}>{f.items.length} {f.items.length === 1 ? 'item' : 'items'}</div>
                        </div>
                        <button onClick={() => deleteCollection(f.id)} title="Delete collection" style={{ width: 28, height: 28, flexShrink: 0, borderRadius: 7, border: 'none', background: 'transparent', color: 'var(--fg-soft)', cursor: 'pointer', fontSize: 16 }}>×</button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
