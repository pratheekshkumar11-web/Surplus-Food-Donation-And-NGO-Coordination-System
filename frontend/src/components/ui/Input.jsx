import { useId } from "react";

export function Input({
  id,
  label,
  type = "text",
  hint,
  error,
  required = false,
  endAdornment = null,
  className = "",
  ...rest
}) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={`field ${className}`.trim()}>
      {label && (
        <label htmlFor={fieldId} className="field__label">
          {label}
          {required && (
            <span className="field__required" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      <div className="field__control-wrap">
        <input
          id={fieldId}
          type={type}
          required={required}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className={`field__control ${
            endAdornment ? "field__control--with-adornment" : ""
          }`.trim()}
          {...rest}
        />
        {endAdornment}
      </div>
      {hint && !error && (
        <span id={hintId} className="field__hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={errorId} className="field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function Select({
  id,
  label,
  options = [],
  hint,
  error,
  required = false,
  className = "",
  ...rest
}) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={`field ${className}`.trim()}>
      {label && (
        <label htmlFor={fieldId} className="field__label">
          {label}
          {required && (
            <span className="field__required" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      <select
        id={fieldId}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        className="field__control"
        {...rest}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {hint && !error && (
        <span id={hintId} className="field__hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={errorId} className="field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function Textarea({
  id,
  label,
  hint,
  error,
  required = false,
  rows = 3,
  className = "",
  ...rest
}) {
  const generatedId = useId();
  const fieldId = id || generatedId;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={`field ${className}`.trim()}>
      {label && (
        <label htmlFor={fieldId} className="field__label">
          {label}
          {required && (
            <span className="field__required" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      <textarea
        id={fieldId}
        rows={rows}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        className="field__control"
        {...rest}
      />
      {hint && !error && (
        <span id={hintId} className="field__hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={errorId} className="field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function Checkbox({ id, label, error, className = "", ...rest }) {
  const generatedId = useId();
  const fieldId = id || generatedId;

  return (
    <div className={`stack-sm ${className}`.trim()}>
      <label htmlFor={fieldId} className="checkbox-field">
        <input id={fieldId} type="checkbox" {...rest} />
        <span>{label}</span>
      </label>
      {error && (
        <span className="field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function Switch({
  id,
  label,
  description,
  checked,
  onChange,
  disabled = false,
  ...rest
}) {
  const generatedId = useId();
  const switchId = id || generatedId;

  return (
    <div className="switch-row">
      <div>
        <label htmlFor={switchId} className="field__label">
          {label}
        </label>
        {description && <p className="text-xs text-muted">{description}</p>}
      </div>
      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => {
          if (!disabled) onChange(!checked);
        }}
        className="switch-btn"
        {...rest}
      >
        <span className="switch-btn__thumb" />
      </button>
    </div>
  );
}
