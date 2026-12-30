import './app/index.css';
import { createRoot } from 'react-dom/client';
import { RenderRoot } from './app/render/RenderRoot';
import { noteRecovery, reportFailures } from './app/report-failures';

reportFailures();
createRoot(document.getElementById('root')!, { onRecoverableError: noteRecovery }).render(
  <RenderRoot />,
);
