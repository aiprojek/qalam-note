import React from 'react';
import {
  captureAppError,
  dismissCapturedError,
  type CapturedErrorReport,
} from '../services/errorRecorder';
import { ErrorReportModal } from './Modals/ErrorReportModal';
import type { AppLanguage } from '../types';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  report: CapturedErrorReport | null;
}

function detectStoredPreferences(): { language: AppLanguage; theme: string } {
  try {
    const rawTheme = localStorage.getItem('qalam_theme');
    const rawLang = localStorage.getItem('qalam_language');
    const theme = rawTheme || 'qalam-dark';
    const language: AppLanguage = rawLang === 'en' ? 'en' : 'id';
    return { language, theme };
  } catch {
    return { language: 'id', theme: 'qalam-dark' };
  }
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      report: null,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      report: {
        id: `err-boundary-${Date.now()}`,
        timestamp: Date.now(),
        source: 'react_boundary',
        name: error?.name || 'RenderError',
        message: error?.message || 'Unexpected UI render error',
        breadcrumbs: [],
        occurrences: 1,
        isFatalRender: true,
      },
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    const captured = captureAppError(error, {
      source: 'react_boundary',
      componentStack: errorInfo.componentStack || undefined,
      isFatalRender: true,
    });
    if (captured) {
      this.setState({ report: captured });
    }
  }

  handleReload = (): void => {
    window.location.reload();
  };

  handleRecover = (): void => {
    dismissCapturedError();
    this.setState({ hasError: false, report: null });
  };

  render(): React.ReactNode {
    if (this.state.hasError && this.state.report) {
      const { language, theme } = detectStoredPreferences();
      return (
        <div className="min-h-screen w-screen bg-[#151c28] text-slate-100 flex items-center justify-center p-4">
          <ErrorReportModal
            report={this.state.report}
            onClose={this.handleRecover}
            onReloadApp={this.handleReload}
            language={language}
            theme={theme}
          />
        </div>
      );
    }

    return this.props.children;
  }
}
