import { useEffect, useMemo, useRef, useState } from "react";
import { sfx } from "../../lib/audio";
import type { ClueItem, GameConfig, GameState, WebPageContext } from "../../types";

interface Props {
  gameState: GameState;
  config?: GameConfig;
  page: WebPageContext;
  clues: ClueItem[];
  onHudUpdate: (hud: {
    score: number;
    wpm: number;
    accuracy: number;
    index: number;
    total: number;
    activeTerm?: string;
  }) => void;
  onFinish: (score: number, summary: string, victory?: boolean) => void;
}

interface PromptItem {
  id: string;
  term: string;
  text: string;
}

export function TypingSprintGame({
  gameState,
  config,
  page,
  clues,
  onHudUpdate,
  onFinish,
}: Props) {
  const promptLimit = Math.max(2, Math.min(8, Math.round(config?.rounds ?? 4)));
  const maxChars = Math.max(70, Math.min(180, Math.round(config?.maxChars ?? 135)));

  const prompts = useMemo<PromptItem[]>(() => {
    const out: PromptItem[] = [];
    for (const s of page.sections.slice(0, promptLimit)) {
      const sentence = s.body
        .split(/(?<=[.!?])\s+/)
        .map((t) => t.trim())
        .find((t) => t.length >= 42 && t.length <= maxChars);
      if (sentence) {
        const matchedKeyword =
          page.keywords.find((kw) =>
            sentence.toLowerCase().includes(kw.toLowerCase())
          ) ||
          clues[out.length]?.term ||
          s.heading.split(" ")[0] ||
          "";
        out.push({
          id: s.id,
          term: matchedKeyword,
          text: sentence,
        });
      }
    }
    if (out.length === 0) {
      for (const c of clues.slice(0, promptLimit)) {
        out.push({
          id: c.id,
          term: c.term,
          text: `${c.term}: ${c.clue}`.slice(0, maxChars),
        });
      }
    }
    return out;
  }, [page, clues, promptLimit, maxChars]);

  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState("");
  const [totalKeystrokes, setTotalKeystrokes] = useState(0);
  const [correctKeystrokes, setCorrectKeystrokes] = useState(0);
  const [completedChars, setCompletedChars] = useState(0);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [score, setScore] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const current = prompts[index];

  useEffect(() => {
    if (gameState === "TITLE_MENU") {
      setIndex(0);
      setTyped("");
      setTotalKeystrokes(0);
      setCorrectKeystrokes(0);
      setCompletedChars(0);
      setStartTime(null);
      setScore(0);
    } else if (gameState === "PLAYING") {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [gameState]);

  useEffect(() => {
    if (gameState !== "PLAYING" || !startTime) return;
    const t = window.setInterval(() => setNow(Date.now()), 300);
    return () => window.clearInterval(t);
  }, [gameState, startTime]);

  const elapsedMin = startTime ? Math.max(1 / 60, (now - startTime) / 60000) : 1 / 60;
  const totalCorrectSoFar =
    completedChars +
    [...typed].filter((ch, i) => current && ch === current.text[i]).length;
  const wpm = startTime ? Math.round((totalCorrectSoFar / 5) / elapsedMin) : 0;
  const accuracy =
    totalKeystrokes > 0
      ? Math.round((correctKeystrokes / totalKeystrokes) * 100)
      : 100;

  useEffect(() => {
    onHudUpdate({
      score,
      wpm,
      accuracy,
      index: Math.min(index + 1, prompts.length),
      total: prompts.length,
      activeTerm: current?.term,
    });
  }, [score, wpm, accuracy, index, prompts.length, current?.term, onHudUpdate]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (gameState !== "PLAYING" || !current) return;
    const val = e.target.value;
    if (!startTime) {
      setStartTime(Date.now());
      setNow(Date.now());
    }

    if (val.length > typed.length) {
      const addedIdx = val.length - 1;
      const expected = current.text[addedIdx];
      const actual = val[addedIdx];
      setTotalKeystrokes((n) => n + 1);
      if (actual === expected) {
        setCorrectKeystrokes((n) => n + 1);
        sfx.click();
      } else {
        sfx.miss();
      }
    }

    if (val.length >= current.text.length && val === current.text) {
      const roundScore = Math.max(
        50,
        Math.round(current.text.length * 1.6 + wpm * 2 + (accuracy - 60))
      );
      const nextScore = score + roundScore;
      const nextCompleted = completedChars + current.text.length;
      setCompletedChars(nextCompleted);
      setScore(nextScore);
      setTyped("");
      sfx.chime(index + 1);

      if (index + 1 >= prompts.length) {
        const finalElapsed = startTime
          ? Math.max(1 / 60, (Date.now() - startTime) / 60000)
          : 1 / 60;
        const finalWpm = Math.round((nextCompleted / 5) / finalElapsed);
        onFinish(
          nextScore,
          `${finalWpm} WPM · ${accuracy}% accuracy across ${prompts.length} passages`,
          true
        );
      } else {
        setIndex((i) => i + 1);
      }
      return;
    }

    setTyped(val.slice(0, current.text.length));
  };

  if (!current) {
    return (
      <div className="flex items-center justify-center h-full p-8 text-sm text-[#525252] dark:text-[#A3A3A3] dark:bg-black">
        Load or paste a web page with readable sentences to launch Typing Sprint.
      </div>
    );
  }

  return (
    <div
      className="flex flex-col justify-between h-full bg-white dark:bg-black p-6 overflow-y-auto swiss-scroll"
      onClick={() => gameState === "PLAYING" && inputRef.current?.focus()}
    >
      <div className="max-w-xl w-full mx-auto my-auto space-y-6">
        <div className="flex items-center justify-between text-xs font-mono-num text-[#737373] dark:text-[#A3A3A3] pb-3 border-b border-[#E2E2E2] dark:border-[#262626]">
          <span>
            Passage {index + 1} / {prompts.length}
            {current.term ? ` · ${current.term}` : ""}
          </span>
          <span>
            {wpm} WPM · {accuracy}% ACC
          </span>
        </div>

        <div className="font-mono-num text-lg sm:text-xl leading-relaxed tracking-normal select-none break-words">
          {current.text.split("").map((char, i) => {
            const isTyped = i < typed.length;
            const isCurrent = i === typed.length;
            const isMatch = isTyped && typed[i] === char;
            const isWrong = isTyped && typed[i] !== char;

            let cls = "text-[#A3A3A3] dark:text-[#525252]";
            if (isMatch) cls = "text-[#0A0A0A] dark:text-white";
            else if (isWrong)
              cls = "text-[#D92626] underline decoration-[#D92626] decoration-2";
            else if (isCurrent)
              cls =
                "text-[#0A0A0A] dark:text-white bg-[#E2E2E2] dark:bg-[#262626]";

            return (
              <span key={i} className={cls}>
                {char}
              </span>
            );
          })}
        </div>

        <div className="space-y-2">
          <input
            ref={inputRef}
            type="text"
            value={typed}
            onChange={handleChange}
            disabled={gameState !== "PLAYING"}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            placeholder="Start typing the passage above..."
            className="w-full h-12 px-4 border border-[#0A0A0A] dark:border-white bg-[#F5F5F5] dark:bg-[#0D0D0D] font-mono-num text-sm text-[#0A0A0A] dark:text-white placeholder:text-[#737373] focus:bg-white dark:focus:bg-black focus:outline-none"
          />
          <div className="flex items-center justify-between text-[11px] font-mono-num text-[#737373] dark:text-[#A3A3A3]">
            <span>
              {typed.length} / {current.text.length} chars
            </span>
            <span>Exact match advances automatically</span>
          </div>
        </div>
      </div>
    </div>
  );
}
