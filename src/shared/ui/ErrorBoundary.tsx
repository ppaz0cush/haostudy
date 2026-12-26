import { Component, type ReactNode } from 'react';
import { reasonOf } from '../lib/format';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { EmptyState } from './feedback';

type ErrorBoundaryProps = { children: ReactNode } & (
  | {
      onClose: () => void;
      /** For a part that brings its own dialog. What failed there has no place of its own to say so. */
      inDialog?: boolean;
    }
  /** For something small within a page: what stands in its place. */
  | { renderInstead: (reason: string) => ReactNode }
);

/**
 * Keeps an error inside a part of the screen, such as the side panel. Everything around it goes on. Whatever is mounted
 * next to the pages needs one, because an error there would otherwise take the whole app away.
 */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  { failure: { reason: string } | null }
> {
  override state = { failure: null as { reason: string } | null };

  static getDerivedStateFromError(error: unknown) {
    return { failure: { reason: reasonOf(error) } };
  }

  override render() {
    const { failure } = this.state;
    if (!failure) return this.props.children;
    if ('renderInstead' in this.props) return this.props.renderInstead(failure.reason);
    const { onClose, inDialog } = this.props;
    const title = 'This could not be shown';
    const description = `${failure.reason} Your data is safe.`;
    const tryAgain = () => this.setState({ failure: null });
    const close = () => {
      onClose();
      tryAgain();
    };
    if (inDialog) {
      return (
        <Dialog
          open
          onOpenChange={close}
          title={title}
          description={description}
          footer={
            <Button variant="primary" autoFocus onClick={close}>
              Close
            </Button>
          }
        />
      );
    }
    return (
      <div role="alert">
        <EmptyState
          title={title}
          description={description}
          action={
            <div className="flex gap-2">
              <Button onClick={tryAgain}>Try again</Button>
              <Button onClick={close}>Close</Button>
            </div>
          }
        />
      </div>
    );
  }
}
