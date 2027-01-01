import { describe, expect, it } from 'vitest';
import { kindOfMermaid } from './kinds';
import { pastedMermaid } from './pasted';

const CODE = 'flowchart TD\n    A --> B';
const diagram = { code: CODE, name: '' };

describe('what was pasted', () => {
  it.each([
    ['code', CODE],
    ['code with settings and a comment', `---\ntitle: x\n---\n%% mine\n${CODE}`],
    ['lines of Windows', CODE.replaceAll('\n', '\r\n')],
    ['a word that is nothing else', 'sequenceDiagram\n    A->>B: hi'],
    ['a word with a version', 'stateDiagram-v2\n    [*] --> A'],
    ['a mindmap', 'mindmap\n  root((Kafka))'],
  ])('is a diagram: %s', (_, text) => {
    expect(pastedMermaid(text)).toEqual({ code: text.replaceAll('\r', ''), name: '' });
  });

  it.each([
    ['a fence', `\`\`\`mermaid\n${CODE}\n\`\`\``, diagram],
    [
      'a fence with a name',
      `\`\`\`mermaid Key rotation\n${CODE}\n\`\`\`\n`,
      { ...diagram, name: 'Key rotation' },
    ],
    [
      'embed tags with a script',
      `<script type="module" src="https://example.com/x.js"></script>\n<mermaid-embed theme="a">\n${CODE.replace('>', '&gt;')}\n</mermaid-embed>`,
      diagram,
    ],
    ['one line in a fence', '```mermaid\ninfo\n```', { code: 'info', name: '' }],
  ])('is the diagram in %s', (_, text, expected) => {
    expect(pastedMermaid(text)).toEqual(expected);
  });

  it.each([
    ['one line', 'flowchart TD'],
    ['a flowchart without a direction', 'flowchart\n    A --> B'],
    ['a sentence', 'graph theory\nis about nodes'],
    ['a word with another meaning', 'timeline\nWhat happened first'],
    ['a list', 'pie\napple cake'],
    ['words before it', `Look:\n${CODE}`],
    ['text around a fence', `Before\n\`\`\`mermaid\n${CODE}\n\`\`\``],
    ['other code', '```ts\nconst a = 1;\n```'],
    ['an empty fence', '```mermaid\n\n```'],
    [
      'many fences that never close, without freezing',
      Array.from({ length: 9000 }, (_, index) => `${'`'.repeat(3 + (index % 50))}x a`).join('\n'),
    ],
  ])('stays text: %s', (_, text) => {
    expect(pastedMermaid(text)).toBeNull();
  });

  it('is called by its kind', () => {
    expect(kindOfMermaid(CODE)).toBe('flowchart');
    expect(kindOfMermaid('%% mine\nsequenceDiagram')).toBe('sequence diagram');
    expect(kindOfMermaid('constructor\n  x')).toBeNull();
  });
});
