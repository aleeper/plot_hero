import { Button } from "./Button";
import { DialogHeader } from "./DialogHeader";
import { Modal } from "./Modal";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { readBoardLink, type BoardDetails } from "../game/board-link";

const LESSONS = {
  lines: "Lines",
  "solving-for-x": "Solving for x",
  parabolas: "Parabolas (vertex and width)",
  "sideways-parabolas": "Sideways parabolas",
  circles: "Circles (center and radius)",
  "ellipse-stretching": "Ellipses (stretching)",
  "ellipse-rotation": "Ellipses (rotation)",
  "parabola-rotation": "Parabolas (rotation)",
} as const;
const LESSON_IDS = Object.keys(LESSONS) as LessonId[];
const LESSON_DIRECTORY = `${import.meta.env.BASE_URL}lessons/`;
const DOCKED_LESSONS = "(min-width: 960px)";

export type LessonId = keyof typeof LESSONS;

type LessonImage = {
  src: string;
  alt: string;
};

export function readLesson(search: string): LessonId | undefined {
  const lesson = new URLSearchParams(search).get("lesson");
  return LESSON_IDS.find((id) => id === lesson);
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
  const [imagePreview, setImagePreview] = useState<(LessonImage & { trigger: HTMLElement }) | null>(null);
  const previewOpen = Boolean(imagePreview);
  const modeId = practiceBoard?.modeId;
  const seed = practiceBoard?.seed;

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    if (!open) {
      panel.close();
      return;
    }
    // Reopening the lesson as a modal would put it above the image preview.
    if (previewOpen) return;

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
  }, [open, previewOpen]);

  useLayoutEffect(() => {
    setImagePreview(null);
    if (open) navigationRef.current?.focus({ preventScroll: true });
  }, [open, lesson]);

  useLayoutEffect(() => {
    syncPracticeLink(lessonRef.current?.contentDocument, modeId, seed);
  }, [modeId, seed]);

  const page = `${LESSON_DIRECTORY}${lesson ?? "index"}.html`;

  return (
    <>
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
        <DialogHeader title={lesson ? LESSONS[lesson] : "Lessons"} titleId={titleId} closeLabel="Close lessons" onClose={onClose} />
        {lesson ? (
          <div className="grid grid-rows-[auto_minmax(0,1fr)] gap-2">
            <Button ref={navigationRef} className="justify-self-start" onClick={() => onSelect(undefined)}>All lessons</Button>
            <iframe
              ref={lessonRef}
              className="h-full min-h-0 w-full rounded-lg bg-ink"
              src={`${page}#in-game`}
              title={`${LESSONS[lesson]} lesson`}
              onLoad={(event) => {
                const lessonDocument = event.currentTarget.contentDocument;
                syncPracticeLink(lessonDocument, modeId, seed);
                lessonDocument?.addEventListener("lesson-image-open", (imageEvent) => {
                  const { detail, target } = imageEvent as CustomEvent<LessonImage>;
                  imageEvent.preventDefault();
                  setImagePreview({ ...detail, trigger: target as HTMLElement });
                });
                // Keyboard events inside the lesson do not bubble into the parent dialog.
                lessonDocument?.addEventListener("keydown", (keyEvent) => {
                  if (keyEvent.key === "Escape" && !keyEvent.defaultPrevented) {
                    keyEvent.preventDefault();
                    onClose();
                  }
                });
              }}
            />
          </div>
        ) : (
          <nav className="overflow-y-auto p-1" aria-label="Choose a lesson">
            <ul className="grid gap-2" role="list">
              {LESSON_IDS.map((id, index) => (
                <li key={id}>
                  <Button ref={index === 0 ? navigationRef : undefined} className="w-full py-2" onClick={() => onSelect(id)}>
                    <span className="w-full whitespace-normal text-left">{LESSONS[id]}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <a className="justify-self-start text-sm text-accent underline underline-offset-4" href={page} target="_blank" rel="noopener">
          {lesson ? "Open standalone lesson" : "Open standalone lessons"}
        </a>
      </dialog>
      {open && imagePreview ? (
        <Modal title="Lesson image" wide onClose={() => {
          setImagePreview(null);
          requestAnimationFrame(() => imagePreview.trigger.focus({ preventScroll: true }));
        }}>
          <img className="mt-2 block max-h-[calc(var(--game-viewport-height,100dvh)-7rem)] w-full object-contain" src={imagePreview.src} alt={imagePreview.alt} />
        </Modal>
      ) : null}
    </>
  );
}
