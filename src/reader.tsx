import './app/index.css';
import './app/reader/reader.css';
import { createRoot } from 'react-dom/client';
import { ReaderRoot } from './app/reader/ReaderRoot';

createRoot(document.getElementById('root')!).render(<ReaderRoot />);
