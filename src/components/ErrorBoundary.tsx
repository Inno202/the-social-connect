import { Component, type ErrorInfo, type ReactNode } from 'react';
import { isReloadFixable, isStaleFileError, reloadOnce } from '../lib/updates';
import { reportError } from '../lib/errorLog';

interface State { error: unknown }

/** Shown instead of a page that crashed. After a new release it quietly reloads onto the new version.
 *  `resetKey` (the address) clears the error when the person moves to another page. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: unknown): State {
    return { error };
  }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    if (isReloadFixable(error)) { reloadOnce(); return; }
    reportError('page', error, info.componentStack ?? '');
  }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    const stale = isReloadFixable(this.state.error);
    return (
      <div className="wrap py-20 md:py-28" role="alert">
        <div className="max-w-xl mx-auto text-center">
          <h1 className="t-title">{stale ? <>Updating the <span className="text-leaf">site</span></> : <>Something went <span className="text-leaf">wrong</span></>}</h1>
          <p className="mt-4 t-lead mx-auto">
            {stale ? (isStaleFileError(this.state.error) ? 'A newer version of the site is out. If this page does not refresh by itself, tap Reload.' : 'Reconnecting after a break. If this page does not refresh by itself, tap Reload.') : 'This page ran into a problem. Reload to try again; your cart and tickets are safe.'}
          </p>
          <button type="button" className="btn btn-primary btn-lg mt-8" onClick={() => window.location.reload()}>Reload</button>
        </div>
      </div>
    );
  }
}
