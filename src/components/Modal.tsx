import { DialogHeader } from "./DialogHeader";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";

export function Modal({ title, onClose, children, anchor, wide = false }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  anchor?: HTMLElement;
  wide?: boolean;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    dialog.showModal();

    let resizeObserver: ResizeObserver | undefined;
    if (anchor) {
      const positionPanel = () => {
        const frame = dialog.getBoundingClientRect();
        const trigger = anchor.getBoundingClientRect();
        dialog.style.setProperty("--anchor-left", `${trigger.left - frame.left}px`);
        dialog.style.setProperty("--anchor-bottom", `${frame.bottom - trigger.top}px`);
      };

      positionPanel();
      resizeObserver = new ResizeObserver(positionPanel);
      resizeObserver.observe(dialog, { box: "border-box" });
    }

    return () => {
      resizeObserver?.disconnect();
      dialog.close();
    };
  }, [anchor]);

  return (
    <dialog
      ref={dialogRef}
      className={anchor ? "modal-frame modal-frame--anchored" : "modal-frame"}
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
      <div className={`max-h-full w-full overflow-auto overscroll-contain rounded-2xl border border-line bg-panel px-4 pb-4 pt-3 shadow-2xl ${wide ? "max-w-6xl" : "max-w-md"}`}>
        <DialogHeader title={title} titleId={titleId} onClose={onClose} />
        {children}
      </div>
    </dialog>
  );
}
