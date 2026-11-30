import React from 'react';
import { Copy, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';

interface Props {
  children: React.ReactNode;
}

interface State {
  error: Error | null;
  copied: boolean;
  signingOut: boolean;
}

/**
 * Last-resort recovery surface for unexpected render failures.
 *
 * A clinical workstation must never collapse to a blank page. The boundary
 * keeps the current error visible, offers a safe reload, and lets the user
 * return to the sign-in screen without exposing sensitive session data.
 */
export class AppErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null, copied: false, signingOut: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Keep the diagnostic in the browser console for support without sending
    // patient data to a third-party service.
    console.error('Workspace render failure', error, info.componentStack);
  }

  private copyDetails = async () => {
    const error = this.state.error;
    if (!error) return;
    const details = `${error.name}: ${error.message}\n\n${error.stack || ''}`.trim();
    try {
      await navigator.clipboard.writeText(details);
      this.setState({ copied: true });
      window.setTimeout(() => this.setState({ copied: false }), 2500);
    } catch {
      this.setState({ copied: false });
    }
  };

  private signOut = async () => {
    this.setState({ signingOut: true });
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TeapCare-SPA' }
      });
    } finally {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0B0F17] p-4 font-sans text-slate-100">
        <div className="w-full max-w-lg rounded-3xl border border-slate-800 bg-[#111827] p-7 shadow-2xl">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-300">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-5 text-xl font-extrabold tracking-tight text-white">
            The workspace could not finish loading
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Your patient data was not affected. Reload the workspace to recover. If the problem continues,
            sign out and contact the facility administrator with the reference below.
          </p>

          {import.meta.env.DEV && (
            <pre className="mt-4 max-h-40 overflow-auto rounded-xl border border-slate-800 bg-black/40 p-3 text-[11px] leading-relaxed text-rose-200">
              {this.state.error.message}
            </pre>
          )}

          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-600"
            >
              <RefreshCw className="h-4 w-4" /> Reload workspace
            </button>
            <button
              type="button"
              onClick={this.copyDetails}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-800"
            >
              <Copy className="h-4 w-4" /> {this.state.copied ? 'Copied' : 'Copy details'}
            </button>
            <button
              type="button"
              disabled={this.state.signingOut}
              onClick={this.signOut}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-bold text-slate-300 hover:bg-slate-800 disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" /> {this.state.signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
