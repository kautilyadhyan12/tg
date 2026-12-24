import { lessMotion } from './websiteMotion';

/** A link to a part of the page: it scrolls there, in the page or in the preview's frame, and leaves the address alone. A device
 *  that asks for less motion is there at once. `aside`: for the eye and a finger alone, where the page has the same link
 *  elsewhere for the keyboard and for a screen reader. */
export default function Jump({ to, className, aside = false, children }) {
  return (
    <a
      href={`#${to}`}
      className={className}
      tabIndex={aside ? -1 : undefined}
      onClick={(e) => {
        e.preventDefault();
        document.getElementById(to)?.scrollIntoView?.({ behavior: lessMotion() ? 'instant' : 'smooth', block: 'start' });
      }}
    >
      {children}
    </a>
  );
}
