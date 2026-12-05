// What several chapters of the tour share: checks over the DOM of the app and the step that opens a model.
import type { TourStep } from './engine';

export interface TourChapter {
  id: string;
  title: string;
  /** One line for the chapter list. */
  summary: string;
  steps: TourStep[];
}

export const inWorkspace = (): boolean => document.body.dataset.screen === 'workspace';
export const modeIs = (label: string) => (): boolean => document.querySelector('.tb-mode.active')?.textContent?.trim() === label;
export const pressed = (selector: string) => (): boolean => document.querySelector(selector)?.getAttribute('aria-pressed') === 'true';

/** Chapters about the workspace start here when no model is open yet. */
export const OPEN_MODEL: TourStep = {
  id: 'open-model',
  title: 'Open a model',
  text: ['The rest of the tour happens inside a model. Pick an example or a recent model, or use Open… to choose an .ifcx file.'],
  target: ['.home-examples .recent-card', '.home-recents .recent-card:not(.missing)', '.home-side .home-action'],
  prefer: 'right',
  task: { hint: 'Open a model from Home.', until: inWorkspace },
  when: () => !inWorkspace(),
};
