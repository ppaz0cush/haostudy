import { describe, expect, it } from 'vitest';
import { markdownToBlocks } from './markdown-parser';
import { documentOutline } from './outline';

const LONG = 'A sentence that explains something. '.repeat(60);
const outlineOf = (markdown: string) =>
  documentOutline(markdownToBlocks(markdown)).map(({ text, depth }) => [depth, text]);

describe('the headings at the side', () => {
  it('begin with the highest level of the text, and leave out its details', () => {
    const markdown = `## Requirements\n\n#### Functional\n\n${LONG}\n\n##### Details\n\n## API\n\n###### Smallest`;
    expect(outlineOf(markdown)).toEqual([
      [0, 'Requirements'],
      [1, 'Functional'],
      [2, 'Details'],
      [0, 'API'],
    ]);
  });

  it('include those that are folded or in a box', () => {
    const markdown = `# One\n\n<details>\n<summary>Great</summary>\n\n## Folded\n\n${LONG}\n\n</details>\n\n> [!NOTE]\n> ## Boxed`;
    expect(outlineOf(markdown).map(([, text]) => text)).toEqual(['One', 'Folded', 'Boxed']);
  });

  it('are left out where they help nobody', () => {
    expect(outlineOf('# One\n\n# Two\n\n# Three\n\nShort')).toEqual([]);
    expect(outlineOf(`# One\n\n# Two\n\n${LONG}`)).toEqual([]);
    expect(outlineOf(LONG)).toEqual([]);
  });
});
