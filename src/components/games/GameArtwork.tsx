import type { EngineType } from "../../types";

export function GameArtwork({
  engine,
  compact = false,
  isDark = false,
}: {
  engine: EngineType;
  compact?: boolean;
  isDark?: boolean;
}) {
  const cls = compact ? "w-full h-full" : "w-full h-24";
  const bg = isDark ? "#0D0D0D" : "#F5F5F5";
  const surface = isDark ? "#000000" : "#FFFFFF";
  const ink = isDark ? "#FFFFFF" : "#0A0A0A";
  const rule = isDark ? "#262626" : "#E2E2E2";
  const muted = isDark ? "#404040" : "#D4D4D4";
  const subtle = isDark ? "#737373" : "#A3A3A3";
  const signal = "#D92626";

  switch (engine) {
    case "margin-drop":
      return (
        <svg viewBox="0 0 240 110" className={cls} aria-hidden="true">
          <rect width="240" height="110" fill={bg} />
          <line x1="120" y1="0" x2="120" y2="110" stroke={rule} strokeWidth="1" />
          {[0, 1, 2, 3, 4].map((r) =>
            [0, 1, 2, 3, 4, 5].map((c) => {
              const x = 44 + c * 30 + (r % 2) * 15;
              const y = 26 + r * 16;
              const hot = (r === 1 && c === 2) || (r === 3 && c === 3);
              return (
                <circle
                  key={`${r}-${c}`}
                  cx={x}
                  cy={y}
                  r={hot ? 5 : 2.8}
                  fill={hot ? signal : ink}
                />
              );
            })
          )}
          <circle cx="119" cy="14" r="6" fill={ink} />
          <path d="M119 20 L119 36 L134 46 L149 62 L149 98" fill="none" stroke={ink} strokeWidth="1" strokeDasharray="3 3" />
          <rect x="20" y="96" width="200" height="14" fill="none" stroke={ink} strokeWidth="1" />
        </svg>
      );

    case "focus-drift":
      return (
        <svg viewBox="0 0 240 110" className={cls} aria-hidden="true">
          <rect width="240" height="110" fill={bg} />
          {[60, 100, 140, 180].map((x) => (
            <line key={x} x1={x} y1="0" x2={x} y2="110" stroke={rule} strokeWidth="1" />
          ))}
          <rect x="60" y="18" width="40" height="12" fill={ink} />
          <rect x="140" y="42" width="40" height="12" fill={ink} />
          <rect x="100" y="64" width="40" height="12" fill={ink} />
          <circle cx="160" cy="24" r="6" fill={signal} />
          <polygon points="80,82 72,98 88,98" fill={ink} />
          <line x1="80" y1="78" x2="80" y2="52" stroke={signal} strokeWidth="1.5" strokeDasharray="2 3" />
        </svg>
      );

    case "grid-break":
      return (
        <svg viewBox="0 0 240 110" className={cls} aria-hidden="true">
          <rect width="240" height="110" fill={bg} />
          {[0, 1, 2].map((row) =>
            [0, 1, 2, 3, 4].map((col) => {
              const hot = (row === 1 && col === 2) || (row === 0 && col === 4);
              const skip = row === 2 && col === 1;
              if (skip) return null;
              return (
                <rect
                  key={`${row}-${col}`}
                  x={28 + col * 38}
                  y={16 + row * 15}
                  width="34"
                  height="11"
                  fill={hot ? signal : ink}
                />
              );
            })
          )}
          <circle cx="128" cy="70" r="4.5" fill={ink} />
          <line x1="112" y1="92" x2="128" y2="70" stroke={subtle} strokeWidth="1" strokeDasharray="3 3" />
          <rect x="86" y="92" width="56" height="7" fill={ink} />
        </svg>
      );

    case "term-match":
      return (
        <svg viewBox="0 0 240 110" className={cls} aria-hidden="true">
          <rect width="240" height="110" fill={bg} />
          <rect x="26" y="18" width="76" height="20" fill={ink} />
          <rect x="26" y="45" width="76" height="20" fill={surface} stroke={ink} strokeWidth="1" />
          <rect x="26" y="72" width="76" height="20" fill={surface} stroke={muted} strokeWidth="1" />
          <rect x="138" y="18" width="76" height="20" fill={surface} stroke={muted} strokeWidth="1" />
          <rect x="138" y="45" width="76" height="20" fill={signal} />
          <rect x="138" y="72" width="76" height="20" fill={surface} stroke={ink} strokeWidth="1" />
          <path d="M102 28 C120 28, 120 55, 138 55" fill="none" stroke={signal} strokeWidth="1.5" />
          <path d="M102 55 C120 55, 120 82, 138 82" fill="none" stroke={ink} strokeWidth="1" strokeDasharray="3 3" />
        </svg>
      );

    case "context-quiz":
      return (
        <svg viewBox="0 0 240 110" className={cls} aria-hidden="true">
          <rect width="240" height="110" fill={bg} />
          <line x1="28" y1="24" x2="188" y2="24" stroke={ink} strokeWidth="4" />
          <line x1="28" y1="36" x2="146" y2="36" stroke={subtle} strokeWidth="3" />
          <rect x="28" y="54" width="88" height="18" fill={ink} />
          <rect x="124" y="54" width="88" height="18" fill={surface} stroke={muted} strokeWidth="1" />
          <rect x="28" y="78" width="88" height="18" fill={surface} stroke={muted} strokeWidth="1" />
          <rect x="124" y="78" width="88" height="18" fill={surface} stroke={signal} strokeWidth="1.5" />
          <circle cx="198" cy="24" r="6" fill={signal} />
        </svg>
      );

    case "signal-memory":
      return (
        <svg viewBox="0 0 240 110" className={cls} aria-hidden="true">
          <rect width="240" height="110" fill={bg} />
          {[0, 1, 2, 3].map((c) =>
            [0, 1].map((r) => {
              const matched = (c === 0 && r === 0) || (c === 2 && r === 1);
              const revealed = c === 1 && r === 0;
              return (
                <rect
                  key={`${c}-${r}`}
                  x={32 + c * 46}
                  y={20 + r * 38}
                  width="36"
                  height="30"
                  fill={matched ? signal : revealed ? surface : ink}
                  stroke={revealed ? ink : "none"}
                  strokeWidth="1.5"
                />
              );
            })
          )}
        </svg>
      );

    case "typing-sprint":
      return (
        <svg viewBox="0 0 240 110" className={cls} aria-hidden="true">
          <rect width="240" height="110" fill={bg} />
          <line x1="28" y1="30" x2="178" y2="30" stroke={ink} strokeWidth="4" />
          <line x1="28" y1="48" x2="112" y2="48" stroke={ink} strokeWidth="4" />
          <rect x="118" y="39" width="3" height="18" fill={signal} />
          <line x1="126" y1="48" x2="210" y2="48" stroke={muted} strokeWidth="4" />
          <line x1="28" y1="66" x2="196" y2="66" stroke={muted} strokeWidth="4" />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <rect key={i} x={28 + i * 26} y="82" width="20" height="12" fill={i === 3 ? signal : surface} stroke={ink} strokeWidth="1" />
          ))}
        </svg>
      );

    case "word-search":
      return (
        <svg viewBox="0 0 240 110" className={cls} aria-hidden="true">
          <rect width="240" height="110" fill={bg} />
          {[0, 1, 2, 3, 4, 5].map((c) =>
            [0, 1, 2, 3].map((r) => {
              const hot = (r === 1 && c >= 1 && c <= 4) || (c === 4 && r >= 1 && r <= 3);
              return (
                <rect
                  key={`${r}-${c}`}
                  x={54 + c * 22}
                  y={16 + r * 20}
                  width="18"
                  height="16"
                  fill={hot ? signal : surface}
                  stroke={hot ? signal : muted}
                  strokeWidth="1"
                />
              );
            })
          )}
        </svg>
      );

    case "apex-drive":
      return (
        <svg viewBox="0 0 240 110" className={cls} aria-hidden="true">
          <rect width="240" height="110" fill={bg} />
          <rect x="44" y="0" width="152" height="110" fill={isDark ? "#141414" : "#EBEBEB"} />
          <line x1="44" y1="0" x2="44" y2="110" stroke={ink} strokeWidth="3" />
          <line x1="196" y1="0" x2="196" y2="110" stroke={ink} strokeWidth="3" />
          {[82, 120, 158].map((x) => (
            <line key={x} x1={x} y1="0" x2={x} y2="110" stroke={muted} strokeWidth="1.5" strokeDasharray="8 8" />
          ))}
          <rect x="53" y="20" width="20" height="32" fill={ink} />
          <rect x="167" y="42" width="20" height="40" fill={subtle} />
          <rect x="126" y="16" width="26" height="8" fill={signal} />
          <circle cx="139" cy="20" r="3" fill="#FFFFFF" />
          <polygon points="101,72 91,96 111,96" fill={ink} />
          <rect x="97" y="88" width="8" height="4" fill={signal} />
        </svg>
      );

    case "maze-chase":
      return (
        <svg viewBox="0 0 240 110" className={cls} aria-hidden="true">
          <rect width="240" height="110" fill={bg} />
          <rect x="20" y="10" width="200" height="90" fill="none" stroke={ink} strokeWidth="2.5" />
          <rect x="38" y="24" width="38" height="12" fill={ink} />
          <rect x="164" y="24" width="38" height="12" fill={ink} />
          <rect x="38" y="74" width="38" height="12" fill={ink} />
          <rect x="164" y="74" width="38" height="12" fill={ink} />
          <rect x="98" y="44" width="44" height="22" fill="none" stroke={ink} strokeWidth="2" />
          <line x1="112" y1="44" x2="128" y2="44" stroke={signal} strokeWidth="3" />
          {[96, 112, 128, 144, 160].map((x) => (
            <circle key={x} cx={x} cy="80" r="2.2" fill={ink} />
          ))}
          <circle cx="30" cy="18" r="5" fill={signal} />
          <circle cx="210" cy="18" r="5" fill={signal} />
          <path d="M84 80 L95 72 A12 12 0 1 0 95 88 Z" fill={ink} />
          <path d="M174 56 A10 10 0 0 1 194 56 L194 67 L189 62 L184 67 L179 62 L174 67 Z" fill={signal} />
          <circle cx="180" cy="54" r="2" fill="#FFFFFF" />
          <circle cx="188" cy="54" r="2" fill="#FFFFFF" />
        </svg>
      );

    case "vector-snake":
      return (
        <svg viewBox="0 0 240 110" className={cls} aria-hidden="true">
          <rect width="240" height="110" fill={bg} />
          {[40, 80, 120, 160, 200].map((x) => (
            <line key={x} x1={x} y1="0" x2={x} y2="110" stroke={rule} strokeWidth="1" />
          ))}
          {[22, 44, 66, 88].map((y) => (
            <line key={y} x1="0" y1={y} x2="240" y2={y} stroke={rule} strokeWidth="1" />
          ))}
          <polyline
            points="52,78 96,78 96,44 152,44 152,66 176,66"
            fill="none"
            stroke={ink}
            strokeWidth="12"
            strokeLinecap="square"
            strokeLinejoin="miter"
          />
          <rect x="171" y="61" width="10" height="10" fill={surface} stroke={ink} strokeWidth="1.5" />
          <rect x="186" y="22" width="16" height="16" fill={signal} />
        </svg>
      );

    case "orbital-invaders":
      return (
        <svg viewBox="0 0 240 110" className={cls} aria-hidden="true">
          <rect width="240" height="110" fill={bg} />
          {[0, 1, 2].map((r) =>
            [0, 1, 2, 3, 4].map((c) => {
              const hot = (r === 1 && c === 2) || (r === 0 && c === 4);
              const skip = r === 2 && c === 1;
              if (skip) return null;
              return (
                <rect
                  key={`${r}-${c}`}
                  x={44 + c * 32}
                  y={16 + r * 17}
                  width="22"
                  height="10"
                  fill={hot ? signal : ink}
                />
              );
            })
          )}
          <line x1="120" y1="54" x2="120" y2="82" stroke={signal} strokeWidth="2" />
          <polygon points="120,82 108,96 132,96" fill={ink} />
          <line x1="32" y1="98" x2="208" y2="98" stroke={rule} strokeWidth="1" />
        </svg>
      );

    case "custom-sandbox":
    default:
      return (
        <svg viewBox="0 0 240 110" className={cls} aria-hidden="true">
          <rect width="240" height="110" fill={bg} />
          <rect x="24" y="18" width="192" height="74" fill={surface} stroke={ink} strokeWidth="1.5" />
          <polyline points="48,46 38,55 48,64" fill="none" stroke={ink} strokeWidth="2.5" />
          <polyline points="192,46 202,55 192,64" fill="none" stroke={ink} strokeWidth="2.5" />
          <line x1="128" y1="38" x2="112" y2="72" stroke={signal} strokeWidth="2.5" />
          <line x1="68" y1="42" x2="96" y2="42" stroke={muted} strokeWidth="3" />
          <line x1="144" y1="68" x2="174" y2="68" stroke={muted} strokeWidth="3" />
        </svg>
      );
  }
}
