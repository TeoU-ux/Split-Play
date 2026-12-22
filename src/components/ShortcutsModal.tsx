import { useEffect } from "react";
import { Keyboard, X } from "lucide-react";

interface Props {
  open: boolean;
  showBrowser: boolean;
  muted: boolean;
  musicEnabled: boolean;
  onClose: () => void;
}

interface ShortcutRow {
  keys: string[];
  label: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutRow[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: "Navigation",
    items: [
      { keys: ["Alt", "1"], label: "Discover Arcade Hub (or 1 outside games)" },
      { keys: ["Alt", "2"], label: "Global Ranks / Leaderboard (or 2)" },
      { keys: ["Alt", "3"], label: "Game Remixer & Studio (or 3)" },
      { keys: ["Alt", "4"], label: "Chrome Extension Exporter (or 4)" },
      { keys: ["?"], label: "Toggle this shortcuts reference" },
      { keys: ["Esc"], label: "Close active modal or pause game" },
    ],
  },
  {
    title: "Browser & Layout",
    items: [
      { keys: ["Alt", "B"], label: "Toggle web browser pane (or B)" },
      { keys: ["Alt", "S"], label: "Swap split panes (when browser is on)" },
      { keys: ["Alt", "T"], label: "Switch Black / Light theme" },
      { keys: ["←", "→"], label: "Resize split divider (when focused)" },
    ],
  },
  {
    title: "Audio & Music",
    items: [
      { keys: ["Alt", "M"], label: "Mute / unmute all audio (or M)" },
      { keys: ["Alt", "P"], label: "Play / pause background music (or P)" },
      { keys: ["Alt", "A"], label: "Open Audio, Music & Synth panel" },
      { keys: ["[", "]"], label: "Step SFX volume down / up" },
    ],
  },
  {
    title: "Active Mini-Games",
    items: [
      { keys: ["Enter"], label: "Start or replay active game" },
      { keys: ["Esc"], label: "Pause / resume gameplay" },
      { keys: ["W A S D"], label: "Move or steer in arcade engines" },
      { keys: ["H"], label: "Use hint (Word Search & Term Match)" },
    ],
  },
];

export function ShortcutsModal({
  open,
  showBrowser,
  muted,
  musicEnabled,
  onClose,
}: Props) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3.5 sm:p-4 bg-black/70"
    >
      <div className="w-full max-w-2xl border border-[#0A0A0A] dark:border-white bg-white dark:bg-black text-[#0A0A0A] dark:text-white flex flex-col max-h-[88dvh]">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#E2E2E2] dark:border-[#262626] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-[#D92626] shrink-0" />
              <h2
                id="shortcuts-modal-title"
                className="font-display text-lg font-bold tracking-tight"
              >
                Keyboard Shortcuts
              </h2>
            </div>
            <p className="text-xs text-[#525252] dark:text-[#A3A3A3] mt-0.5">
              Quick-reference for workspace navigation, browser split view, and audio controls.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-1.5 inline-flex items-center justify-center text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Shortcut Grid */}
        <div className="flex-1 overflow-y-auto swiss-scroll p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {SHORTCUT_GROUPS.map((group) => (
            <section
              key={group.title}
              className="border border-[#E2E2E2] dark:border-[#262626] bg-[#F5F5F5] dark:bg-[#0D0D0D] p-3.5 space-y-2.5"
            >
              <h3 className="text-xs font-semibold text-[#0A0A0A] dark:text-white pb-1.5 border-b border-[#E2E2E2] dark:border-[#262626]">
                {group.title}
              </h3>
              <ul className="space-y-2">
                {group.items.map((item) => (
                  <li
                    key={item.label}
                    className="flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="text-[#525252] dark:text-[#A3A3A3] leading-snug">
                      {item.label}
                    </span>
                    <span className="inline-flex items-center gap-1 shrink-0">
                      {item.keys.map((k, idx) => (
                        <span key={k} className="inline-flex items-center gap-1">
                          {idx > 0 && (
                            <span className="text-[10px] text-[#737373] dark:text-[#737373]">
                              +
                            </span>
                          )}
                          <kbd className="px-1.5 py-0.5 border border-[#0A0A0A] dark:border-[#404040] bg-white dark:bg-black font-mono-num text-[11px] font-semibold text-[#0A0A0A] dark:text-white whitespace-nowrap">
                            {k}
                          </kbd>
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-[#E2E2E2] dark:border-[#262626] flex items-center justify-between gap-3 text-[11px] font-mono-num text-[#737373] dark:text-[#A3A3A3] flex-wrap shrink-0">
          <span>
            Browser: {showBrowser ? "ON" : "OFF"} · Audio: {muted ? "MUTED" : "ON"} · Music:{" "}
            {musicEnabled && !muted ? "ON" : "OFF"}
          </span>
          <span>Shortcuts pause automatically while typing in inputs</span>
        </div>
      </div>
    </div>
  );
}
