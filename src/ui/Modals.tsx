import { useEffect, useRef, type ReactNode } from "react";

/**
 * Shared modal shell for the lobby (purchase receipt, coming-soon notice). Dims the page with
 * a plum wash, traps Escape and returns focus to the trigger on close.
 */
export function Modal({
  open,
  onClose,
  labelledBy,
  className = "",
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  className?: string;
  children: ReactNode;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    const focusable = cardRef.current?.querySelector<HTMLElement>("button, [href], [tabindex]");
    (focusable ?? cardRef.current)?.focus();
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      previous?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="modal-scrim" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div
        ref={cardRef}
        className={`modal-card ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * "COMING SOON" notice for everything premium. The game has no payment code and no external
 * links: Donor Dollars and the premium pass lane are shown, never sold.
 */
export function ComingSoonModal({
  open,
  onClose,
  variant = "donor",
}: {
  open: boolean;
  onClose: () => void;
  variant?: "donor" | "premium";
}) {
  const premium = variant === "premium";
  return (
    <Modal open={open} onClose={onClose} labelledBy="coming-soon-title" className="coming-soon-card">
      <header className="coming-soon-head">
        <p className="micro-label">From the finance office</p>
        <h2 id="coming-soon-title" className="coming-soon-title">
          {premium ? "The full trail is not open yet" : "Donor Dollars are not on sale"}
        </h2>
      </header>
      <div className="coming-soon-stamp" aria-hidden="true">
        <span>COMING</span>
        <span>SOON</span>
      </div>
      <div className="coming-soon-body">
        <p>
          {premium
            ? "The Premium lane of the Campaign Trail Pass stays locked in this build. Every preview reward is shown on the pass map, but nothing can be bought."
            : "Donor Dollars are a display-only premium currency. There is no checkout, no card form and no outside link in this build."}
        </p>
        <ul className="coming-soon-list">
          <li>No payment code exists in this build.</li>
          <li>No loot boxes, no random rewards, no real-money links.</li>
          <li>Every purchase in the Campaign Store uses earnable Campaign Cash.</li>
        </ul>
      </div>
      <footer className="coming-soon-foot">
        <button type="button" className="btn-ink" onClick={onClose}>
          Back to the trail
        </button>
      </footer>
    </Modal>
  );
}
