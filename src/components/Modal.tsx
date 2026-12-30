import { useId, useLayoutEffect, useRef, type ReactNode } from "react";

export function Modal({ title, onClose, children, sheet = false }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  sheet?: boolean;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={sheet ? "modal-frame modal-frame--sheet" : "modal-frame"}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <strong id={titleId}>{title}</strong>
          <button type="button" aria-label={`Close ${title.toLowerCase()}`} onClick={onClose}>
            x
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
