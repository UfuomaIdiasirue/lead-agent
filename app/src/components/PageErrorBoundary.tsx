import { Component, type ReactNode } from 'react';

/** Never a blank page: a failed page load says what to do next. */
export default class PageErrorBoundary extends Component<
  { children: ReactNode; resetKey: string },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false });
    }
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="mx-auto max-w-md space-y-4 px-4 py-16" role="alert">
        <h1 className="text-xl font-bold">This page could not load</h1>
        <p className="text-sm text-mist-300">
          This can happen right after an update, when your browser still holds
          an older copy. Reload to get the newest version. Nothing you saved is lost.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => window.location.reload()}
            className="min-h-11 rounded-lg bg-teal-500 px-4 py-2 font-semibold text-navy-950">
            Reload this page
          </button>
          <a href="/"
            className="inline-flex min-h-11 items-center rounded-lg border border-navy-600 px-4 py-2 font-semibold text-mist-200">
            Go to Homepage
          </a>
        </div>
      </div>
    );
  }
}

