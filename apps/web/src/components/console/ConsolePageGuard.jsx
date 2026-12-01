import { Component } from 'react';

// The console's one guard around the page inside its frame (M2): a page that fails while it is
// drawn shows this card in its place, and the menu, the top bar and the rest of the frame stay.
// Without it one failing page blanked the whole console until a reload. It clears itself when
// staff go to another page (`resetKey`), so the menu is a way out as well as Reload.

export const PAGE_FAILED_LINE = 'This page could not be shown. Reload the page.';

export default class ConsolePageGuard extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(before) {
    if (this.state.failed && before.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="c-card px-4 py-4 md:px-5 flex flex-col items-start gap-3" role="alert" data-testid="console-page-failed">
        <p className="c-s15 c-w6 c-t1 m-0">{PAGE_FAILED_LINE}</p>
        <button type="button" className="c-btn c-btn-p" onClick={() => (this.props.reload ?? (() => window.location.reload()))()}>
          Reload
        </button>
      </section>
    );
  }
}
