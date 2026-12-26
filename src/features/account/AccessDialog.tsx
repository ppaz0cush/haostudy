import { useAccess } from '@/data';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { SignInForm } from './SignInForm';

const close = () => useAccess.setState({ isAsking: false });

/**
 * Appears while the user is working and nothing can be saved any more. It can be closed, for example to copy
 * something; the bar about unsaved changes goes on offering the same.
 */
export function AccessDialog() {
  const { problem, isAsking } = useAccess();
  if (problem === 'signed-out') {
    return (
      <Dialog
        open={isAsking}
        onOpenChange={close}
        title="Sign in again"
        description="Your session has ended. What you have written stays here, and is saved as soon as you have signed in."
      >
        <div className="px-4 pt-1 pb-4">
          <SignInForm onSignedIn={close} />
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog
      open={problem === 'outdated' && isAsking}
      onOpenChange={close}
      title="HaoStudy was updated"
      description="This page is still the version from before, which cannot save any more. Reload it to go on. What you have written comes along."
      footer={
        <Button variant="primary" onClick={() => window.location.reload()}>
          Reload
        </Button>
      }
    />
  );
}
