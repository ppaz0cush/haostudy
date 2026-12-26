import { createReactBlockSpec } from '@blocknote/react';
import type { Ref } from 'react';
import {
  CALLOUT_BLOCK,
  CALLOUT_KINDS,
  calloutKind,
  DEFAULT_CALLOUT,
  type CalloutKind,
} from '@/domain';
import { openMenu } from '@/shared/ui/overlays';
import { CALLOUT_LOOK } from './callout-look';
import { calloutContent, calloutOf } from './callout-html';

/** A box for a hint. Its first paragraph is the text of the block, and everything else is nested below. */
export const createCalloutBlock = createReactBlockSpec(
  {
    type: CALLOUT_BLOCK,
    content: 'inline',
    propSchema: { kind: { default: DEFAULT_CALLOUT, values: CALLOUT_KINDS } },
  },
  {
    // Enter goes on inside of the box, and Enter in an empty line leaves it.
    experimental_keyboard: { enter: 'into-children', emptyChildEnter: 'exit-at-end' },
    meta: { dropsIntoChildren: () => true },
    parse: (element) => {
      const kind = calloutOf(element);
      return kind && { kind };
    },
    parseContent: ({ el, schema }) => calloutContent(el, schema),
    render: ({ contentRef }) => <p ref={contentRef} />,
    renderFrame: ({ block, editor, slotRef }) => (
      <CalloutFrame
        kind={calloutKind(block.props)}
        slotRef={slotRef}
        onChange={(kind) => {
          editor.updateBlock(block.id, { type: CALLOUT_BLOCK, props: { kind } });
          editor.focus();
        }}
      />
    ),
    // The same element in which Notion puts its callouts.
    toExternalHTML: ({ block, contentRef, childrenRef }) => (
      <aside data-callout={block.props.kind}>
        <p ref={contentRef} />
        <div ref={childrenRef} />
      </aside>
    ),
  },
);

interface CalloutFrameProps {
  kind: CalloutKind;
  slotRef: Ref<HTMLDivElement>;
  onChange: (kind: CalloutKind) => void;
}

function CalloutFrame({ kind, slotRef, onChange }: CalloutFrameProps) {
  const { icon: Icon, label, tone } = CALLOUT_LOOK[kind];
  return (
    <div className="doc-callout" data-tone={tone}>
      <button
        type="button"
        contentEditable={false}
        aria-label={`${label}. Change the kind`}
        title={label}
        className="doc-callout-icon rounded-sm hover:bg-active"
        // The cursor stays in the text.
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) =>
          openMenu(
            event.currentTarget,
            CALLOUT_KINDS.map((other) => ({
              label: CALLOUT_LOOK[other].label,
              icon: CALLOUT_LOOK[other].icon,
              hint: CALLOUT_LOOK[other].meaning,
              checked: other === kind,
              onSelect: () => onChange(other),
            })),
          )
        }
      >
        <Icon size={16} aria-hidden />
      </button>
      <div ref={slotRef} className="min-w-0" />
    </div>
  );
}
