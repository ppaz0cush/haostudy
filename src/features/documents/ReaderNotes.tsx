import { use, type ReactNode } from 'react';
import { cellContent, groupByNote, inlineToText, isTable, type DocBlock } from '@/domain';
import { NoteText, openNote } from '@/features/notes/reader';
import { ShowsEverything } from './FoldedPart';

/** Shows a note where a text can only be read. The same elements as in the editor, so that it looks the same and copying takes the note along. */
const show = (anchor: Element, value: string, label: string) =>
  openNote({ anchor, value, label, readOnly: true });

export function NotedText({ note, children }: { note: string; children: ReactNode }) {
  const open = ({ currentTarget }: { currentTarget: Element }) =>
    show(currentTarget, note, `Note on “${currentTarget.textContent.slice(0, 60)}”`);
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <span
      data-style-type="note"
      data-value={note}
      tabIndex={0}
      onPointerEnter={open}
      onFocus={open}
    >
      {children}
    </span>
  );
}

/** ● for the note of a block. Where a text is looked through, all of its notes are below it instead. */
export function BlockNotes({ block }: { block: DocBlock }) {
  const showsEverything = use(ShowsEverything);
  const note = block.props.note ? String(block.props.note) : '';
  if (!showsEverything) {
    if (!note) return null;
    const open = ({ currentTarget }: { currentTarget: Element }) =>
      show(currentTarget, note, 'Note on this block');
    return (
      <button
        type="button"
        aria-label="Note on this block"
        className="note-dot"
        onPointerEnter={open}
        onFocus={open}
      />
    );
  }
  const texts = isTable(block.content)
    ? block.content.rows.flatMap(({ cells }) => cells.map(cellContent))
    : [block.content ?? []];
  const onWords = texts
    .flatMap(groupByNote)
    .flatMap(({ note: own, content }) =>
      own ? [{ words: inlineToText(content), note: own }] : [],
    );
  const all = [...onWords, ...(note ? [{ words: '', note }] : [])];
  if (all.length === 0) return null;
  return (
    <div className="doc-notes">
      {all.map(({ words, note: own }, index) => (
        <div key={index}>
          {words && <p className="doc-notes-words">{words}</p>}
          <NoteText note={own} />
        </div>
      ))}
    </div>
  );
}
