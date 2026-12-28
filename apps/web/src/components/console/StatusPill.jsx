import { Children } from 'react';

/** A status: a coloured pill with a dot (from `console.css`) and always its word. With no word it is not drawn. */
export default function StatusPill({ tone = 'plain', className = '', children, ...rest }) {
  const said = Children.toArray(children).some((part) => typeof part !== 'string' || part.trim() !== '');
  if (!said) return null;
  return (
    <span className={`c-tag c-tag-${tone}${className === '' ? '' : ` ${className}`}`} {...rest}>
      <span className="c-ell">{children}</span>
    </span>
  );
}
