/**
 * Streck-ikoner i SF Symbols-anda. 24×24, 1.6 px streck, rundade ändar.
 * Inline SVG — inget ikonbibliotek att hålla uppdaterat.
 */
type P = { className?: string; style?: React.CSSProperties };

const base = (className?: string, style?: React.CSSProperties) => ({
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className: className ?? 'w-6 h-6',
  style,
  'aria-hidden': true,
});

export const IconHome = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M3 10.5 12 3.5l9 7" />
    <path d="M5.5 9.5V20a.5.5 0 0 0 .5.5h4V15h4v5.5h4a.5.5 0 0 0 .5-.5V9.5" />
  </svg>
);

export const IconReceipt = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M6 2.75h12a.75.75 0 0 1 .75.75v17.25l-2.6-1.6-2.6 1.6-2.55-1.6-2.55 1.6-2.6-1.6V3.5A.75.75 0 0 1 6 2.75Z" />
    <path d="M9 7.5h6M9 11h6M9 14.5h3.5" />
  </svg>
);

export const IconChart = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M3.5 20.5h17" />
    <path d="M6.5 16.5v-4M11 16.5V7M15.5 16.5v-6M20 16.5V4.5" />
  </svg>
);

export const IconDumbbell = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M3 9.5v5M6 7.5v9M18 7.5v9M21 9.5v5" />
    <path d="M6 12h12" />
  </svg>
);

export const IconCamera = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M3.5 8.5A1.5 1.5 0 0 1 5 7h2.2l1.3-2h7l1.3 2H19a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5v-9Z" />
    <circle cx="12" cy="13" r="3.4" />
  </svg>
);

export const IconPlus = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const IconSparkle = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M12 3.5 13.7 9l5.5 1.7-5.5 1.7L12 18l-1.7-5.6L4.8 10.7 10.3 9 12 3.5Z" />
    <path d="M18.5 15.5 19.3 18l2.5.8-2.5.8-.8 2.4-.8-2.4-2.5-.8 2.5-.8.8-2.5Z" />
  </svg>
);

/** Jarvis: en kärna med ett varv runt, som reaktorn på Hem. */
export const IconJarvis = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <circle cx="12" cy="12" r="3.1" />
    <path d="M5.2 8.1a7.8 7.8 0 0 1 5.4-3.75M13.4 4.35a7.8 7.8 0 0 1 5.4 3.75M19.6 10.3a7.8 7.8 0 0 1-1.9 6.9M15.4 19a7.8 7.8 0 0 1-6.8 0M6.3 17.2a7.8 7.8 0 0 1-1.9-6.9" />
  </svg>
);

/** Alla samtal: två pratbubblor. */
export const IconSamtal = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M3.5 6.6A2.1 2.1 0 0 1 5.6 4.5h7.8a2.1 2.1 0 0 1 2.1 2.1v4.8a2.1 2.1 0 0 1-2.1 2.1H8.2L5 16.2v-2.8a2.1 2.1 0 0 1-1.5-2Z" />
    <path d="M18.5 9.2a2.1 2.1 0 0 1 2 2.1v4.6a2.1 2.1 0 0 1-1.5 2v2.6l-3-2.5h-4.4a2.1 2.1 0 0 1-1.9-1.2" />
  </svg>
);

export const IconBulb = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M9 17.25h6M10 20.5h4" />
    <path d="M9 17.25c0-1.9-.9-2.8-1.9-3.9a6.5 6.5 0 1 1 9.8 0c-1 1.1-1.9 2-1.9 3.9" />
  </svg>
);

export const IconTrash = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M4 6.5h16M9.5 6.5V4.75A1.25 1.25 0 0 1 10.75 3.5h2.5a1.25 1.25 0 0 1 1.25 1.25V6.5" />
    <path d="M6.5 6.5 7.4 20a1.2 1.2 0 0 0 1.2 1.1h6.8a1.2 1.2 0 0 0 1.2-1.1l.9-13.5" />
  </svg>
);

export const IconWarning = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M12 4.2 2.8 19.3h18.4L12 4.2Z" />
    <path d="M12 10v4.2M12 17.2h.01" />
  </svg>
);

export const IconArrowUp = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M12 19V6M6.5 11.5 12 6l5.5 5.5" />
  </svg>
);

export const IconArrowDown = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M12 5v13M17.5 12.5 12 18l-5.5-5.5" />
  </svg>
);

export const IconCheck = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M5 12.5 9.5 17 19 7.5" />
  </svg>
);

export const IconBriefcase = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M3.75 8.75h16.5a.5.5 0 0 1 .5.5v9.5a1.5 1.5 0 0 1-1.5 1.5H4.75a1.5 1.5 0 0 1-1.5-1.5v-9.5a.5.5 0 0 1 .5-.5Z" />
    <path d="M9 8.75v-2a1.5 1.5 0 0 1 1.5-1.5h3a1.5 1.5 0 0 1 1.5 1.5v2" />
    <path d="M3.5 13.5c2.8 1 5.6 1.5 8.5 1.5s5.7-.5 8.5-1.5" />
  </svg>
);

/** Hexagon — motivet som går igenom hela Tron. Används som tom-tillstånd. */
export const IconHex = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M12 2.5 20.5 7.5v9L12 21.5 3.5 16.5v-9L12 2.5Z" />
  </svg>
);

export const IconArrowRight = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

/** Trappa uppåt: det simulerade handelskontot. */
export const IconTrend = ({ className, style }: P) => (
  <svg {...base(className, style)}>
    <path d="M3.5 17.5 9 12l4 4 7.5-8.5M15 7.5h5.5V13" />
  </svg>
);
