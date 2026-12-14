import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { installGlobalErrorRecorder } from './services/errorRecorder.ts';
import './index.css';
import 'katex/dist/katex.min.css';

// Install privacy-safe global error & session breadcrumb recorder before mounting React
installGlobalErrorRecorder();

// Automatically register service worker for offline PWA functionality
if (typeof window !== 'undefined') {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
