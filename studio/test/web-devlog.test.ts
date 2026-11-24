import { describe, expect, it } from 'vitest';
import { renderDevlog } from '../public/devlog/devlog.js';

describe('renderDevlog', () => {
  it('headings', () => {
    expect(renderDevlog('## Recent changes')).toContain('<h2>Recent changes</h2>');
  });

  it('lists', () => {
    expect(renderDevlog('- one\n- two')).toBe('<ul><li>one</li><li>two</li></ul>');
  });

  it('status tags become pills', () => {
    expect(renderDevlog('- [open] Edges flicker')).toContain('<span class="tag tag-open">open</span> Edges flicker');
    expect(renderDevlog('- [investigating] Edges flicker')).toContain('<span class="tag tag-investigating">investigating</span> Edges flicker');
    expect(renderDevlog('- [fixed] Edges flicker')).toContain('<span class="tag tag-fixed">fixed</span> Edges flicker');
  });

  it('an unknown tag stays literal text with no pill', () => {
    const html = renderDevlog('- [wip] x');
    expect(html).toContain('[wip] x');
    expect(html).not.toContain('class="tag');
  });

  it('markup characters are shown as text, never as HTML', () => {
    const html = renderDevlog('IFC4 <-> IFCx & <b>');
    expect(html).toContain('IFC4 &lt;-&gt; IFCx &amp; &lt;b&gt;');
    expect(html).not.toContain('<b>');
  });

  it('http(s) links become anchors', () => {
    expect(renderDevlog('[repo](https://github.com/x)')).toContain('<a href="https://github.com/x">repo</a>');
  });

  it('a javascript: URL renders as plain text', () => {
    const html = renderDevlog('[x](javascript:alert(1))');
    expect(html).not.toContain('<a');
    expect(html).not.toContain('href="javascript');
  });

  it('bold and code', () => {
    const html = renderDevlog('a **b** `c`');
    expect(html).toContain('<strong>b</strong>');
    expect(html).toContain('<code>c</code>');
  });

  it('HTML comments are author notes and are dropped before escaping', () => {
    expect(renderDevlog('<!-- x -->\nhi')).not.toContain('x');
  });
});

describe('renderDevlog: the pitch above the log', () => {
  it('# and ## open a section that the next one closes; ### stays inside', () => {
    expect(renderDevlog('# Why\nhi\n## Log\n### Day\nok')).toBe(
      '<section class="sec sec-h1"><h1>Why</h1><p>hi</p></section>' +
        '<section class="sec sec-h2"><h2>Log</h2><h3>Day</h3><p>ok</p></section>',
    );
  });

  it('a paragraph with one image becomes a figure with its caption', () => {
    expect(renderDevlog('![The app](/og.png)')).toBe('<figure><img src="/og.png" alt="The app" loading="lazy"><figcaption>The app</figcaption></figure>');
  });

  it('a paragraph with several images becomes a gallery', () => {
    const html = renderDevlog('![A](/a.png)\n![B](/b.png)');
    expect(html).toMatch(/^<div class="gallery"><figure><img src="\/a.png"[^>]*><figcaption>A<\/figcaption><\/figure><figure>.*B<\/figcaption><\/figure><\/div>$/);
  });

  it('an image with a javascript: URL is not rendered as an image', () => {
    expect(renderDevlog('![x](javascript:alert(1))')).not.toContain('<img');
  });

  it('numbered items become steps', () => {
    expect(renderDevlog('1. a\n2. b')).toBe('<ol class="steps"><li>a</li><li>b</li></ol>');
  });

  it('a list whose items all start in bold becomes feature cards', () => {
    expect(renderDevlog('- **Open.** IFCx\n- **Layers.** never rewrites')).toBe(
      '<ul class="features"><li><strong>Open.</strong> IFCx</li><li><strong>Layers.</strong> never rewrites</li></ul>',
    );
    expect(renderDevlog('- **Open.** IFCx\n- plain')).toContain('<ul>');
  });

  it('a paragraph made only of links becomes a row of buttons', () => {
    expect(renderDevlog('[Try the demo](/) [GitHub](https://github.com/x)')).toBe(
      '<p class="actions"><a href="/">Try the demo</a> <a href="https://github.com/x">GitHub</a></p>',
    );
  });

  it('--- is a divider', () => {
    expect(renderDevlog('a\n\n---\n\nb')).toBe('<p>a</p><hr><p>b</p>');
  });

  it('--- closes the open section, so the pitch ends before it', () => {
    expect(renderDevlog('## About\nx\n---\n# Log')).toBe(
      '<section class="sec sec-h2"><h2>About</h2><p>x</p></section><hr><section class="sec sec-h1"><h1>Log</h1></section>',
    );
  });
});
