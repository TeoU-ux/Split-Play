import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: "",
  };

  public static getDerivedStateFromError(error: Error): State {
    let message = error.message || "Unexpected application error.";
    try {
      const parsed = JSON.parse(error.message) as { error?: string; path?: string; operationType?: string };
      if (parsed && parsed.error && parsed.operationType) {
        message = `Cloud sync issue (${parsed.operationType}${parsed.path ? ` · ${parsed.path}` : ""}): ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("SplitPlay ErrorBoundary:", error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="h-full w-full flex items-center justify-center bg-white dark:bg-black text-[#0A0A0A] dark:text-white p-6">
          <div className="max-w-md w-full border border-[#0A0A0A] dark:border-white p-6">
            <div className="text-xs font-mono-num text-[#D92626] mb-2">RUNTIME ERROR</div>
            <h1 className="font-display text-xl font-bold mb-2">Something interrupted this view</h1>
            <p className="text-xs text-[#525252] dark:text-[#A3A3A3] leading-relaxed mb-5 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold cursor-pointer"
            >
              Reload SplitPlay
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
