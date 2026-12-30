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
      <button type="button" aria-haspopup="dialog" onClick={() => setDialog("share")}>Share board</button>
      <button type="button" aria-haspopup="dialog" onClick={() => setDialog("open")}>Open board</button>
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
      <div className="board-dialog">
        <p>Share the link or have players enter the code under <strong>Practice → Open board</strong>.</p>
        <dl className="board-code">
          <dt>Board code</dt>
          <dd>{code}</dd>
        </dl>
        <label className="board-field">
          Board link
          <textarea value={link} rows={2} readOnly onFocus={(event) => event.currentTarget.select()} />
        </label>
        <div className="board-dialog__actions">
          <button type="button" onClick={copyLink}>Copy link</button>
          <span role="status">{copyStatus}</span>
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
      <form className="board-dialog" onSubmit={submit}>
        <p>Enter the code shown in <strong>Share board</strong>.</p>
        <label className="board-field">
          Board code
          <input
            className="board-code-input"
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
        {error ? <p id={errorId} className="board-error" role="alert">{error}</p> : null}
        <button type="submit">Open board</button>
      </form>
    </Modal>
  );
}
