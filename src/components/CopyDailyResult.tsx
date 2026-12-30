import { Button } from "./Button";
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
      <Button variant="primary" onClick={copyResult}>Copy daily result</Button>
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
            className="field mt-3 w-full resize-y font-mono text-sm"
          />
        </Modal>
      ) : null}
    </>
  );
}
