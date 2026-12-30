import { say } from '../../utils/ownWords';

/** The box for the person's own name, in the form that asks it (`useOwnName`). `onTyped`: clears what was said of the last try. */
export default function OwnNameField({ own, disabled = false, autoFocus = false, onTyped = () => undefined }) {
  return (
    <label className="c-field">
      <span className="c-label">Your name</span>
      <input
        type="text"
        className="c-input"
        autoComplete="name"
        autoFocus={autoFocus}
        maxLength={100}
        value={own.typed}
        disabled={disabled}
        onChange={(e) => {
          own.setTyped(e.target.value);
          onTyped();
        }}
      />
      <span className="c-hint">{say('Your team and your members see it.')}</span>
    </label>
  );
}
