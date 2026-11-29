// A section of Settings in the third look (V11-a). Its state reaches the side list through
// `settingsSectionState.js`.

/** A section in the third look: its title, the sentence under it, and its body. */
export function SettingsCard({ title, sub, children }) {
  return (
    <section className="c-card c-set-card">
      <div className="c-set-card-h">
        <h2 className="c-h2">{title}</h2>
        {sub ? <p className="c-s14 c-t2">{sub}</p> : null}
      </div>
      <div className="c-set-card-b">{children}</div>
    </section>
  );
}
