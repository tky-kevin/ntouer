import { cloneElement, useId, type ReactElement } from 'react';

type Control = {
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
};

/** Hints are optional. Validation stays with the form that owns the data. */
export function FormField({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactElement<Control>;
}) {
  const generatedId = useId();
  const id = children.props.id || generatedId;
  const description = error || hint;
  const describedBy =
    [children.props['aria-describedby'], description && `${id}-help`].filter(Boolean).join(' ') ||
    undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, {
        id,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : children.props['aria-invalid'],
      })}
      {description && (
        <small
          id={`${id}-help`}
          className={error ? 'error-note' : 'secondary'}
          role={error ? 'alert' : undefined}
        >
          {description}
        </small>
      )}
    </div>
  );
}
