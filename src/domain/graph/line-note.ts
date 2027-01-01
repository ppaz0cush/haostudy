import type { Relationship } from '../entities';

// Package F1 gives lines a note (`Relationship.note` in docs/redesign/design.md). Then this file goes, and whoever uses it reads and changes the record itself.

export const noteOfLine = (line: Relationship): string =>
  'note' in line && typeof line.note === 'string' ? line.note : '';

export const lineNotePatch = (note: string): object => ({ note });
