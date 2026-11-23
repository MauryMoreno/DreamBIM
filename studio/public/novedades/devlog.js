// Markdown renderer for the dev log (/novedades): tiny and dependency-free, the page must not load the Vite app.
// This file is also the page script (the app's CSP forbids inline scripts): at the bottom it fills #log when it runs in the browser.

const TAG_CLASS = { open: 'tag-open', investigating: 'tag-investigating', fixed: 'tag-fixed' };

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Inline Markdown over already-escaped text: links (only http(s) and absolute paths), **bold** and `code`. */
function inline(s) {
  return s
    .replace(/\[([^\]]+)\]\(([^)\s]*)\)/g, (m, text, url) => (/^(?:https?:\/\/|\/)/.test(url) ? `<a href="${url}">${text}</a>` : m))
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function escInline(s) {
  return inline(esc(s));
}

/**
 * Render the dev log Markdown as an HTML string: `#`..`###` headings, `-` lists (an item starting with
 * `[open]`, `[investigating]` or `[fixed]` gets a status pill), paragraphs, `**bold**`, `code` and links.
 * Everything is HTML-escaped; `<!-- ... -->` is an author note and is dropped.
 * @param {string} md
 * @returns {string}
 */
export function renderDevlog(md) {
  const src = md.replace(/<!--[\s\S]*?-->/g, '');
  const out = [];
  let para = [];
  let list = null;
  const flushPara = () => {
    if (para.length) {
      out.push(`<p>${escInline(para.join(' '))}</p>`);
      para = [];
    }
  };
  const flushList = () => {
    if (list) {
      out.push(`<ul>${list.join('')}</ul>`);
      list = null;
    }
  };
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      flushPara();
      flushList();
      continue;
    }
    const h = /^(#{1,3}) (.*)$/.exec(line);
    if (h) {
      flushPara();
      flushList();
      const n = h[1].length;
      out.push(`<h${n}>${escInline(h[2])}</h${n}>`);
      continue;
    }
    const li = /^- (.*)$/.exec(line);
    if (li) {
      flushPara();
      if (!list) list = [];
      const tag = /^\[(open|investigating|fixed)\] (.*)$/.exec(li[1]);
      list.push(tag ? `<li><span class="tag ${TAG_CLASS[tag[1]]}">${tag[1]}</span> ${escInline(tag[2])}</li>` : `<li>${escInline(li[1])}</li>`);
      continue;
    }
    flushList();
    para.push(line);
  }
  flushPara();
  flushList();
  return out.join('');
}

// The page: index.html loads this module and only provides <main id="log">. The URL is absolute because the
// deploy also serves the page under the extensionless key /novedades, where a relative one would resolve elsewhere.
const log = typeof document !== 'undefined' && document.getElementById('log');
if (log) {
  fetch('/novedades/novedades.md', { cache: 'no-cache' })
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.text();
    })
    .then((md) => {
      log.innerHTML = renderDevlog(md);
    })
    .catch(() => {
      log.innerHTML = '<p>The notes could not be loaded right now. <a href="/">Open the demo</a></p>';
    });
}
