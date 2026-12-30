import { useState } from "react";
import { Modal } from "./Modal";

export function CopyDailyResult({ result, onCopy }: { result: string; onCopy: () => void }) {
  const [copied, setCopied] = useState(false);
  const [showResult, setShowResult] = useState(false);

  async function copyResult() {
    try {
      await navigator.clipboard.writeText(result);
      setCopied(true);
      onCopy();
    } catch {
      setShowResult(true);
    }
  }

  return (
    <>
      <button type="button" onClick={copyResult}>Copy daily result</button>
      {copied ? <small role="status">Result copied.</small> : null}
      {showResult ? (
        <Modal title="Daily result" onClose={() => setShowResult(false)}>
          <textarea
            aria-label="Daily result to copy"
            readOnly
            rows={5}
            value={result}
            onFocus={(event) => event.currentTarget.select()}
            onCopy={onCopy}
            style={{ width: "100%", marginTop: "0.75rem" }}
          />
        </Modal>
      ) : null}
    </>
  );
}
