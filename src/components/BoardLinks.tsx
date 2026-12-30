import { Button } from "./Button";
import { Icon } from "./Icon";
import { useId, useState, type FormEvent } from "react";
import { createBoardCode, createBoardLink, readBoardCode, type BoardDetails } from "../game/board-link";
import { Modal } from "./Modal";

export function BoardLinks({ modeId, seed, onOpen }: BoardDetails & {
  onOpen: (board: BoardDetails) => void;
}) {
  const [dialog, setDialog] = useState<"share" | "open">();
  const close = () => setDialog(undefined);

  return (
    <>
      <Button variant="ghost" size="compact" className="max-sm:px-1 short-landscape:px-0.5" aria-haspopup="dialog" onClick={() => setDialog("share")}><Icon name="link" className="hidden size-4 sm:block short-landscape:hidden" /> Share board</Button>
      <Button variant="ghost" size="compact" className="max-sm:px-1 short-landscape:px-0.5" aria-haspopup="dialog" onClick={() => setDialog("open")}><Icon name="folder" className="hidden size-4 sm:block short-landscape:hidden" /> Open board</Button>
      {dialog === "share" ? <ShareBoardDialog modeId={modeId} seed={seed} onClose={close} /> : null}
      {dialog === "open" ? (
        <OpenBoardDialog onClose={close} onOpen={(board) => {
          onOpen(board);
          close();
        }} />
      ) : null}
    </>
  );
}

function ShareBoardDialog({ modeId, seed, onClose }: BoardDetails & { onClose: () => void }) {
  const [copyStatus, setCopyStatus] = useState("");
  const code = createBoardCode(modeId, seed);
  const link = createBoardLink(window.location.href, modeId, seed);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopyStatus("Link copied.");
    } catch {
      setCopyStatus("Select the board link above and copy it manually.");
    }
  }

  return (
    <Modal title="Share board" onClose={onClose}>
      <div className="mt-3 grid gap-3 text-sm">
        <p>Share the link or have players enter the code under <strong>Practice → Open board</strong>.</p>
        <dl className="rounded-lg border border-line bg-surface px-3 py-2">
          <dt className="text-xs text-muted">Board code</dt>
          <dd className="font-mono text-xl font-bold wrap-anywhere text-accent">{code}</dd>
        </dl>
        <label className="grid gap-1.5 font-semibold">
          Board link
          <textarea className="field min-w-0 resize-y font-mono font-normal" value={link} rows={2} readOnly onFocus={(event) => event.currentTarget.select()} />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={copyLink}>Copy link</Button>
          <span className="text-muted" role="status">{copyStatus}</span>
        </div>
      </div>
    </Modal>
  );
}

function OpenBoardDialog({ onClose, onOpen }: {
  onClose: () => void;
  onOpen: (board: BoardDetails) => void;
}) {
  const [error, setError] = useState("");
  const errorId = useId();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const board = readBoardCode(String(fields.get("code") ?? ""));
    if (!board) {
      setError("Check the letter and all ten digits, including the leading zeros.");
      return;
    }

    onOpen(board);
  }

  return (
    <Modal title="Open board" onClose={onClose}>
      <form className="mt-3 grid gap-3 text-sm" onSubmit={submit}>
        <p>Enter the code shown in <strong>Share board</strong>.</p>
        <label className="grid gap-1.5 font-semibold">
          Board code
          <input
            className="field min-h-(--control-size) min-w-0 font-mono font-normal"
            name="code"
            placeholder="N-00000-01856"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            required
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={() => setError("")}
          />
        </label>
        {error ? <p id={errorId} className="text-danger" role="alert">{error}</p> : null}
        <Button variant="primary" type="submit" className="justify-self-start">Open board</Button>
      </form>
    </Modal>
  );
}
