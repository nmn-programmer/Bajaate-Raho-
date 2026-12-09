'use client';

/*
 * Render the Workspace Error Boundary interface in the shared interface elements area.
 * Show this component’s content and handle its user actions.
 * Used by `components/workspace/WorkspaceViewTransition.tsx`; imports `components/ui/Button.tsx`.
 */

import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from './Button';

interface WorkspaceErrorBoundaryProps {
  viewKey: string;
  onReset?: () => void;
  children: React.ReactNode;
}

interface WorkspaceErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  failedViewKey: string;
}

export class WorkspaceErrorBoundary extends React.Component<
  WorkspaceErrorBoundaryProps,
  WorkspaceErrorBoundaryState
> {
  constructor(props: WorkspaceErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      failedViewKey: '',
    };
  }

  static getDerivedStateFromError(error: Error): Partial<WorkspaceErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error in this view.',
    };
  }

  componentDidCatch(error: Error) {
    console.error(`[WorkspaceErrorBoundary:${this.props.viewKey}]`, error);
    this.setState({ failedViewKey: this.props.viewKey });
  }

  componentDidUpdate(prevProps: WorkspaceErrorBoundaryProps) {
    if (this.state.hasError && prevProps.viewKey !== this.props.viewKey) {
      this.setState({ hasError: false, errorMessage: '', failedViewKey: '' });
    }
  }

  handleRecover = () => {
    this.props.onReset?.();
    this.setState({ hasError: false, errorMessage: '', failedViewKey: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-[320px] w-full items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl border border-rose-500/30 bg-slate-900/95 p-6 text-center space-y-4 shadow-xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400 border border-rose-500/30">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-white">Unable to display this view</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                {this.state.errorMessage}
              </p>
            </div>
            <div className="flex justify-center pt-1">
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={this.handleRecover}
                leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Recover View
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
