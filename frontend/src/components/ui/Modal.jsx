import { useEffect, useId, useRef } from "react";
import Button from "./Button.jsx";
import { CloseIcon } from "./Icons.jsx";

export default function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer = null,
}) {
  const titleId = useId();
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="modal-panel__header">
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && (
              <p className="text-sm text-secondary" style={{ marginTop: "0.25rem" }}>
                {subtitle}
              </p>
            )}
          </div>
          <Button
            ref={closeBtnRef}
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label="Close modal"
          >
            <CloseIcon size={18} />
          </Button>
        </div>

        <div className="modal-panel__body">{children}</div>

        {footer && <div className="modal-panel__footer">{footer}</div>}
      </div>
    </div>
  );
}
