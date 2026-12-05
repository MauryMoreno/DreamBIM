// The first chapter: the four modes in about two minutes, written for Snowdon Towers (the example the web demo
// opens for it) but valid on any model. In each mode the user does one thing they can see, not only reads.
import { modeIs, OPEN_MODEL, pressed, type TourChapter } from './shared';

export const QUICK_ID = 'quick';

export const QUICK: TourChapter = {
  id: QUICK_ID,
  title: 'The four modes in 2 minutes',
  summary: 'One building seen four ways: what it is, what it is made of, what it costs and how it gets built.',
  steps: [
    OPEN_MODEL,
    {
      // the app reopens in the mode it was left in: the tour starts from Model
      id: 'quick-to-model',
      title: 'Start in Model',
      text: ['The tour starts from the first mode, Model.'],
      target: '.tb-mode-list',
      prefer: 'bottom',
      task: { hint: 'Switch to Model (Ctrl+1).', until: modeIs('Model') },
      when: () => !modeIs('Model')(),
    },
    {
      id: 'quick-model',
      title: 'One model, four modes',
      text: [
        'These four tabs are four ways of working on the same building. You are in Model: what the building is, element by element.',
        'Drag in the view to orbit and use the wheel to zoom. Click any element to see its properties.',
      ],
      target: '.tb-mode-list',
      prefer: 'bottom',
    },
    {
      id: 'quick-materials',
      title: 'Materials',
      text: ['Materials says what each element is made of.'],
      target: '.tb-mode-list',
      prefer: 'bottom',
      task: { hint: 'Switch to Materials (Ctrl+2).', until: modeIs('Materials') },
    },
    {
      id: 'quick-usage',
      title: 'What it is made of',
      text: ['Concrete, steel, rebar… Each row adds up the elements, the area and the volume of one material. Click one and its elements are selected in the view.'],
      target: '.mat-usage',
      prefer: 'top',
      task: { hint: 'Click a material in the Usage table.', click: '.mat-usage-row' },
    },
    {
      id: 'quick-costs',
      title: 'Costs',
      text: ['Costs turns the model into a budget.'],
      target: '.tb-mode-list',
      prefer: 'bottom',
      task: { hint: 'Switch to Costs (Ctrl+3).', until: modeIs('Costs') },
    },
    {
      id: 'quick-boq',
      title: 'The bill of quantities',
      text: [
        'Every line is measured from the model and priced: quantity × unit price. The colors in the view are those lines.',
        'Click a line and its elements are selected in 3D.',
      ],
      target: '.cost-boq',
      prefer: 'top',
      task: { hint: 'Click a line of the bill of quantities.', click: '.cost-row' },
    },
    {
      id: 'quick-schedule',
      title: 'Schedule',
      text: ['Schedule plans how the building goes up: tasks on a calendar, each one linked to its elements.'],
      target: '.tb-mode-list',
      prefer: 'bottom',
      task: { hint: 'Switch to Schedule (Ctrl+4).', until: modeIs('Schedule') },
    },
    {
      id: 'quick-play',
      title: 'Watch it get built',
      text: ['The view shows the building on the date of the bar. On the right, the curve of the money spent over time, taken from the budget.'],
      target: '.sch-play',
      prefer: 'top',
      task: { hint: 'Press Play.', until: pressed('.sch-play') },
    },
    {
      id: 'quick-end',
      title: 'Four layers, one building',
      text: [
        'The budget and the schedule are files of their own that sit on top of the model: the original is never rewritten.',
        'That is the whole idea. The other chapters show each part in detail, and Help (F1) brings them back anytime.',
      ],
      target: '.tb-mode-list',
      prefer: 'bottom',
    },
  ],
};
