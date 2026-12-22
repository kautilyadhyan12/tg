/** A link to a part of the page: it scrolls there, in the page or in the preview's frame, and leaves the address alone. */
export default function Jump({ to, className, children }) {
  return (
    <a
      href={`#${to}`}
      className={className}
      onClick={(e) => {
        e.preventDefault();
        document.getElementById(to)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      }}
    >
      {children}
    </a>
  );
}
