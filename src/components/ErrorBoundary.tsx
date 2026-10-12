import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children?: ReactNode;
  fallback?: ReactNode;
  name?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null
    };
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(`[ErrorBoundary:${this.props.name || 'Generic'}] Uncaught error:`, error, errorInfo);
    try {
      localStorage.setItem('cb_last_ui_error', `[${this.props.name || 'Generic'}] ${error?.message}\n${error?.stack}`);
    } catch {}
  }

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return (
        <div className="p-5 bg-red-50/60 border border-red-200 rounded-2xl flex flex-col items-center text-center space-y-3 shadow-xs">
          <span className="text-2xl">⚠️</span>
          <h4 className="text-xs font-bold text-red-800 uppercase tracking-wider">
            {this.props.name || 'Component'} Section Recovery
          </h4>
          <p className="text-[11px] font-mono text-red-700 max-w-sm leading-normal bg-red-100/60 p-2 rounded-lg border border-red-200">
            {this.state.error?.message || 'Section initialization notice. Re-syncing component state...'}
          </p>
          <button
            onClick={() => {
              this.setState({ hasError: false, error: null });
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new Event('resize'));
              }
            }}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] rounded-xl transition-all shadow-sm cursor-pointer active:scale-95"
          >
            Retry & Re-Sync Section
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
