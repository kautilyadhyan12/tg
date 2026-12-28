import { PAGE_ICONS } from './consoleIcons';

/** A page with nothing on it yet: its picture from the menu in its part's colour, its first sentence as the title, the
 *  rest under it, and the button that starts it (`children`), where there is one. Drawn inside the page's own box. */
export default function EmptyPage({ page, icon: Icon = PAGE_ICONS[page], words, note = null, testId, children = null }) {
  const end = words.indexOf('. ');
  const title = end === -1 ? words : words.slice(0, end + 1);
  const rest = [end === -1 ? '' : words.slice(end + 2), note ?? ''].filter((w) => w !== '');
  return (
    <div className="c-empty">
      <span className="c-empty-ic" aria-hidden="true">
        <Icon size={28} />
      </span>
      <div className="c-empty-words" data-testid={testId}>
        <p className="c-empty-t">{title}</p>
        {rest.map((line) => (
          <p key={line} className="c-s15 c-t2 m-0">
            {line}
          </p>
        ))}
      </div>
      {children}
    </div>
  );
}
