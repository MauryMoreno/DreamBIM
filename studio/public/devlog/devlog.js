// Markdown renderer for the dev log (/devlog): tiny and dependency-free, the page must not load the Vite app.
// This file is also the page script (the app's CSP forbids inline scripts): at the bottom it fills #log when it runs in the browser.

const TAG_CLASS = { open: 'tag-open', investigating: 'tag-investigating', fixed: 'tag-fixed' };
const SAFE_URL = /^(?:https?:\/\/|\/)/;
const IMAGE = /!\[([^\]]*)\]\(([^)\s]*)\)/g;
const IMAGES_ONLY = /^(?:\s*!\[[^\]]*\]\([^)\s]*\))+\s*$/;
const LINKS_ONLY = /^(?:\s*\[[^\]]+\]\([^)\s]*\))+\s*$/;

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Inline Markdown over already-escaped text: links (only http(s) and absolute paths), **bold** and `code`. */
function inline(s) {
  return s
    .replace(/\[([^\]]+)\]\(([^)\s]*)\)/g, (m, text, url) => (SAFE_URL.test(url) ? `<a href="${url}">${text}</a>` : m))
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function escInline(s) {
  return inline(esc(s));
}

/** A paragraph: one image is a figure, several a gallery, only links a row of buttons, anything else text. */
function paragraph(text) {
  if (IMAGES_ONLY.test(text)) {
    const imgs = [...text.matchAll(IMAGE)].map(([, alt, url]) => ({ alt, url }));
    if (imgs.every((i) => SAFE_URL.test(i.url))) {
      const figs = imgs.map((i) => `<figure><img src="${esc(i.url)}" alt="${esc(i.alt)}" loading="lazy"><figcaption>${escInline(i.alt)}</figcaption></figure>`);
      return figs.length === 1 ? figs[0] : `<div class="gallery">${figs.join('')}</div>`;
    }
  }
  if (LINKS_ONLY.test(text) && [...text.matchAll(/\]\(([^)\s]*)\)/g)].every((m) => SAFE_URL.test(m[1]))) {
    return `<p class="actions">${escInline(text.trim())}</p>`;
  }
  return `<p>${escInline(text)}</p>`;
}

function listItem(text) {
  const tag = /^\[(open|investigating|fixed)\] (.*)$/.exec(text);
  return tag ? `<li><span class="tag ${TAG_CLASS[tag[1]]}">${tag[1]}</span> ${escInline(tag[2])}</li>` : `<li>${escInline(text)}</li>`;
}

/**
 * Render the dev log Markdown as an HTML string. `#` and `##` open a <section class="sec sec-h1|sec-h2"> that runs
 * to the next one; `###` headings stay inside. `-` lists (an item starting with `[open]`, `[investigating]` or
 * `[fixed]` gets a status pill; when every item starts in **bold** the list gets class "features"), `1.` steps,
 * `---` dividers (closing the open section), paragraphs (only images: figure or gallery; only links: row of buttons), `**bold**`, `code`
 * and links. Everything is HTML-escaped; `<!-- ... -->` is an author note and is dropped.
 * @param {string} md
 * @returns {string}
 */
export function renderDevlog(md) {
  const src = md.replace(/<!--[\s\S]*?-->/g, '');
  const out = [];
  let para = [];
  let list = null; // { ordered: boolean, items: string[] }
  let inSection = false;
  const flushPara = () => {
    if (para.length) {
      out.push(paragraph(para.join(' ')));
      para = [];
    }
  };
  const flushList = () => {
    if (!list) return;
    const lis = list.items.map(listItem).join('');
    if (list.ordered) out.push(`<ol class="steps">${lis}</ol>`);
    else out.push(list.items.every((t) => t.startsWith('**')) ? `<ul class="features">${lis}</ul>` : `<ul>${lis}</ul>`);
    list = null;
  };
  const flush = () => {
    flushPara();
    flushList();
  };
  const addItem = (ordered, text) => {
    flushPara();
    if (list && list.ordered !== ordered) flushList();
    if (!list) list = { ordered, items: [] };
    list.items.push(text);
  };
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    if (line === '---') {
      flush();
      if (inSection) out.push('</section>');
      inSection = false;
      out.push('<hr>');
      continue;
    }
    const h = /^(#{1,3}) (.*)$/.exec(line);
    if (h) {
      flush();
      const n = h[1].length;
      if (n < 3) {
        if (inSection) out.push('</section>');
        out.push(`<section class="sec sec-h${n}">`);
        inSection = true;
      }
      out.push(`<h${n}>${escInline(h[2])}</h${n}>`);
      continue;
    }
    const li = /^- (.*)$/.exec(line);
    if (li) {
      addItem(false, li[1]);
      continue;
    }
    const step = /^\d+\. (.*)$/.exec(line);
    if (step) {
      addItem(true, step[1]);
      continue;
    }
    flushList();
    para.push(line);
  }
  flush();
  if (inSection) out.push('</section>');
  return out.join('');
}

// The page: index.html loads this module and only provides <main id="log">. The URL is absolute because the
// deploy also serves the page under the extensionless key /devlog, where a relative one would resolve elsewhere.
const log = typeof document !== 'undefined' && document.getElementById('log');
if (log) {
  fetch('/devlog/devlog.md', { cache: 'no-cache' })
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
