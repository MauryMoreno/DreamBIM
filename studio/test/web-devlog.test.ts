import { describe, expect, it } from 'vitest';
import { renderDevlog } from '../public/novedades/devlog.js';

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
