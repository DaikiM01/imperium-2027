import React from 'react';

/** Keeps a malformed private record or a failed lazy module inside its own panel. */
export class AcademyErrorBoundary extends React.Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error(`[IMPERIUM] ${this.props.label || 'Academy'} failed to render`, error, info?.componentStack || '');
  }

  render() {
    if (this.state.error) {
      if (typeof this.props.fallback === 'function') return this.props.fallback(this.state.error);
      return <section className="academy-render-error panel" role="alert">
        <span className="eyebrow">PRIVATE CONTENT PRESERVED</span>
        <strong>{this.props.label || 'This Academy section'} could not be displayed.</strong>
        <p>Your saved content has not been changed. Move to another Academy section and return after the issue is corrected.</p>
      </section>;
    }
    return this.props.children;
  }
}
