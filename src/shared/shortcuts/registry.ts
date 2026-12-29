export interface Shortcut {
  /** "mod" is Ctrl on Windows and Linux, Cmd on macOS. A space separates keys pressed in turn. */
  keys: string;
  label: string;
  group: 'General' | 'Go to' | 'Tables' | 'Boards' | 'Practice';
}

/** Every keyboard shortcut in the app. The help dialog lists this object. */
export const SHORTCUTS = {
  search: { keys: 'mod+k', label: 'Search and commands', group: 'General' },
  help: { keys: 'shift+?', label: 'Keyboard shortcuts', group: 'General' },
  newConcept: { keys: 'c', label: 'New concept', group: 'General' },
  newQuestion: { keys: 'q', label: 'New question', group: 'General' },
  save: { keys: 'mod+s', label: 'Save now', group: 'General' },
  undo: { keys: 'mod+z', label: 'Undo', group: 'General' },
  redo: { keys: 'mod+shift+z', label: 'Redo', group: 'General' },
  toggleSidebar: { keys: 'mod+\\', label: 'Toggle sidebar', group: 'General' },
  closePanel: { keys: 'escape', label: 'Close panel or selection', group: 'General' },
  previousItem: { keys: 'alt+arrowup', label: 'Previous item in panel', group: 'General' },
  nextItem: { keys: 'alt+arrowdown', label: 'Next item in panel', group: 'General' },
  expandPanel: { keys: 'mod+shift+e', label: 'Open panel as full page', group: 'General' },
  startWith: { keys: 'tab', label: 'Choose a template in an empty text', group: 'General' },
  editOption: { keys: 'f2', label: 'Edit a topic or view in its list', group: 'General' },

  goKnowledge: { keys: 'g k', label: 'Knowledge', group: 'Go to' },
  goQuestions: { keys: 'g q', label: 'Questions', group: 'Go to' },
  goBoards: { keys: 'g b', label: 'Boards', group: 'Go to' },
  goRevision: { keys: 'g r', label: 'Revision', group: 'Go to' },
  goSettings: { keys: 'g s', label: 'Settings', group: 'Go to' },

  tableFilter: { keys: '/', label: 'Focus the filter', group: 'Tables' },
  tableEnter: { keys: 'arrowdown', label: 'Go to the rows', group: 'Tables' },
  tableViews: { keys: 'v', label: 'Switch view', group: 'Tables' },
  tableOpen: { keys: 'enter', label: 'Open row', group: 'Tables' },
  tableRename: { keys: 'f2', label: 'Edit title', group: 'Tables' },
  tableSelect: { keys: 'x', label: 'Select row', group: 'Tables' },
  tableStatus: { keys: 's', label: 'Set status', group: 'Tables' },
  tablePriority: { keys: 'p', label: 'Set priority', group: 'Tables' },
  tableTopics: { keys: 't', label: 'Set topics', group: 'Tables' },
  tableSubpages: { keys: 'a', label: 'Add to pages', group: 'Tables' },
  tableConfidence: { keys: 'r', label: 'Set confidence (questions)', group: 'Tables' },

  boardAdd: { keys: 'n', label: 'Add concept', group: 'Boards' },
  boardFrame: { keys: 'shift+f', label: 'Add frame, around what is selected', group: 'Boards' },
  boardFind: { keys: 'mod+f', label: 'Find on board', group: 'Boards' },
  boardFit: { keys: 'shift+1', label: 'Fit to screen', group: 'Boards' },
  boardSelectAll: { keys: 'mod+a', label: 'Select all', group: 'Boards' },
  boardCopy: { keys: 'mod+c', label: 'Copy selected concepts', group: 'Boards' },
  boardPaste: { keys: 'mod+v', label: 'Paste them on this board', group: 'Boards' },
  boardRename: { keys: 'f2', label: 'Rename selected concept or frame', group: 'Boards' },
  boardRemove: { keys: 'delete', label: 'Remove from board', group: 'Boards' },
  boardConnect: { keys: 'r', label: 'Connect to another concept', group: 'Boards' },
  boardFocus: { keys: 'f', label: 'Highlight connections', group: 'Boards' },
  boardAddConnected: { keys: 'tab', label: 'Add connected concept', group: 'Boards' },
  boardHand: { keys: 'h', label: 'Drag moves the canvas', group: 'Boards' },
  boardSelect: { keys: 'v', label: 'Drag selects', group: 'Boards' },
  boardExplore: { keys: 'e', label: 'Explore selected concept', group: 'Boards' },

  reveal: {
    keys: 'space',
    label: 'Reveal answer, as long as nothing is written',
    group: 'Practice',
  },
  revealWhileWriting: {
    keys: 'mod+enter',
    label: 'Reveal or compare while writing your attempt',
    group: 'Practice',
  },
  rate: { keys: '1 … 5', label: 'Rate recall and continue', group: 'Practice' },
  leaveAttempt: { keys: 'escape', label: 'Leave the field for your attempt', group: 'Practice' },
  skip: { keys: 's', label: 'Skip question', group: 'Practice' },
  back: { keys: 'arrowleft', label: 'Previous question', group: 'Practice' },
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
  space: 'Space',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
};

/** "mod+shift+z" becomes "Ctrl Shift Z". */
export const formatShortcut = (keys: string): string =>
  keys
    .replace('shift+?', '?')
    .split(/[+ ]/)
    .map((key) => KEY_LABELS[key] ?? (/^(.|f\d+)$/.test(key) ? key.toUpperCase() : key))
    .join(' ');
