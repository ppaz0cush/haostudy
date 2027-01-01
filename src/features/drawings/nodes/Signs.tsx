import { openConcept, openTab, routes } from '@/navigation';
import { SignShapes, type OpenConcept, type SignsProps } from './SignShapes';

/** Beside the drawing, or in a new tab. */
export const openFromSign: OpenConcept = (id, { ctrlKey, metaKey }) =>
  ctrlKey || metaKey ? openTab(routes.concept(id)) : openConcept(id);

type AppSignsProps = Omit<SignsProps, 'onOpen'> & {
  /** After its page was opened beside the drawing. */
  onOpened?: () => void;
};

/** The signs as the app shows them: ↗ opens the page of the concept. */
export const Signs = ({ onOpened, ...props }: AppSignsProps) => (
  <SignShapes
    {...props}
    {...(props.onNote && {
      onOpen: (id, event) => {
        openFromSign(id, event);
        if (!event.ctrlKey && !event.metaKey) onOpened?.();
      },
    })}
  />
);

/** At the upper right corner of an element of the page that is `relative`. */
export const CornerSigns = (props: Omit<AppSignsProps, 'x' | 'y'>) =>
  (props.note || props.conceptId) && (
    <svg className="pointer-events-none absolute top-0 left-full z-10 size-px overflow-visible">
      <Signs x={4} y={0} {...props} />
    </svg>
  );
