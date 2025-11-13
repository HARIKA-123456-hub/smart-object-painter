import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[ERROR-BOUNDARY] Caught error:', error);
    console.error('[ERROR-BOUNDARY] Error name:', error.name);
    console.error('[ERROR-BOUNDARY] Error message:', error.message);
    console.error('[ERROR-BOUNDARY] Error stack:', error.stack);
    console.error('[ERROR-BOUNDARY] Component stack:', errorInfo.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-white p-12">
          <div className="max-w-2xl mx-auto">
            <h1 className="text-2xl font-bold text-red-600 mb-4">Something went wrong</h1>
            <p className="text-muted-foreground mb-4">
              An error occurred while processing your request. Please refresh the page and try again.
            </p>
            {this.state.error && (
              <details className="mt-4 p-4 bg-gray-100 rounded">
                <summary className="cursor-pointer font-medium">Error Details</summary>
                <div className="mt-2 text-xs overflow-auto space-y-2">
                  <div><strong>Error:</strong> {this.state.error.name}</div>
                  <div><strong>Message:</strong> {this.state.error.message}</div>
                  {this.state.error.stack && (
                    <div>
                      <strong>Stack:</strong>
                      <pre className="mt-1 whitespace-pre-wrap text-xs">{this.state.error.stack}</pre>
                    </div>
                  )}
                </div>
              </details>
            )}
            <button
              onClick={() => {
                window.location.reload();
              }}
              className="mt-4 px-4 py-2 bg-primary text-white rounded-lg"
            >
              Refresh Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

