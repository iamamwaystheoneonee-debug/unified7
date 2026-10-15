import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

// Guard against extension listeners calling watchRouteChange on window/navigation
if (typeof window !== 'undefined') {
  (window as any).watchRouteChange = (window as any).watchRouteChange || (() => {});
  if ((window as any).navigation && typeof (window as any).navigation === 'object') {
    (window as any).navigation.watchRouteChange = (window as any).navigation.watchRouteChange || (() => {});
  }
}

// Register Service Worker smoothly
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary name="Root">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

