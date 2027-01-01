import { z } from '@hono/zod-openapi';
import { lineChange, loadToConnect, newLine } from '../../lines/lines';
import { lineChangeSchema, newLineSchema, type NewLine } from '../../lines/schema';
import { edit } from '../../shared/edit';
import { placed, together } from '../../shared/steps';
import { PATHS, urlOf } from '../addresses';
import { defineChange } from '../tool';
import { MOST_AT_ONCE, requireOnce, requireShortEnough, saveOne, which, withNotes } from './saving';

const line = z.strictObject({
  ...which,
  ...newLineSchema.partial().shape,
  ...lineChangeSchema.shape,
  kindId: lineChangeSchema.shape.kindId.meta({
    description:
      'What it says: its kind, by the name or the id, such as "uses" (get_overview lists all). A new line without it is "related to". Another kind brings its direction along',
  }),
});

/** What they look at is loaded once for all of them. */
const between = (draft: NewLine) => ({ ...newLine(draft), load: [] });

export const saveLinesTool = defineChange({
  name: 'save_lines',
  title: 'Save lines',
  description: `Makes lines between concepts, or changes lines that exist, up to ${MOST_AT_ONCE} in one step: all of them or none. Only when the user asks for lines. Otherwise say which ones you would make, as sentences, and wait for his answer.

A line is a sentence: source, kind, target, such as "Cache-aside uses Redis". It exists once, and every knowledge graph that has both concepts shows it. Read it aloud to check the direction. A link in a text is no line.

Without \`id\` it is a new line from \`sourceId\` to \`targetId\`. Both concepts have to exist, so find them (search) or make them first (save_concepts). Choose the kind that says most: "uses", "part of" or "depends on" explain something, "related to" hardly does. If none fits, \`label\` has words for this line alone; a new kind (save_line_kind) is for what he needs often. A question "asks about" the concept that it is about. When there is a line already that says the same, that is the answer, with \`isNew\` false.

With \`id\`, only what you send changes. fetch has the lines of a concept with their ids. The two concepts stay: for another one, delete the line (delete_records) and make a new one.`,
  effect: 'changes',
  input: z.strictObject({
    lines: z
      .array(line)
      .min(1)
      .max(MOST_AT_ONCE)
      .meta({ description: 'What to make or change, in one step' }),
  }),
  covers: ['POST /lines', 'PATCH /lines/{id}'],
  run({ editor, origin, space }, { lines }) {
    requireShortEnough(lines.flatMap(({ label, note }) => [label, note]));
    requireOnce('lines', lines);
    const added = lines.filter(({ id }) => id === undefined);
    const ends = added.flatMap(({ sourceId, targetId }) => [sourceId ?? [], targetId ?? []].flat());
    const { load, change } = together(
      lines.map((given, index) =>
        placed(`lines.${index}`, () =>
          saveOne(
            given,
            { fields: newLineSchema, step: between },
            { fields: lineChangeSchema, step: lineChange },
          ),
        ),
      ),
    );
    return edit(editor, {
      load: [...load, ...loadToConnect(ends)],
      change: (copy) => {
        const before = new Set(copy.list('relationships').map(({ id }) => id));
        const saved = change(copy);
        const notes = saved.flatMap(({ id, label, note }, index) => {
          const given = lines[index]!;
          if (given.id !== undefined) {
            return given.id === id
              ? []
              : [
                  `lines.${index}: another line between the two said the same then, so both are one now: ${id}`,
                ];
          }
          const isOther = (wanted: string | undefined, is: string) => wanted && wanted !== is;
          return isOther(given.label, label) || isOther(given.note, note)
            ? [
                `lines.${index}: there is a line of this kind already (${id}), and its own words or note were not replaced. To change them, send its id`,
              ]
            : [];
        });
        return withNotes(
          {
            lines: saved.map(({ id, version, reads, kindId, directed, source }) => ({
              id,
              version,
              reads,
              kindId,
              directed,
              isNew: !before.has(id),
              url: urlOf({ origin, space }, PATHS.concept(source.id)),
            })),
          },
          notes,
        );
      },
    });
  },
});
