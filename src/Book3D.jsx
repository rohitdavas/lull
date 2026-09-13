// A book rendered as a real CSS 3D cuboid — cover, spine, page block — with
// thickness driven by the asset's page estimate and a ribbon bookmark whose
// depth tracks reading progress. No WebGL: pure transforms, cheap and tiny.

import { useRef, useState } from 'react';

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function dims(asset, size) {
  const H = size;
  const W = Math.round(size * 0.66);
  const pages = (asset && asset.pages) || 120;
  const D = Math.round(H * clamp(0.12 + pages / 1400, 0.12, 0.42));
  const hsl = asset && asset.hsl;
  const spine = hsl ? `hsl(${Math.round(hsl.h)} ${Math.round(clamp(hsl.s, 0.3, 0.5) * 100)}% 30%)` : '#5b4a36';
  // Back cover = the cover's accent colour (vivid, mid-toned).
  const accent = hsl ? `hsl(${Math.round(hsl.h)} ${Math.round(clamp(hsl.s, 0.4, 0.72) * 100)}% 46%)` : '#7d6142';
  return { H, W, D, spine, accent };
}

export function Book3D({ asset, title, size = 120, rx = 6, ry = -32, bookmark = null }) {
  const { H, W, D, spine, accent } = dims(asset, size);
  const vars = { width: W, height: H, '--w': W + 'px', '--h': H + 'px', '--d': D + 'px', '--spine': spine, '--accentc': accent };
  const p = bookmark == null ? null : clamp(bookmark, 0.02, 0.98);
  const thumb = asset && asset.thumb;
  return (
    <div className="book3d-stage" style={vars}>
      <div className="book3d" style={{ transform: `rotateX(${rx}deg) rotateY(${ry}deg)` }}>
        <div className="book3d__face book3d__face--front">
          {thumb ? <img src={thumb} alt="" draggable="false" /> : null}
        </div>
        <div className="book3d__face book3d__face--back" />
        <div className="book3d__face book3d__face--spine">
          {thumb ? <img className="book3d__spine-img" src={thumb} alt="" draggable="false" /> : null}
          {D >= 22 ? <span className="book3d__spine-txt">{title}</span> : null}
        </div>
        <div className="book3d__face book3d__face--fore" />
        <div className="book3d__face book3d__face--top" />
        <div className="book3d__face book3d__face--bottom" />
        {p != null && (
          <div className="book3d__ribbon" style={{ transform: `translateX(-50%) translateZ(calc(var(--d)/2 - var(--d) * ${p}))` }} />
        )}
      </div>
    </div>
  );
}

// A book seen spine-out, as it sits on a real shelf: a thin bar whose width is
// the book's thickness (from the page estimate), with the title running down it.
export function BookSpine({ asset, title, height = 116 }) {
  const pages = (asset && asset.pages) || 120;
  const width = Math.round(clamp(24 + pages / 24, 26, 52));
  const hsl = asset && asset.hsl;
  const spine = hsl ? `hsl(${Math.round(hsl.h)} ${Math.round(clamp(hsl.s, 0.3, 0.5) * 100)}% 30%)` : '#5b4a36';
  // Size the title to its length — big for short titles, down to a readable
  // floor for long ones, which then truncate rather than overflow the width.
  const fontSize = Math.round(clamp(170 / Math.max(6, (title || '').length), 9, 15));
  return (
    <div className="spine" style={{ width, height, '--spine': spine }}>
      {asset && asset.thumb ? <img className="spine__img" src={asset.thumb} alt="" draggable="false" /> : null}
      <span className="spine__txt" style={{ fontSize }}>{title}</span>
    </div>
  );
}

// View-only overlay: a big book you can drag to spin. Reading starts elsewhere.
export function Book3DViewer({ post, asset, pct, onClose }) {
  const [rx, setRx] = useState(12);
  const [ry, setRy] = useState(-38);
  const drag = useRef(null);
  const size = typeof window !== 'undefined' && window.innerWidth < 480 ? 250 : 320;

  const onDown = (e) => {
    drag.current = { x: e.clientX, y: e.clientY, rx, ry };
    e.currentTarget.setPointerCapture && e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    setRy(d.ry + (e.clientX - d.x) * 0.5);
    setRx(clamp(d.rx - (e.clientY - d.y) * 0.4, -78, 78));
  };
  const onUp = () => { drag.current = null; };

  return (
    <div className="book3d-viewer" onClick={onClose}>
      <button className="book3d-viewer__close" onClick={onClose} aria-label="Close">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
      <div
        className="book3d-viewer__pit"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <Book3D asset={asset} title={post.title} size={size} rx={rx} ry={ry} bookmark={pct} />
        <div className="book3d-viewer__shadow" />
      </div>
      <div className="book3d-viewer__caption" onClick={(e) => e.stopPropagation()}>
        <div className="book3d-viewer__title">{post.title}</div>
        {post.author ? <div className="book3d-viewer__author">{post.author}</div> : null}
        <div className="book3d-viewer__hint">Drag to turn · {pct >= 0.985 ? 'Finished' : pct > 0.01 ? Math.round(pct * 100) + '% read' : 'Not started'}</div>
      </div>
    </div>
  );
}
