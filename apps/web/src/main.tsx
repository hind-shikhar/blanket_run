import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App.js';

/**
 * §11: "no native mobile app, installable PWA only". PRODUCTION ONLY — a
 * service worker in front of the dev server is how a demo ends up running
 * yesterday's bundle, and `npm run dev` is what the demo runs.
 */
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch((e: unknown) => {
      console.warn('[blanket-run] service worker did not register:', e);
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
