import { useId, useLayoutEffect, useRef } from "react";
import { readBoardLink, type BoardDetails } from "../game/board-link";

const LESSONS = { lines: "Lines", parabolas: "Parabolas" } as const;
const LESSON_DIRECTORY = `${import.meta.env.BASE_URL}lessons/`;
const DOCKED_LESSONS = "(min-width: 960px)";

export type LessonId = keyof typeof LESSONS;

export function readLesson(search: string): LessonId | undefined {
  const lesson = new URLSearchParams(search).get("lesson");
  if (lesson === "lines" || lesson === "parabolas") return lesson;
}

function syncPracticeLink(document: Document | null | undefined, modeId?: string, seed?: number) {
  const link = document?.querySelector<HTMLAnchorElement>(".practice-board");
  if (!link) return;
  const board = readBoardLink(new URL(link.href).search);
  link.toggleAttribute("data-offer-board", Boolean(board && (board.modeId !== modeId || board.seed !== seed)));
}

export function LessonPanel({ open, lesson, practiceBoard, onSelect, onClose }: {
  open: boolean;
  lesson: LessonId | undefined;
  practiceBoard: BoardDetails | undefined;
  onSelect: (lesson: LessonId | undefined) => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDialogElement>(null);
  const lessonRef = useRef<HTMLIFrameElement>(null);
  const navigationRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const modeId = practiceBoard?.modeId;
  const seed = practiceBoard?.seed;

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    if (!open) {
      panel.close();
      return;
    }

    const docked = window.matchMedia(DOCKED_LESSONS);
    function placePanel() {
      if (!panel) return;
      if (panel.open && panel.matches(":modal") === !docked.matches) return;
      panel.close();
      if (docked.matches) panel.show();
      else panel.showModal();
    }

    placePanel();
    docked.addEventListener("change", placePanel);
    return () => docked.removeEventListener("change", placePanel);
  }, [open]);

  useLayoutEffect(() => {
    if (open) navigationRef.current?.focus({ preventScroll: true });
  }, [open, lesson]);

  useLayoutEffect(() => {
    syncPracticeLink(lessonRef.current?.contentDocument, modeId, seed);
  }, [modeId, seed]);

  const page = `${LESSON_DIRECTORY}${lesson ?? "index"}.html`;

  return (
    <dialog
      ref={panelRef}
      id="lesson-panel"
      className="lesson-panel"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <div className="modal-header">
        <strong id={titleId}>{lesson ? LESSONS[lesson] : "Lessons"}</strong>
        <button type="button" aria-label="Close lessons" onClick={onClose}>×</button>
      </div>
      {lesson ? (
        <div className="lesson-reading">
          <button ref={navigationRef} type="button" onClick={() => onSelect(undefined)}>All lessons</button>
          <iframe
            ref={lessonRef}
            className="lesson-content"
            src={`${page}#in-game`}
            title={`${LESSONS[lesson]} lesson`}
            onLoad={(event) => {
              const lessonDocument = event.currentTarget.contentDocument;
              syncPracticeLink(lessonDocument, modeId, seed);
              // Keyboard events inside the lesson do not bubble into the parent dialog.
              lessonDocument?.addEventListener("keydown", (keyEvent) => {
                if (keyEvent.key === "Escape") {
                  keyEvent.preventDefault();
                  onClose();
                }
              });
            }}
          />
        </div>
      ) : (
        <nav className="lesson-choices" aria-label="Choose a lesson">
          {(["lines", "parabolas"] as const).map((id) => (
            <button key={id} ref={id === "lines" ? navigationRef : undefined} type="button" onClick={() => onSelect(id)}>
              {LESSONS[id]}
            </button>
          ))}
        </nav>
      )}
      <a className="lesson-page-link" href={page} target="_blank" rel="noopener">
        {lesson ? "Open standalone lesson" : "Open standalone lessons"}
      </a>
    </dialog>
  );
}
