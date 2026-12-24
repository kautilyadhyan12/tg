import { Clock, MapPin } from 'lucide-react';
import Jump from './websiteJump';
import { closingWords } from './websiteStory';

// WHAT EVERY MOVING DESIGN'S FIRST SCREEN AND LAST PICTURE SAY (ROADMAP Stage 2 item 29, Q13; spec Part 3 §16.11): the business's
// own headline or name with its town and today's hours, as the still looks' top has them, and the way to begin.

/** The headline is the big line, with the business's name over it; with none, the name is. */
export function TopTitle({ page, today }) {
  const headline = page.headline ?? '';
  return (
    <div className="pg-title">
      {headline !== '' ? (
        <>
          <p className="pg-kicker">{page.name}</p>
          <h1 className="pg-name pg-headline">{headline}</h1>
        </>
      ) : (
        <h1 className="pg-name">{page.name}</h1>
      )}
      {page.city || today !== null ? (
        <p className="pg-meta">
          {page.city ? (
            <span>
              <MapPin aria-hidden="true" className="pg-ic" /> {page.city}
            </span>
          ) : null}
          {today !== null ? (
            <span>
              <Clock aria-hidden="true" className="pg-ic" /> {today}
            </span>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/** The words beside the last picture, and their button. */
export function CloseWords({ page, memberships }) {
  const { title, line, button, to } = closingWords({ name: page.name, memberships });
  return (
    <div className="pg-close-words">
      <h2 className="pg-h2">{title}</h2>
      {line !== null ? <p className="pg-text">{line}</p> : null}
      {button !== null ? (
        <Jump to={to} className="pg-btn">
          {button}
        </Jump>
      ) : null}
    </div>
  );
}
