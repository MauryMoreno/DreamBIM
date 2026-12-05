import { afterEach, describe, expect, it, vi } from 'vitest';
import { importWarning, notFoundWarning } from '../src/composer/stack';
import { mountDiagnosticsPanel, type DiagnosticsPanel } from '../src/workspace/diagnostics-panel';
import { mountStatusBar } from '../src/workspace/statusbar';
import { toast } from '../src/shell/toast';

let panel: DiagnosticsPanel | null = null;
afterEach(() => {
  panel?.dispose();
  panel = null;
  document.body.replaceChildren();
});

function mount() {
  const status = document.createElement('div');
  document.body.append(status);
  mountStatusBar(status);
  const copy = vi.fn();
  panel = mountDiagnosticsPanel(status, { copy }, status.querySelector('.ws-status-level'));
  const button = status.querySelector<HTMLButtonElement>('.ws-status-diag')!;
  const dialog = document.querySelector<HTMLElement>('.diag-panel')!;
  return { status, panel, button, dialog, copy };
}

describe('Diagnostics panel', () => {
  it('the counter is hidden while the model loads clean', () => {
    const { panel, button } = mount();
    panel.setModel('m.ifcx', []);
    expect(button.hidden).toBe(true);
    panel.open();
    expect(panel.isOpen).toBe(false);
  });

  it('it counts the warnings, sits before the level and marks errors', () => {
    const { status, panel, button } = mount();
    panel.setModel('m.ifcx', [importWarning('a.ifcx'), 'Unknown node "q"'], 2);
    expect(button.hidden).toBe(false);
    expect(button.textContent).toBe('3');
    expect(button.classList.contains('has-errors')).toBe(true);
    expect(button.nextElementSibling).toBe(status.querySelector('.ws-status-level'));
  });

  it('opens with the groups, errors first and open; Esc closes it', () => {
    const { panel, button, dialog } = mount();
    panel.setModel('m.ifcx', ['Unknown node "<b>q</b>"', importWarning('a.ifcx')]);
    button.click();
    expect(panel.isOpen).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const groups = [...dialog.querySelectorAll<HTMLDetailsElement>('.diag-group')];
    expect(groups.map((g) => g.querySelector('.diag-group-title')?.textContent)).toEqual(['Imports', 'References']);
    expect(groups[0].open).toBe(true);
    // the lines are text, not markup
    expect(groups[1].querySelector('.diag-item')?.textContent).toBe('Unknown node "<b>q</b>"');
    expect(groups[1].querySelector('b')).toBeNull();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(panel.isOpen).toBe(false);
  });

  it('added warnings survive a recompose but not a new model', () => {
    const { panel } = mount();
    panel.setModel('m.ifcx', []);
    panel.add('conversion', ['IfcWallStandardCase converted as IfcWall']);
    panel.updateModel([notFoundWarning('./a.ifcx')]);
    expect(panel.groups().map((g) => g.category)).toEqual(['links', 'conversion']);
    panel.setModel('n.ifcx', []);
    expect(panel.groups()).toEqual([]);
  });

  it('Copy report hands over every line', () => {
    const { panel, dialog, copy } = mount();
    panel.setModel('m.ifcx', ['Unknown node "q"']);
    panel.open();
    dialog.querySelector<HTMLButtonElement>('.diag-btn')!.click();
    expect(copy).toHaveBeenCalledWith('m.ifcx: 1 warning\n\n[warning] References (1)\n  - Unknown node "q"');
  });
});

describe('toast with an action', () => {
  it('the button runs the action and removes the notice', () => {
    const run = vi.fn();
    toast('m.ifcx loaded with 1 warning', 'info', { label: 'View', run });
    const b = document.querySelector<HTMLButtonElement>('.toast-action')!;
    expect(b.textContent).toBe('View');
    b.click();
    expect(run).toHaveBeenCalledOnce();
    expect(document.querySelector('.toast')).toBeNull();
  });
});
