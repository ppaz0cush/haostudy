import './app/index.css';
import { createRoot } from 'react-dom/client';
import { noteRecovery } from './app/report-failures';
import { Root } from './app/Root';

createRoot(document.getElementById('root')!, { onRecoverableError: noteRecovery }).render(<Root />);
