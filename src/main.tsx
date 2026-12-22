import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { isBenignDevSocketError, reportClientError } from './lib/apiClient.ts';
import './index.css';

interface BoundaryState {
  hasError: boolean;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportClientError('react_root_boundary', error, {
      componentStack: info.componentStack?.slice(0, 300),
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F4F6FB] dark:bg-[#0B1120] p-6">
          <div className="max-w-md w-full rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4 shadow-sm">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Something interrupted this screen
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Your saved reflections and appointments remain safe. Reload Aven to pick up where you left off.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-[#2B6BF3] text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
            >
              Reload Aven
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    const err = event.error || event.message;
    if (import.meta.env.DEV && isBenignDevSocketError(err)) {
      event.preventDefault();
      return;
    }
    reportClientError('window_error', err, {
      filename: event.filename,
    });
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (import.meta.env.DEV && isBenignDevSocketError(event.reason)) {
      event.preventDefault();
      return;
    }
    reportClientError('unhandled_rejection', event.reason);
  });
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
