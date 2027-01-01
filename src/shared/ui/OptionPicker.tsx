import { Combobox } from '@base-ui/react/combobox';
import { Check, GripVertical, Pencil, Plus } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { foundAs, isSameName, onOneLine, rankByText, type ColorName } from '@/domain';
import { UI } from '../config/ui-config';
import { useRowDrag } from '../hooks/use-row-drag';
import { cn } from '../lib/cn';
import { keyOf, SHORTCUTS } from '../shortcuts';
import { Dot } from './Tag';

export interface Option {
  value: string;
  label: string;
  /** What it is called as well. It is found by each of them, and the list says by which. */
  otherNames?: readonly string[];
  tone?: ColorName;
  hint?: string;
  /** Built in, so `renderEditor` does not apply to it. */
  fixed?: boolean;
  /** How far below others it is, for a tree. The list keeps its order then, and `hint` is only shown while he is looking for something, when the tree is not there to say it. */
  level?: number;
}

const CREATE = '\0create';
const namesOf = ({ label, otherNames = [] }: Option): string[] => [label, ...otherNames];
/** The first entry is chosen before anything is typed. Base UI can do that in every list, but only the type of its `Autocomplete` says so. */
const FROM_THE_BEGINNING = 'always' as unknown as true;

interface OptionPickerProps {
  label: string;
  options: readonly Option[];
  value: readonly string[];
  onChange: (value: string[]) => void;
  /** Choosing replaces the value and calls `onDone` when false. Defaults to true. */
  multiple?: boolean;
  onDone?: () => void;
  onCreate?: (name: string) => void;
  /** For a name that is taken by something that is not in the list. */
  canCreate?: (name: string) => boolean;
  /** What creating is called. */
  createLabel?: string;
  /**
   * The field begins with this, selected, so that typing replaces it. Until something else is typed, this is what he means: creating it comes first, with all of its lines, and Enter takes the first entry.
   */
  words?: string;
  /**
   * Changes an option itself, on a second page that takes the place of the list until `onDone` is
   * called. Usually an OptionEditor.
   */
  renderEditor?: (value: string, onDone: () => void) => ReactNode;
  /** Lets the user drag the options into another order. They always stand in it then, and not the chosen ones first. */
  onReorder?: (values: string[]) => void;
  placeholder?: string;
}

const reveal = (element: HTMLElement | null) => element?.scrollIntoView({ block: 'center' });

/** Searchable list for choosing topics, concepts and other named things. Used inside popovers. */
export function OptionPicker({
  label,
  options,
  value,
  onChange,
  multiple = true,
  onDone,
  onCreate,
  canCreate: isFree = () => true,
  createLabel = 'Create',
  words = '',
  renderEditor,
  onReorder,
  placeholder = 'Search…',
}: OptionPickerProps) {
  const given = onOneLine(words);
  const [query, setQuery] = useState(given);
  // Of several options, the selected ones come first, in the order they had at the beginning.
  const [pinned] = useState(() => new Set(multiple ? value : []));
  const [edited, setEdited] = useState<{ value: string; isOpen: boolean } | null>(null);
  const highlighted = useRef<string>(undefined);
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => field.current?.select(), []);
  const byValue = new Map(options.map((option) => [option.value, option]));
  const drag = useRowDrag(
    options.map((option) => option.value),
    (values) => onReorder?.(values),
  );

  if (edited?.isOpen && renderEditor) {
    return renderEditor(edited.value, () => setEdited({ ...edited, isOpen: false }));
  }

  const name = query.trim();
  const isGiven = given !== '' && query === given;
  const isCalledSo = (option: Option) => namesOf(option).some((one) => isSameName(one, name));
  const isTree = name === '' && options.some(({ level }) => level !== undefined);
  const matches = name
    ? rankByText(options, query, namesOf, UI.picker.maxOptions).toSorted(
        (a, b) => Number(isCalledSo(b)) - Number(isCalledSo(a)),
      )
    : isTree || onReorder
      ? options
      : [
          ...options.filter((option) => pinned.has(option.value)),
          ...options.filter((option) => !pinned.has(option.value)),
        ].slice(0, UI.picker.maxOptions);
  const canCreate = onCreate && name !== '' && isFree(name) && !options.some(isCalledSo);
  const created = canCreate ? [CREATE] : [];
  const found = matches.map((option) => option.value);
  const items = isGiven ? [...created, ...found] : [...found, ...created];

  const select = (next: string[]) => {
    if (next.includes(CREATE)) {
      onCreate?.(isGiven ? words.trim() : name);
      setQuery('');
    } else if (multiple) {
      onChange(next);
    } else {
      const added = next.find((item) => !value.includes(item));
      if (added) onChange([added]);
    }
    if (!multiple) onDone?.();
  };

  const canEdit = (item: string | undefined): item is string => {
    const option = byValue.get(item ?? '');
    return renderEditor !== undefined && option !== undefined && !option.fixed;
  };
  const edit = (item: string) => {
    setQuery('');
    setEdited({ value: item, isOpen: true });
  };

  return (
    <Combobox.Root
      inline
      open
      multiple
      autoHighlight={given ? FROM_THE_BEGINNING : true}
      filter={null}
      items={items}
      value={[...value]}
      onValueChange={select}
      inputValue={query}
      onInputValueChange={(next, details) => {
        if (details.reason !== 'item-press') setQuery(next);
      }}
      onItemHighlighted={(item) => {
        highlighted.current = item;
      }}
    >
      <div className="flex max-h-[min(20rem,var(--available-height,20rem))] w-64 flex-col">
        <div className="border-b border-line p-1.5">
          <Combobox.Input
            ref={field}
            aria-label={label}
            aria-keyshortcuts={renderEditor && 'F2'}
            placeholder={placeholder}
            autoFocus
            onKeyDown={(event) => {
              if (
                keyOf(event.nativeEvent) !== SHORTCUTS.editOption.keys ||
                !canEdit(highlighted.current)
              )
                return;
              event.preventDefault();
              edit(highlighted.current);
            }}
            className="h-7 w-full bg-transparent px-1.5 outline-none"
          />
        </div>
        <Combobox.Empty className="px-3 py-3 text-fg-faint empty:hidden">No matches</Combobox.Empty>
        <Combobox.List className="min-h-0 flex-1 overflow-y-auto p-1 empty:hidden">
          {(item: string) => {
            const option = byValue.get(item);
            const { onDragEnd, ...handle } = drag.handleFor(item);
            return (
              <Combobox.Item
                key={item}
                ref={item === edited?.value ? reveal : undefined}
                value={item}
                {...(onReorder && drag.rowFor(item))}
                // The list keeps the keyboard in its field with every press, and nothing could be dragged then.
                onPointerDownCapture={(event) => {
                  const pressed = event.target as Element;
                  if (pressed.closest('[data-handle]')) event.preventBaseUIHandler();
                }}
                className={cn(
                  drag.lookOf(item),
                  'group relative flex min-h-7 items-center gap-2 rounded-md px-2 py-1 outline-none select-none data-highlighted:bg-active',
                )}
              >
                {option ? (
                  <>
                    {isTree && (
                      <span style={{ width: (option.level ?? 0) * 14 }} className="-mr-2" />
                    )}
                    {option.tone && <Dot tone={option.tone} />}
                    <span title={option.label} className="flex-1 truncate">
                      {option.label}
                      <FoundAs query={query} name={option.label} otherNames={option.otherNames} />
                    </span>
                    {option.hint && !isTree && (
                      <span
                        title={option.hint}
                        className="max-w-1/2 shrink-0 truncate text-xs text-fg-faint"
                      >
                        {option.hint}
                      </span>
                    )}
                    {onReorder && name === '' && (
                      <span
                        {...handle}
                        data-handle
                        // For the mouse only, as the pencil beside it.
                        aria-hidden
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={(event) => event.stopPropagation()}
                        // The press has taken the keyboard from the field.
                        onMouseUp={(event) => {
                          event.stopPropagation();
                          field.current?.focus();
                        }}
                        onDragEnd={() => {
                          onDragEnd();
                          field.current?.focus();
                        }}
                        title="Drag to another place"
                        className="-my-1 -mr-1.5 flex h-6 shrink-0 cursor-grab items-center text-fg-muted opacity-0 group-data-highlighted:opacity-100"
                      >
                        <GripVertical size={13} />
                      </span>
                    )}
                    {canEdit(item) && (
                      <button
                        type="button"
                        // Part of an option, so it is for the mouse only. The keyboard has F2.
                        aria-hidden
                        tabIndex={-1}
                        title={`Edit ${option.label}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          edit(item);
                        }}
                        className="-my-1 flex size-6 shrink-0 items-center justify-center rounded-md text-fg-muted opacity-0 group-data-highlighted:opacity-100 hover:bg-hover hover:text-fg"
                      >
                        <Pencil size={13} aria-hidden />
                      </button>
                    )}
                    <Check
                      size={14}
                      aria-hidden
                      className={cn('text-accent', !value.includes(item) && 'invisible')}
                    />
                  </>
                ) : (
                  <>
                    <Plus size={14} aria-hidden className="text-fg-muted" />
                    <span className="truncate">
                      {createLabel} “<strong className="font-medium">{name}</strong>”
                    </span>
                  </>
                )}
              </Combobox.Item>
            );
          }}
        </Combobox.List>
      </div>
    </Combobox.Root>
  );
}

/** “ · K8s” behind “Kubernetes”, when that is why it is in the list. */
function FoundAs({
  query,
  name,
  otherNames = [],
}: {
  query: string;
  name: string;
  otherNames?: readonly string[] | undefined;
}) {
  const found = foundAs(query, name, otherNames);
  return found !== undefined && <span className="text-fg-muted"> · {found}</span>;
}
