import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/rozha-one/latin-400.css';
import '@fontsource/mukta/latin-500.css';
import '@fontsource/mukta/latin-700.css';
import '@fontsource/mukta/latin-800.css';
import './style.css';
import { App } from './ui/App.tsx';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
