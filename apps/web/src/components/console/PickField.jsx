import PickList from './PickList';

/** A `PickList` under its name. Never a <label>: pressing the name of a row of chips would pick the first of them.
 *  `hint`: a line under it. The rest is `PickList`'s. */
export default function PickField({ label, hint = null, className = '', style, ...pick }) {
  return (
    <div className={`c-field ${className}`.trim()} style={style}>
      <span className="c-label" aria-hidden="true">
        {label}
      </span>
      <PickList label={label} {...pick} />
      {hint !== null ? <span className="c-hint">{hint}</span> : null}
    </div>
  );
}
