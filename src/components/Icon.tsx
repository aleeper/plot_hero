const icons = {
  mark: <path d="M3 3v18h18M5 16c2 0 3-10 6-10s3 11 6 11c1.5 0 3-2 4-5" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18m-13 5h2m4 0h2" /></>,
  book: <path d="M12 6v15m0-15C9 3 5 3 3 4v15c3-1 6 0 9 2 3-2 6-3 9-2V4c-2-1-6-1-9 2Z" />,
  chart: <path d="M4 4v16h16M9 15v-3m5 3V8m5 7V5" />,
  settings: <><path d="M10 3h4l.6 2.6 2 .9L19 5.4l2 3.5-1.9 1.8v2.6l1.9 1.8-2 3.5-2.4-1.1-2 .9L14 21h-4l-.6-2.6-2-.9L5 18.6l-2-3.5 1.9-1.8v-2.6L3 8.9l2-3.5 2.4 1.1 2-.9L10 3Z" /><circle cx="12" cy="12" r="3" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 1-1 1.7m0 3h.01" /></>,
  undo: <path d="M8 4 4 8l4 4M4 8h9a6 6 0 0 1 0 12h-2" />,
  history: <path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6" />,
  brush: <path d="M10 9V4a2 2 0 0 1 4 0v5M4 9h16v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V9Zm0 5h16M9 17v4m6-4v4" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  link: <path d="m10 13 4-4m-7 2-2 2a4 4 0 0 0 6 6l2-2m-2-10 2-2a4 4 0 0 1 6 6l-2 2" />,
  folder: <path d="M3 18V6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v2M3 18l3-8h16l-3 8a2 2 0 0 1-2 1H5a2 2 0 0 1-2-1Z" />,
  plot: <path d="M5 12h14m-6-6 6 6-6 6" />,
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>,
};

export function Icon({ name, className = "size-4" }: { name: keyof typeof icons; className?: string }) {
  return (
    <svg aria-hidden="true" className={`shrink-0 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {icons[name]}
    </svg>
  );
}
