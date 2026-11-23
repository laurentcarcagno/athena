import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@athena/tokens-v2/fonts.css';
import '@athena/tokens-v2/tokens.css';
import '@athena/ui-v2/styles.css';
import './base.css';
import { App } from './App';

const root = document.getElementById('root');
if (!root) throw new Error('Élément #root absent de index.html.');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
