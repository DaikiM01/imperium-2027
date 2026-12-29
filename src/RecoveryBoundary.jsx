import React from 'react';

/** Keeps a failed view inside the application and preserves its account data. */
export class RecoveryBoundary extends React.Component {
  state = { error: null, attempt: 0 };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error(`[IMPERIUM] ${this.props.label || 'Application section'} render failed`, error, info?.componentStack || '');
  }

  retry = () => this.setState(state => ({ error: null, attempt: state.attempt + 1 }));

  render() {
    const { error, attempt } = this.state;
    if (error) return <section className="recovery-panel panel" role="alert" aria-live="assertive">
      <span className="eyebrow">SECTION INTERRUPTED</span>
      <h2>{this.props.label || 'This section'} could not be displayed.</h2>
      <p>Your saved information has not been changed. Retry the section or continue to the Command Center.</p>
      <div className="recovery-actions">
        <button type="button" className="outline-button" onClick={this.retry}>Retry section</button>
        {this.props.onNavigate && <button type="button" className="outline-button" onClick={() => {
          try { this.props.onNavigate(); } catch (navigationError) { console.error('[IMPERIUM] Recovery navigation failed', navigationError); }
        }}>{this.props.navigationLabel || 'Go to Command Center'}</button>}
      </div>
      <details><summary>Technical details</summary><pre>{String(error?.message || error)}</pre></details>
    </section>;
    return <React.Fragment key={attempt}>{this.props.children}</React.Fragment>;
  }
}
