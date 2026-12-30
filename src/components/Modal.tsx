import { DialogHeader } from "./DialogHeader";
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
      className={`modal-frame ${sheet ? "open:items-end" : ""}`}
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
      <div className="max-h-full w-full max-w-md overflow-auto overscroll-contain rounded-2xl border border-line bg-panel p-4 shadow-2xl">
        <DialogHeader title={title} titleId={titleId} onClose={onClose} />
        {children}
      </div>
    </dialog>
  );
}
