import { useState } from "react";
import { createBoardLink } from "../game/board-link";
import { Modal } from "./Modal";

export function CopyBoardLink({ modeId, seed }: { modeId: string; seed: number }) {
  const [copied, setCopied] = useState(false);
  const [manualLink, setManualLink] = useState("");

  async function copyLink() {
    const link = createBoardLink(window.location.href, modeId, seed);
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
      setManualLink(link);
    }
  }

  return (
    <>
      <div>
        <button type="button" onClick={copyLink} style={{ width: "100%" }}>Copy board link</button>
        <small role="status" style={{ display: "block", color: "var(--muted)", textAlign: "center" }}>
          {copied ? "Board link copied." : ""}
        </small>
      </div>
      {manualLink ? (
        <Modal title="Board link" onClose={() => setManualLink("")}>
          <label style={{ display: "grid", gap: "0.55rem", marginTop: "0.75rem" }}>
            Copy this link to share the starting board.
            <input readOnly value={manualLink} onFocus={(event) => event.currentTarget.select()} />
          </label>
        </Modal>
      ) : null}
    </>
  );
}
