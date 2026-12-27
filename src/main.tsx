import './app/index.css';
import { createRoot } from 'react-dom/client';
import { noteRecovery } from './app/report-failures';
import { Root } from './app/Root';
import { CONNECT_PATH } from './contract';
import { ConnectPage } from './features/connect';

// Letting an AI in needs none of the data, and nobody has to be signed in for it.
const page = window.location.pathname === CONNECT_PATH ? <ConnectPage /> : <Root />;

createRoot(document.getElementById('root')!, { onRecoverableError: noteRecovery }).render(page);
