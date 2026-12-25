import './app/index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { StartupError, StartupScreen } from './app/shell/StartupScreen';
import { startApp } from './app/startup';

const root = createRoot(document.getElementById('root')!);
root.render(<StartupScreen />);

startApp(() => root.render(<StartupScreen isBlocked />)).then(
  () =>
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  (error: unknown) => {
    console.error(error);
    root.render(<StartupError error={error} />);
  },
);
