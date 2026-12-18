const base = { viewBox: '0 0 24 24', 'aria-hidden': true } as const;

export const IconBack = () => (
  <svg width="18" height="18" {...base} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M15 5l-7 7 7 7" />
  </svg>
);

export const IconStart = () => (
  <svg width="22" height="22" {...base} fill="currentColor">
    <path d="M6 5h2v14H6zM20 5v14L9 12z" />
  </svg>
);

export const IconPlay = () => (
  <svg width="22" height="22" {...base} fill="currentColor">
    <path d="M7 4.5v15l13-7.5z" />
  </svg>
);

export const IconPause = () => (
  <svg width="22" height="22" {...base} fill="currentColor">
    <path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z" />
  </svg>
);

export const IconRecord = () => (
  <svg width="22" height="22" {...base} fill="currentColor">
    <path d="M12 5a7 7 0 1 0 0 14a7 7 0 0 0 0-14z" />
  </svg>
);

export const IconStop = () => (
  <svg width="22" height="22" {...base} fill="currentColor">
    <path d="M6.5 6.5h11v11h-11z" />
  </svg>
);

export const IconCheck = () => (
  <svg width="16" height="16" {...base} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);
