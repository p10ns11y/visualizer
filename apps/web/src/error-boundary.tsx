import { Button } from "@ui-sdk/react/button";
import {
  Component,
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type LazyExoticComponent,
  type ReactNode,
} from "react";
import { errorCopy } from "./error-copy.js";
import { clearForceError } from "./force-error.js";

const ReloadContext = createContext<() => void>(() => undefined);

export function useReloadApp(): () => void {
  return useContext(ReloadContext);
}

export function ErrorPanel({
  action,
  onAction,
  scope,
}: {
  action: "Reload" | "Retry";
  onAction: () => void;
  scope: "app" | "view";
}) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const transition = (document as Document & { activeViewTransition?: { skipTransition: () => void } }).activeViewTransition;
    transition?.skipTransition();
  }, []);
  useEffect(() => {
    button.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="error-panel" role="alert" data-error-boundary={scope} data-slot="error-panel">
      <p>{errorCopy}</p>
      <Button
        type="button"
        ref={button}
        data-action={action === "Reload" ? "reload" : "retry"}
        onClick={() => onAction()}
      >
        {action}
      </Button>
    </div>
  );
}

type BoundaryProps = {
  children: ReactNode;
  scope: "app" | "view";
  action: "Reload" | "Retry";
  onAction: () => void;
};

type BoundaryState = { failed: boolean };

export class ErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.scope === "app") {
      return (
        <div className="screen error-shell" data-screen="error">
          <header className="topbar">
            <h1>Visualizer</h1>
          </header>
          <ErrorPanel action={this.props.action} onAction={this.props.onAction} scope="app" />
        </div>
      );
    }
    return <ErrorPanel action={this.props.action} onAction={this.props.onAction} scope={this.props.scope} />;
  }
}

export function Root({ children }: { children: ReactNode }) {
  const [generation, setGeneration] = useState(0);
  const reload = () => {
    clearForceError();
    setGeneration((value) => value + 1);
  };
  return (
    <ReloadContext.Provider value={reload}>
      <ErrorBoundary key={generation} scope="app" action="Reload" onAction={reload}>
        {children}
      </ErrorBoundary>
    </ReloadContext.Provider>
  );
}

export function LazyBoundary<P extends object>({
  load,
  view,
  fallback,
  props,
}: {
  load: () => Promise<{ default: ComponentType<P> }>;
  view?: LazyExoticComponent<ComponentType<P>>;
  fallback: ReactNode;
  props: P;
}) {
  const reload = useReloadApp();
  const [attempt, setAttempt] = useState(0);
  const View = useMemo(() => (attempt === 0 && view ? view : lazy(load)), [attempt, load, view]);
  async function retry() {
    try {
      await load();
      setAttempt((value) => value + 1);
    } catch {
      reload();
    }
  }
  return (
    <ErrorBoundary key={attempt} scope="view" action="Retry" onAction={() => void retry()}>
      <Suspense fallback={fallback}>
        <View {...props} />
      </Suspense>
    </ErrorBoundary>
  );
}

