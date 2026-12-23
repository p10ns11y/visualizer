import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button, ErrorFallbackCard } from "@/ui";

type ErrorBoundaryProps = {
  children: ReactNode;
  onReset?: () => void;
  onReload?: () => void;
};

type ErrorBoundaryState = {
  error: Error | null;
};

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo): void {}

  private handleReset = () => {
    this.setState({ error: null });
    this.props.onReset?.();
  };

  private handleReload = () => {
    if (this.props.onReload) {
      this.props.onReload();
      return;
    }
    window.location.reload();
  };

  override render() {
    if (!this.state.error) return this.props.children;
    const message =
      this.state.error.message || "The workspace hit an unexpected error. Your saved sessions remain in this browser.";
    return (
      <main
        data-slot="error-boundary-fallback"
        className="flex min-h-dvh w-full items-center justify-center bg-background p-6 text-foreground"
      >
        <div className="grid w-full max-w-md gap-3">
          <ErrorFallbackCard
            title="Something went wrong"
            description={message}
            actionLabel="Reset view"
            onAction={this.handleReset}
          />
          <div className="flex justify-end">
            <Button variant="outline" size="sm" type="button" onClick={this.handleReload}>
              Reload
            </Button>
          </div>
        </div>
      </main>
    );
  }
}
