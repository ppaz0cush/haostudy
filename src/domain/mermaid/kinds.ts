/** A diagram that is written as code. It is stored in the properties of the block, as the user has pasted it: `code`, and the `name` that he has given it. */
export const MERMAID_BLOCK = 'mermaid';

/** By the word with which the code begins, without what some of them have behind it. */
const KINDS: Readonly<Record<string, string>> = {
  sequenceDiagram: 'sequence diagram',
  flowchart: 'flowchart',
  graph: 'flowchart',
  classDiagram: 'class diagram',
  stateDiagram: 'state diagram',
  erDiagram: 'ER diagram',
  gantt: 'Gantt chart',
  pie: 'pie chart',
  journey: 'user journey',
  gitGraph: 'Git graph',
  mindmap: 'mindmap',
  timeline: 'timeline',
  quadrantChart: 'quadrant chart',
  requirementDiagram: 'requirement diagram',
  xychart: 'chart',
  sankey: 'Sankey diagram',
  block: 'block diagram',
  packet: 'packet diagram',
  architecture: 'architecture',
  kanban: 'kanban board',
  radar: 'radar chart',
  treemap: 'treemap',
  C4Context: 'C4 diagram',
  C4Container: 'C4 diagram',
  C4Component: 'C4 diagram',
  C4Dynamic: 'C4 diagram',
  C4Deployment: 'C4 diagram',
  zenuml: 'sequence diagram',
  swimlane: 'swimlanes',
  usecase: 'use case diagram',
  eventmodeling: 'event model',
  wardley: 'Wardley map',
  ishikawa: 'fishbone diagram',
  venn: 'Venn diagram',
  treeView: 'tree',
  railroad: 'railroad diagram',
  agentflow: 'agent flow',
  cynefin: 'Cynefin framework',
};

const BEGINNING = /^([A-Za-z]\w*)((?:-(?:ebnf|abnf|peg))?(?:-(?:beta|v2|elk))?)(?![\w-])(.*)$/;

/** Settings between two lines of “---”, which some diagrams have at the top. */
const SETTINGS = /^\s*---[ \t]*\n[\s\S]*?\n[ \t]*---[ \t]*(?:\n|$)/;
const COMMENT = /^\s*%%/;

/** The settings at the top, and everything after them. */
export function splitMermaid(code: string): [settings: string, diagram: string] {
  const settings = SETTINGS.exec(code)?.[0] ?? '';
  return [settings, code.slice(settings.length)];
}

const linesOf = (code: string): string[] =>
  splitMermaid(code)[1]
    .split('\n')
    .filter((line) => line.trim() && !COMMENT.test(line));

/** The word with which the diagram begins, such as “flowchart”. Null when Mermaid has no such kind, as far as the app knows. */
export function beginningOfMermaid(code: string): string | null {
  const word = BEGINNING.exec(linesOf(code)[0]?.trim() ?? '')?.[1];
  return word !== undefined && Object.hasOwn(KINDS, word) ? word : null;
}

/** What the user calls it: “sequence diagram”. */
export const kindOfMermaid = (code: string): string | null =>
  KINDS[beginningOfMermaid(code) ?? ''] ?? null;

const DIRECTION = /^\s+(?:TB|TD|BT|RL|LR)\b/;
/** What comes after a word that means something else as well: “timeline”, and then something that is below it. */
const GOES_ON =
  /^(?:\s|"|\+?\d[\d-]*:|(?:title|section|columns|actor|direction|dateFormat|accTitle)\b)/;

/** Whether nobody would write this for something else, so that it can become a diagram without asking. */
export function isCertainlyMermaid(code: string): boolean {
  const [settings] = splitMermaid(code);
  const [first = '', second] = linesOf(code);
  const word = beginningOfMermaid(code);
  if (!word || second === undefined) return false;
  const [, , suffix, rest = ''] = BEGINNING.exec(first.trim()) ?? [];
  if (word === 'flowchart' || word === 'graph') return DIRECTION.test(rest);
  const isAlone =
    /^\s*[;:]?$/.test(rest.replace(DIRECTION, '')) ||
    (word === 'pie' && /^\s+(?:showData|title)\b/.test(rest)) ||
    (word === 'xychart' && /^\s+horizontal$/.test(rest));
  const isNoWord =
    /[A-Z]/.test(word) || suffix || ['xychart', 'sankey', 'zenuml', 'eventmodeling'].includes(word);
  return isAlone && Boolean(settings || isNoWord || GOES_ON.test(second));
}
