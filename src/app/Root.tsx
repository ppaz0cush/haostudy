import { StrictMode, useEffect, useState } from 'react';
import { SetUpForm, SignInForm } from '@/features/account';
import { WelcomeScreen } from '@/features/welcome';
import { Loading } from '@/shared/ui/feedback';
import { StartPanel } from '@/shared/ui/StartPanel';
import { App } from './App';
import { StartupError } from './shell/StartupError';
import { startApp, type StartState } from './startup';

/** Everything until the workspace is open. */
export function Root() {
  const [state, setState] = useState<StartState>({ step: 'opening' });
  useEffect(() => void startApp().then(setState), []);
  const start = () => {
    setState({ step: 'opening' });
    void startApp().then(setState);
  };

  switch (state.step) {
    case 'opening':
      return <Loading label="Opening your workspace…" className="h-full" />;
    case 'sign-in':
      return (
        <StartPanel title="Sign in to HaoStudy">
          <SignInForm onSignedIn={start} />
        </StartPanel>
      );
    case 'set-up':
      return state.isPossible ? (
        <StartPanel
          title="Choose a password"
          description="It protects everything that you write here. This browser stays signed in, so you rarely need it."
        >
          <SetUpForm onDone={start} />
        </StartPanel>
      ) : (
        <StartPanel
          title="This server has no password yet"
          description="For your safety, the first one cannot be chosen here. How to set it is described in docs/deployment.md."
        />
      );
    case 'welcome':
      return <WelcomeScreen onReady={start} />;
    case 'error':
      return <StartupError error={state.error} onRetry={start} />;
    case 'ready':
      return (
        <StrictMode>
          <App />
        </StrictMode>
      );
  }
}
