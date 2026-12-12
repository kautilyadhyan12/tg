// The public pages' form field: its label, the input and a hint under it, in the form's colours (`pageFormLook.js`).
import { V } from './pageFormLook';

export function Field({ label, hint, children, htmlFor }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-[15px] font-semibold" style={{ color: V.ink }}>
        {label}
      </label>
      {children}
      {hint ? (
        <p className="text-[14px]" style={{ color: V.muted }}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
