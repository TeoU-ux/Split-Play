import { useEffect, useState } from "react";
import { Pause, Play, RotateCcw, Timer } from "lucide-react";
import { sfx } from "../lib/audio";
import type { FocusStats } from "../types";

interface Props {
  focusStats: FocusStats;
  onCompleteSession: () => void;
  onLaunchBreakGame: () => void;
}

const PRESETS = [
  { label: "15/3", focusMin: 15, breakMin: 3 },
  { label: "25/5", focusMin: 25, breakMin: 5 },
  { label: "50/10", focusMin: 50, breakMin: 10 },
] as const;

export function FocusTimerBar({
  focusStats,
  onCompleteSession,
  onLaunchBreakGame,
}: Props) {
  const [presetIdx, setPresetIdx] = useState(1);
  const [mode, setMode] = useState<"focus" | "break">("focus");
  const [secondsLeft, setSecondsLeft] = useState(PRESETS[1].focusMin * 60);
  const [running, setRunning] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [breakPrompt, setBreakPrompt] = useState(false);

  const preset = PRESETS[presetIdx];

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          if (mode === "focus") {
            sfx.victory();
            onCompleteSession();
            setMode("break");
            setBreakPrompt(true);
            return preset.breakMin * 60;
          } else {
            sfx.tick();
            setMode("focus");
            setBreakPrompt(false);
            return preset.focusMin * 60;
          }
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, mode, preset.breakMin, preset.focusMin, onCompleteSession]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  const selectPreset = (idx: number) => {
    setPresetIdx(idx);
    setRunning(false);
    setMode("focus");
    setBreakPrompt(false);
    setSecondsLeft(PRESETS[idx].focusMin * 60);
  };

  const resetTimer = () => {
    setRunning(false);
    setBreakPrompt(false);
    setSecondsLeft(
      (mode === "focus" ? preset.focusMin : preset.breakMin) * 60
    );
  };

  return (
    <div className="border-t border-[#E2E2E2] dark:border-[#262626] bg-white dark:bg-black px-4 py-2 shrink-0">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-2 text-xs font-mono-num text-[#0A0A0A] dark:text-white cursor-pointer whitespace-nowrap shrink-0"
          title="Toggle focus timer presets"
        >
          <Timer className="w-3.5 h-3.5 text-[#525252] dark:text-[#A3A3A3]" />
          <span className="font-semibold">
            {mode === "focus" ? "FOCUS" : "BREAK"} {mins}:{secs}
          </span>
          {focusStats.completedSessions > 0 && (
            <span className="text-[#737373] dark:text-[#A3A3A3] hidden sm:inline">
              · {focusStats.completedSessions} done
            </span>
          )}
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {breakPrompt && (
            <button
              type="button"
              onClick={() => {
                setBreakPrompt(false);
                onLaunchBreakGame();
              }}
              className="px-2.5 py-1 bg-[#D92626] text-white text-[11px] font-semibold hover:opacity-90 whitespace-nowrap cursor-pointer"
            >
              Play Break
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setBreakPrompt(false);
              setRunning((v) => !v);
            }}
            aria-label={running ? "Pause focus timer" : "Start focus timer"}
            className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#0A0A0A] dark:border-white bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-[11px] font-semibold cursor-pointer whitespace-nowrap"
          >
            {running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3 fill-current" />}
            {running ? "Pause" : "Start"}
          </button>
          <button
            type="button"
            onClick={resetTimer}
            aria-label="Reset focus timer"
            title="Reset timer"
            className="p-1 text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-2 pt-2 border-t border-[#E2E2E2] dark:border-[#262626] flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1">
            {PRESETS.map((p, i) => (
              <button
                key={p.label}
                type="button"
                onClick={() => selectPreset(i)}
                className={`px-2 py-1 font-mono-num cursor-pointer transition-colors ${
                  presetIdx === i
                    ? "bg-[#0A0A0A] dark:bg-white text-white dark:text-black"
                    : "text-[#525252] dark:text-[#A3A3A3] hover:bg-[#F5F5F5] dark:hover:bg-[#171717]"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              const nextMode = mode === "focus" ? "break" : "focus";
              setMode(nextMode);
              setRunning(false);
              setBreakPrompt(false);
              setSecondsLeft(
                (nextMode === "focus" ? preset.focusMin : preset.breakMin) * 60
              );
            }}
            className="font-mono-num text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white cursor-pointer"
          >
            Switch to {mode === "focus" ? "break" : "focus"}
          </button>
        </div>
      )}
    </div>
  );
}
