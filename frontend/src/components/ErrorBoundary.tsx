import { Component, type ReactNode } from 'react';

/** Keeps the menu usable if one screen fails, instead of blanking the whole site. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mt-10 p-6 rounded-2xl border border-amber-200 bg-amber-50 text-stone-800">
        <p className="font-bold">This screen could not load.</p>
        <p className="text-sm mt-1">Reload the page to get the latest version. The other screens still work.</p>
        <button onClick={() => window.location.reload()} className="mt-3 px-4 py-2 rounded-xl bg-stone-900 text-white text-sm cursor-pointer">Reload</button>
      </div>
    );
  }
}
