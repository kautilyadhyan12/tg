import { Fragment } from 'react';
import { emailParts, phoneGroups } from './contactParts';

/** A phone number in its groups, on one line. The space between them is drawn, never typed (`contactParts.js`). */
export function PhoneText({ phone }) {
  const groups = phoneGroups(phone);
  if (groups.length === 1) return phone;
  return (
    <span className="c-phone">
      {groups.map((group, i) => (
        <span key={i}>{group}</span>
      ))}
    </span>
  );
}

/** An email address that goes on to the next line only at its @ or a dot. */
export function EmailText({ email }) {
  return emailParts(email).map((part, i) => (
    <Fragment key={i}>
      {i > 0 ? <wbr /> : null}
      {part}
    </Fragment>
  ));
}
