import { describe, expect, it } from 'vitest';
import type { DocBlock } from '../entities/document';
import { createDiagramBlock } from './diagrams';
import {
  addSection,
  addToSection,
  moveSection,
  nestSection,
  removeSection,
  renameHeading,
} from './edit-sections';
import { sectionsOf, sectionWith } from './sections';

const block = (type: string, props: DocBlock['props'], text = ''): DocBlock => ({
  id: `${type}-${text}`,
  type,
  props,
  content: text ? [{ type: 'text', text, styles: {} }] : [],
  children: [],
});

it('says how deep headings are, and knows the diagrams below each of them', () => {
  const sections = sectionsOf([
    block('heading', { level: 2 }, 'One'),
    block('heading', { level: 4 }, 'Deep'),
    block('diagram', { name: 'Plan' }, 'Plan'),
    block('heading', { level: 3 }, 'Less deep'),
    block('heading', { level: 2 }, 'Two'),
  ]);
  expect(sections.map(({ depth, text }) => `${depth} ${text}`)).toEqual([
    '0 One',
    '1 Deep',
    '1 Less deep',
    '0 Two',
  ]);
  expect(sections[1]!.diagramIds).toEqual(['diagram-Plan']);
});

it('finds the section that a block is in', () => {
  const blocks = [
    block('heading', { level: 2 }, 'One'),
    block('heading', { level: 3 }, 'Deep'),
    block('paragraph', {}, 'Words'),
    block('heading', { level: 3 }, 'Also deep'),
    block('heading', { level: 2 }, 'Two'),
  ];
  const sections = sectionsOf(blocks);
  expect(sectionWith(blocks, sections, blocks[2]!.id)?.text).toBe('Deep');
  expect(sectionWith(blocks, sections, 'gone')?.text).toBe('One');
});

describe('sections are changed with everything below them', () => {
  const blocks = [
    block('paragraph', {}, 'Before'),
    block('heading', { level: 2 }, 'One'),
    block('heading', { level: 3 }, 'Part'),
    block('paragraph', {}, 'Words'),
    block('heading', { level: 2 }, 'Two'),
    block('paragraph', {}, 'More'),
  ];
  const [, one, part, , two] = blocks.map(({ id }) => id) as [
    string,
    string,
    string,
    string,
    string,
  ];
  const outline = (all: readonly DocBlock[]) =>
    all.map(({ type, props, content }) => {
      const text = Array.isArray(content)
        ? content.map((piece) => 'text' in piece && piece.text)
        : [];
      return `${type === 'heading' ? `${'#'.repeat(Number(props.level))} ` : ''}${text.join('') || type}`;
    });

  it('when they are moved', () => {
    const moved = ['Before', '## Two', 'More', '## One', '### Part', 'Words'];
    expect(outline(moveSection(blocks, one, 1))).toEqual(moved);
    expect(outline(moveSection(blocks, two, -1))).toEqual(moved);
    expect(moveSection(blocks, one, -1)).toBe(blocks);
    expect(moveSection(blocks, two, 1)).toBe(blocks);
    expect(moveSection(blocks, part, 1)).toBe(blocks);
  });

  it('when they become a part of another one, or leave it', () => {
    expect(outline(nestSection(blocks, two, 1))).toContain('### Two');
    expect(outline(nestSection(blocks, part, -1))).toContain('## Part');
    expect(nestSection(blocks, one, 1)).toBe(blocks);
    expect(nestSection(blocks, one, -1)).toBe(blocks);
  });

  it('when they are named, added or removed', () => {
    expect(outline(renameHeading(blocks, one, '1) New'))[1]).toBe('## 1) New');
    expect(renameHeading(blocks, one, 'One')).toBe(blocks);
    expect(outline(addSection(blocks, one, 'Next').blocks).slice(3, 7)).toEqual([
      'Words',
      '## Next',
      'paragraph',
      '## Two',
    ]);
    expect(outline(removeSection(blocks, one))).toEqual(['Before', '## Two', 'More']);
    expect(outline(addToSection(blocks, one, createDiagramBlock('Plan', 'drw_1')))[2]).toBe(
      'diagram',
    );
  });

  it('also within another block', () => {
    const folded = { ...block('toggleListItem', {}, 'Fold'), children: blocks };
    expect(outline(removeSection([folded], one)[0]!.children)).toHaveLength(3);
  });
});
