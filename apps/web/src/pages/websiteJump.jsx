import { lessMotion } from './websiteMotion';

/** A link to a part of the page: it scrolls there, in the page or in the preview's frame, and leaves the address alone. A device
 *  that asks for less motion is there at once. */
export default function Jump({ to, className, children }) {
  return (
    <a
      href={`#${to}`}
      className={className}
      onClick={(e) => {
        e.preventDefault();
        document.getElementById(to)?.scrollIntoView?.({ behavior: lessMotion() ? 'instant' : 'smooth', block: 'start' });
      }}
    >
      {children}
    </a>
  );
}
