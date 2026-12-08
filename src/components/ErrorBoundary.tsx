import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected application error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('DRAINAGEX ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F9FC] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#DCE6F0] rounded-xl p-6">
            <p className="font-mono text-xs uppercase tracking-wider text-[#DC5555] mb-2">
              Runtime Recovery
            </p>
            <h2 className="font-display text-xl font-bold text-[#153B63] mb-2">
              Something interrupted the workspace
            </h2>
            <p className="text-sm text-slate-600 mb-4 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 text-sm font-medium bg-[#1677D2] text-white rounded-lg hover:bg-[#125FA8] transition-colors"
            >
              Restore Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
