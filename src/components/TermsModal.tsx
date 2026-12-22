import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { AlertCircle, Check, ShieldCheck } from "lucide-react";
import { CURRENT_TERMS_VERSION } from "../lib/firebase";

interface Props {
  open: boolean;
  user: User | null;
  busy: boolean;
  error: string | null;
  onAccept: () => void;
  onDecline: () => void;
}

const TERMS_SECTIONS = [
  {
    title: "1. Account & Cloud Sync",
    body: "Signing in connects your Google account to SplitPlay so your high scores, daily challenge streaks, focus session counts, and custom games sync across sessions. You can also continue playing locally as a guest without signing in.",
  },
  {
    title: "2. User-Created Games & Community Library",
    body: "You retain ownership of custom games, clue decks, and HTML5 sandboxes you create. If you choose to publish a game to the public community library, other players may play or remix it. Do not publish harmful scripts, misleading links, or infringing material.",
  },
  {
    title: "3. Global Leaderboards",
    body: "When you are signed in and set a high score, your public display name, optional profile avatar, game title, and score are posted to the global Ranks board. Your email address and private account records are never exposed publicly.",
  },
  {
    title: "4. Fair Play & Acceptable Use",
    body: "Do not attempt to submit forged scores, automate requests, bypass security limits, or disrupt shared community services.",
  },
  {
    title: "5. Data Control & Removal",
    body: "You can sign out at any time, delete your created games, or remove your entries from the global leaderboard directly within the app.",
  },
];

export function TermsModal({ open, user, busy, error, onAccept, onDecline }: Props) {
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (open) {
      setChecked(false);
    }
  }, [open, user?.uid]);

  if (!open || !user) return null;

  const accountLabel = user.displayName || user.email || "your account";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="terms-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
    >
      <div className="w-full max-w-lg border border-[#0A0A0A] dark:border-white bg-white dark:bg-black text-[#0A0A0A] dark:text-white flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E2E2E2] dark:border-[#262626] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#D92626] shrink-0" />
              <h2
                id="terms-modal-title"
                className="font-display text-lg font-bold tracking-tight text-[#0A0A0A] dark:text-white"
              >
                Terms &amp; Conditions
              </h2>
            </div>
            <p className="text-xs text-[#525252] dark:text-[#A3A3A3] mt-1 truncate">
              First-time sign-in for <span className="font-medium text-[#0A0A0A] dark:text-white">{accountLabel}</span> · Version{" "}
              <span className="font-mono-num">{CURRENT_TERMS_VERSION}</span>
            </p>
          </div>
        </div>

        {/* Scrollable Terms Copy */}
        <div className="flex-1 overflow-y-auto swiss-scroll px-5 py-4 space-y-4 text-xs leading-relaxed text-[#525252] dark:text-[#A3A3A3]">
          <p className="text-[#0A0A0A] dark:text-white font-medium">
            Before activating cloud sync, custom game publishing, and global leaderboards on your first sign-in, please review and accept the SplitPlay Terms &amp; Conditions:
          </p>

          <div className="space-y-3 border border-[#E2E2E2] dark:border-[#262626] bg-[#F5F5F5] dark:bg-[#0D0D0D] p-3.5">
            {TERMS_SECTIONS.map((sec) => (
              <div key={sec.title} className="space-y-1">
                <h3 className="text-xs font-semibold text-[#0A0A0A] dark:text-white">
                  {sec.title}
                </h3>
                <p>{sec.body}</p>
              </div>
            ))}
          </div>

          {error && (
            <div className="px-3 py-2 border border-[#D92626] bg-[#FFF5F5] dark:bg-[#1F0A0A] text-[#D92626] flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Agreement Footer */}
        <div className="px-5 py-4 border-t border-[#E2E2E2] dark:border-[#262626] bg-white dark:bg-black space-y-3.5 shrink-0">
          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={checked}
              disabled={busy}
              onChange={(e) => setChecked(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#0A0A0A] dark:accent-white cursor-pointer shrink-0"
            />
            <span className="text-xs text-[#0A0A0A] dark:text-white leading-snug">
              I have read and agree to the SplitPlay Terms &amp; Conditions for cloud sync, custom games, and leaderboards.
            </span>
          </label>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onDecline}
              disabled={busy}
              className="px-3.5 py-2 border border-[#D4D4D4] dark:border-[#333333] text-xs font-medium text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white hover:border-[#0A0A0A] dark:hover:border-white disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              Decline &amp; Sign Out
            </button>
            <button
              type="button"
              onClick={onAccept}
              disabled={!checked || busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              {busy ? "Activating…" : "Accept & Continue"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
