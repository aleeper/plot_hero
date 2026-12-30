import { useId, useState, type FormEvent } from "react";
import { createBoardLink, readBoardDetails, type BoardDetails } from "../game/board-link";
import { MODE_CONFIGS } from "../game/config";
import { Modal } from "./Modal";
import { SelectField } from "./SelectField";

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
        <OpenBoardDialog modeId={modeId} onClose={close} onOpen={(board) => {
          onOpen(board);
          close();
        }} />
      ) : null}
    </>
  );
}

function ShareBoardDialog({ modeId, seed, onClose }: BoardDetails & { onClose: () => void }) {
  const [copyStatus, setCopyStatus] = useState("");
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
        <p>Share the link or have players enter these details under <strong>Practice → Open board</strong>.</p>
        <dl className="board-details">
          <div><dt>Difficulty</dt><dd>{MODE_CONFIGS[modeId].label}</dd></div>
          <div><dt>Seed</dt><dd>{seed}</dd></div>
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

function OpenBoardDialog({ modeId, onClose, onOpen }: {
  modeId: string;
  onClose: () => void;
  onOpen: (board: BoardDetails) => void;
}) {
  const [error, setError] = useState("");
  const errorId = useId();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const board = readBoardDetails(String(fields.get("mode")), String(fields.get("seed")).trim());
    if (!board) {
      setError("Enter a seed from 0 to 4294967295, using digits only.");
      return;
    }

    onOpen(board);
  }

  return (
    <Modal title="Open board" onClose={onClose}>
      <form className="board-dialog" onSubmit={submit}>
        <p>Enter the difficulty and seed from a shared Practice board.</p>
        <SelectField label="Difficulty" name="mode" defaultValue={modeId}>
          {Object.values(MODE_CONFIGS).map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </SelectField>
        <label className="board-field">
          Seed
          <input
            name="seed"
            inputMode="numeric"
            autoComplete="off"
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
