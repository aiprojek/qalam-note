import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { installGlobalErrorRecorder } from './services/errorRecorder.ts';
import { initAppUpdateWatcher } from './services/appUpdateService.ts';
import './index.css';
import 'katex/dist/katex.min.css';

// Install privacy-safe global error & session breadcrumb recorder before mounting React
installGlobalErrorRecorder();

// Register service worker in prompt mode and watch for new app versions
if (typeof window !== 'undefined') {
  initAppUpdateWatcher(registerSW);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
