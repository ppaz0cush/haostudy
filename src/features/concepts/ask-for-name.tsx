import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Concept } from '@/domain';
import { NameButton, NameTaken, useConceptCalled } from '@/features/fields';
import { LineInput } from '@/shared/ui/Input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';

/** A name for a new concept, or the one that is called like that already, if the user has chosen it. */
type Answer = { title: string } | { existing: Concept };

/**
 * A name and Enter, which is all that a new concept needs. Shift+Enter starts another line of it. Null when he closes it without one. Whoever asks can give the keyboard to something
 * else right away, such as the text in which he goes on writing: the popup gives it back only as long as it has it.
 */
export const askForName = async (anchor: PopupAnchor, label: string): Promise<string | null> => {
  const answer = await ask(anchor, { label });
  return answer && 'title' in answer ? answer.title : null;
};

/** The same where one that exists does as well, except for some. */
export const askForConcept = (
  anchor: PopupAnchor,
  label: string,
  canTake: (concept: Concept) => boolean,
): Promise<Answer | null> => ask(anchor, { label, canTake });

interface Question {
  label: string;
  canTake?: (concept: Concept) => boolean;
}

const ask = (anchor: PopupAnchor, question: Question): Promise<Answer | null> =>
  new Promise((resolve) => {
    openPopover(anchor, (close) => <NameForm {...question} onAnswer={resolve} close={close} />);
  });

function NameForm({
  label,
  canTake = () => false,
  onAnswer,
  close,
}: Question & {
  /** Only the first answer counts. */
  onAnswer: (answer: Answer | null) => void;
  close: () => void;
}) {
  const [name, setName] = useState('');
  const taken = useConceptCalled()(name);
  const form = useRef<HTMLFormElement>(null);
  const onClosed = useEffectEvent(() => onAnswer(null));
  useEffect(() => {
    const element = form.current;
    // React also runs this for a form that stays, to find mistakes during development.
    return () => void setTimeout(() => element?.isConnected || onClosed());
  }, []);
  const answer = (given: Answer) => {
    onAnswer(given);
    close();
  };
  return (
    <form
      ref={form}
      className="p-2"
      onSubmit={(event) => {
        event.preventDefault();
        const title = name.trim();
        if (title && !taken) answer({ title });
      }}
    >
      <LineInput
        aria-label={label}
        placeholder={label}
        value={name}
        onChange={({ target }) => setName(target.value)}
        autoFocus
        className="w-80"
      />
      {taken && (
        <NameTaken concept={taken} name={name} className="mt-1.5 max-w-80 px-1">
          {canTake(taken) && (
            <>
              <NameButton onClick={() => answer({ existing: taken })}>Use it here</NameButton>
              {' · '}
            </>
          )}
        </NameTaken>
      )}
    </form>
  );
}
