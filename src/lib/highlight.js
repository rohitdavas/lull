// Text-offset–anchored highlighting. A highlight is stored as a character
// range { start, end } into the article's rendered text plus the quoted text.
// Because a given markdown file renders to identical HTML every time, these
// offsets are stable across reopens and progressive streaming.

// Character offset of (container, offset) within root, measured the same way
// Range.toString() concatenates text — so store and apply stay consistent.
export function rangeOffsets(root, range) {
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const pre = document.createRange();
  pre.setStart(root, 0);
  pre.setEnd(range.startContainer, range.startOffset);
  const start = pre.toString().length;
  const end = start + range.toString().length;
  return end > start ? { start, end } : null;
}

// Wrap [start, end) of root's text in <mark class="user-hl" data-hl="id">.
// A range spanning multiple text nodes yields multiple marks with the same id.
function wrapRange(root, start, end, id) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  let pos = 0;
  const spans = [];
  let n;
  while ((n = walker.nextNode())) {
    const len = n.nodeValue.length;
    const nodeStart = pos;
    const nodeEnd = pos + len;
    if (nodeEnd > start && nodeStart < end) {
      spans.push({ node: n, from: Math.max(0, start - nodeStart), to: Math.min(len, end - nodeStart) });
    }
    pos = nodeEnd;
    if (pos >= end) break;
  }
  for (const s of spans) {
    if (s.parentAlreadyMarked || (s.node.parentElement && s.node.parentElement.closest('mark.user-hl'))) continue;
    let target = s.node;
    if (s.from > 0) target = target.splitText(s.from);
    if (s.to - s.from < target.nodeValue.length) target.splitText(s.to - s.from);
    const mark = document.createElement('mark');
    mark.className = 'user-hl';
    mark.setAttribute('data-hl', id);
    target.parentNode.insertBefore(mark, target);
    mark.appendChild(target);
  }
}

export function applyHighlights(root, highlights) {
  for (const h of highlights) {
    try { wrapRange(root, h.start, h.end, h.id); } catch { /* ignore a bad range */ }
  }
}

export function unwrapHighlight(root, id) {
  root.querySelectorAll(`mark.user-hl[data-hl="${id}"]`).forEach((m) => {
    const parent = m.parentNode;
    while (m.firstChild) parent.insertBefore(m.firstChild, m);
    parent.removeChild(m);
    parent.normalize();
  });
}

// Bake highlights into markdown as ==…== so the downloaded file shows them when
// reopened. Best-effort: wraps the first verbatim occurrence of each quote in
// the source (works for prose; a selection crossing inline markup may not match).
export function exportWithHighlights(md, highlights) {
  let out = md;
  for (const h of highlights) {
    const t = (h.text || '').trim();
    if (!t || out.includes('==' + t + '==')) continue;
    const idx = out.indexOf(t);
    if (idx >= 0) out = out.slice(0, idx) + '==' + t + '==' + out.slice(idx + t.length);
  }
  return out;
}
