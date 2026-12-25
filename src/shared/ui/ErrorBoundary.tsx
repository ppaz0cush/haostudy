import { Component, type ReactNode } from 'react';
import { Button } from './Button';
import { EmptyState } from './feedback';

interface ErrorBoundaryProps {
  onClose: () => void;
  children: ReactNode;
}

/** Keeps an error inside a part of the screen, such as the side panel. Everything around it goes on. */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  { failure: { reason: string } | null }
> {
  override state = { failure: null as { reason: string } | null };

  static getDerivedStateFromError(error: unknown) {
    return { failure: { reason: error instanceof Error ? error.message : 'Unknown error' } };
  }

  override render() {
    const { failure } = this.state;
    if (!failure) return this.props.children;
    return (
      <div role="alert">
        <EmptyState
          title="This could not be shown"
          description={`${failure.reason}. Your data is safe.`}
          action={
            <div className="flex gap-2">
              <Button onClick={() => this.setState({ failure: null })}>Try again</Button>
              <Button onClick={this.props.onClose}>Close</Button>
            </div>
          }
        />
      </div>
    );
  }
}
