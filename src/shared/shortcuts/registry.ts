export interface Shortcut {
  /** "mod" is Ctrl on Windows and Linux, Cmd on macOS. A space separates keys pressed in turn. */
  keys: string;
  label: string;
  group: 'General' | 'Go to' | 'Tables' | 'Knowledge graph' | 'Mindmap' | 'Exploring' | 'Practice';
  /** Only Tech has what it is for. The same goes for the whole group "Practice". */
  isAboutPractice?: true;
}

/** Every keyboard shortcut in the app. The help dialog lists this object. */
export const SHORTCUTS = {
  search: { keys: 'mod+k', label: 'Search and commands', group: 'General' },
  searchEverything: {
    keys: 'mod+shift+backspace',
    label: 'Clear the search filters',
    group: 'General',
  },
  help: { keys: 'shift+?', label: 'Keyboard shortcuts', group: 'General' },
  newConcept: { keys: 'c', label: 'New concept', group: 'General' },
  newQuestion: { keys: 'q', label: 'New question', group: 'General', isAboutPractice: true },
  save: { keys: 'mod+s', label: 'Save now', group: 'General' },
  undo: { keys: 'mod+z', label: 'Undo', group: 'General' },
  redo: { keys: 'mod+shift+z', label: 'Redo', group: 'General' },
  toggleSidebar: { keys: 'mod+\\', label: 'Toggle sidebar', group: 'General' },
  onlySection: { keys: 'mod+.', label: 'Only this section', group: 'General' },
  closePanel: { keys: 'escape', label: 'Close panel or selection', group: 'General' },
  previousItem: { keys: 'alt+arrowup', label: 'Previous item in panel', group: 'General' },
  nextItem: { keys: 'alt+arrowdown', label: 'Next item in panel', group: 'General' },
  pageBack: { keys: 'alt+arrowleft', label: 'Back to the place before', group: 'General' },
  pageForward: { keys: 'alt+arrowright', label: 'Forward again', group: 'General' },
  expandPanel: { keys: 'mod+shift+e', label: 'Open panel as full page', group: 'General' },
  addNote: {
    keys: 'mod+alt+m',
    label: 'Note on the selected words',
    group: 'General',
  },
  startWith: { keys: 'tab', label: 'Choose a template in an empty text', group: 'General' },
  editOption: { keys: 'f2', label: 'Edit an entry in its list', group: 'General' },

  goSettings: { keys: 'g s', label: 'Settings', group: 'Go to' },
  switchWorkspace: { keys: 'g d', label: 'The other workspace', group: 'Go to' },
  goRender: { keys: 'g v', label: 'Render, or back from it', group: 'Go to' },

  tableFilter: { keys: '/', label: 'Focus the filter', group: 'Tables' },
  tableEnter: { keys: 'arrowdown', label: 'Go to the rows', group: 'Tables' },
  tableViews: { keys: 'v', label: 'Switch table view', group: 'Tables' },
  tableOpen: { keys: 'enter', label: 'Open row', group: 'Tables' },
  tableRename: { keys: 'f2', label: 'Edit name', group: 'Tables' },
  tableSelect: { keys: 'x', label: 'Select row', group: 'Tables' },
  tableStatus: { keys: 's', label: 'Set status', group: 'Tables' },
  tablePriority: { keys: 'p', label: 'Set priority', group: 'Tables' },
  tableTopics: { keys: 't', label: 'Set topics', group: 'Tables' },
  tableType: { keys: 'y', label: 'Set type', group: 'Tables' },
  tableFields: { keys: 'f', label: 'Change one of my fields', group: 'Tables' },

  // What the canvases themselves do with a key (`press` in `GraphEditor.tsx` and `MindmapEditor.tsx`). These are for the help, without what every program has.
  graphAdd: { keys: 'n', label: 'New node', group: 'Knowledge graph' },
  graphAddConnected: {
    keys: 'tab',
    label: 'New node, connected with this one',
    group: 'Knowledge graph',
  },
  graphEdit: { keys: 'enter', label: 'Edit its words', group: 'Knowledge graph' },
  graphConcept: { keys: 'c', label: 'Make it a concept', group: 'Knowledge graph' },
  graphPoint: { keys: '@', label: 'Point to a concept', group: 'Knowledge graph' },
  graphNote: { keys: 'm', label: 'Note', group: 'Knowledge graph' },
  graphOpen: { keys: 'o', label: 'Open its page', group: 'Knowledge graph' },
  graphFrame: { keys: 'f', label: 'New frame', group: 'Knowledge graph' },
  graphFind: { keys: 'mod+f', label: 'Find', group: 'Knowledge graph' },
  graphFit: { keys: 'shift+1', label: 'Fit to screen', group: 'Knowledge graph' },
  graphHand: { keys: 'h', label: 'Drag moves the canvas', group: 'Knowledge graph' },
  graphSelect: { keys: 'v', label: 'Drag selects', group: 'Knowledge graph' },

  mapChild: { keys: 'tab', label: 'New branch below this one', group: 'Mindmap' },
  mapSibling: { keys: 'enter', label: 'New branch beside it', group: 'Mindmap' },
  mapEdit: { keys: 'f2', label: 'Edit its words', group: 'Mindmap' },
  mapFold: { keys: 'space', label: 'Fold or unfold it', group: 'Mindmap' },
  mapPoint: { keys: '@', label: 'Point to a concept', group: 'Mindmap' },
  mapNote: { keys: 'alt+n', label: 'Note', group: 'Mindmap' },

  explore: { keys: 'e', label: 'Explore from this concept', group: 'Exploring' },
  exploreResult: { keys: 'alt+enter', label: 'Explore the result of a search', group: 'Exploring' },
  exploreLine: {
    keys: 'r',
    label: 'Draw a line to another concept',
    group: 'Exploring',
  },
  exploreHide: { keys: 'delete', label: 'Hide it here', group: 'Exploring' },

  reveal: { keys: 'space', label: 'Show the answer', group: 'Practice' },
  rateResult: { keys: '1 … 3', label: 'No, Partly, Good', group: 'Practice' },
  leaveMissed: { keys: 'escape', label: 'Leave “Missed”, to rate with 1, 2, 3', group: 'Practice' },
  back: { keys: 'arrowleft', label: 'Back to the one before', group: 'Practice' },
} as const satisfies Record<string, Shortcut>;

const isMac = typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac');

const KEY_LABELS: Record<string, string> = {
  mod: isMac ? '⌘' : 'Ctrl',
  shift: 'Shift',
  alt: isMac ? '⌥' : 'Alt',
  escape: 'Esc',
  enter: 'Enter',
  tab: 'Tab',
  delete: 'Del',
  backspace: 'Backspace',
  space: 'Space',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
};

/** "mod+shift+z" becomes "Ctrl Shift Z". */
export const formatShortcut = (keys: string): string =>
  keys
    .replace('shift+?', '?')
    .split(/[+ ]/)
    .map((key) => KEY_LABELS[key] ?? (/^(.|f\d+)$/.test(key) ? key.toUpperCase() : key))
    .join(' ');
