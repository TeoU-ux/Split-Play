import { useCallback, useEffect, useMemo, useState } from "react";
import { sfx } from "../../lib/audio";
import type { ClueItem, GameConfig, GameState } from "../../types";

interface Props {
  gameState: GameState;
  config?: GameConfig;
  clues: ClueItem[];
  onHudUpdate: (hud: { score: number; streak: number; index: number; total: number; activeTerm?: string }) => void;
  onFinish: (score: number, summary: string, victory?: boolean) => void;
}

interface Question {
  clue: ClueItem;
  choices: string[];
}

export function ContextQuizGame({ gameState, config, clues, onHudUpdate, onFinish }: Props) {
  const questionLimit = Math.max(2, Math.min(12, Math.round(config?.rounds ?? 6)));
  const choiceCount = Math.max(2, Math.min(4, Math.round(config?.choices ?? 4)));
  const streakBonus = Math.max(0, Math.min(50, Math.round(config?.streakBonus ?? 25)));

  const questions = useMemo<Question[]>(() => {
    const base = clues.slice(0, questionLimit);
    const allTerms = base.map((c) => c.term);
    return base.map((clue) => {
      const distractors = [...clue.distractors];
      for (const fallback of allTerms) {
        if (distractors.length >= choiceCount - 1) break;
        if (fallback.toLowerCase() !== clue.term.toLowerCase() && !distractors.includes(fallback)) {
          distractors.push(fallback);
        }
      }
      const choices = [clue.term, ...distractors.slice(0, choiceCount - 1)].sort(
        (a, b) => ((a.length * 7 + a.charCodeAt(0)) % 13) - ((b.length * 7 + b.charCodeAt(0)) % 13)
      );
      return { clue, choices };
    });
  }, [clues, questionLimit, choiceCount]);

  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    if (gameState === "TITLE_MENU") {
      setIndex(0);
      setScore(0);
      setStreak(0);
      setCorrectCount(0);
      setPicked(null);
    }
  }, [gameState, questions]);

  useEffect(() => {
    const activeTerm = picked !== null ? questions[index]?.clue.term : undefined;
    onHudUpdate({ score, streak, index: Math.min(index + 1, questions.length), total: questions.length, activeTerm });
  }, [score, streak, index, picked, questions, onHudUpdate]);

  const current = questions[index];

  const handleNext = useCallback(() => {
    if (index + 1 >= questions.length) {
      onFinish(score, `${correctCount} of ${questions.length} correct`, correctCount >= Math.ceil(questions.length * 0.6));
      return;
    }
    sfx.click();
    setIndex((i) => i + 1);
    setPicked(null);
  }, [index, questions.length, score, correctCount, onFinish]);

  const handleAnswer = useCallback(
    (choice: string) => {
      if (gameState !== "PLAYING" || !current || picked !== null) return;
      setPicked(choice);
      const isRight = choice === current.clue.term;
      if (isRight) {
        const nextStreak = streak + 1;
        setStreak(nextStreak);
        setCorrectCount((c) => c + 1);
        setScore((s) => s + 100 + (nextStreak - 1) * streakBonus);
        sfx.chime(nextStreak);
      } else {
        setStreak(0);
        sfx.miss();
      }
    },
    [gameState, current, picked, streak, streakBonus]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (gameState !== "PLAYING" || !current) return;
      if (picked === null && ["1", "2", "3", "4"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (current.choices[idx]) handleAnswer(current.choices[idx]);
      } else if (picked !== null && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [gameState, current, picked, handleAnswer, handleNext]);

  if (!current) {
    return (
      <div className="flex items-center justify-center h-full p-8 text-sm text-[#525252] dark:text-[#A3A3A3] dark:bg-black">
        Load or paste a web page to generate Context Quiz questions.
      </div>
    );
  }

  const isCorrect = picked === current.clue.term;

  return (
    <div className="flex flex-col justify-between h-full bg-white dark:bg-black p-6 overflow-y-auto swiss-scroll">
      <div className="max-w-xl w-full mx-auto my-auto">
        <div className="flex items-center justify-between text-xs font-mono-num text-[#737373] dark:text-[#A3A3A3] pb-3 border-b border-[#E2E2E2] dark:border-[#262626]">
          <span>
            Question {index + 1} / {questions.length} · {current.clue.category}
          </span>
          {typeof current.clue.similarity === "number" && (
            <span className="text-[#D92626]">Match {current.clue.similarity.toFixed(2)}</span>
          )}
        </div>

        <h3 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#0A0A0A] dark:text-white leading-snug mt-6 mb-7 [text-wrap:balance]">
          {current.clue.clue}
        </h3>

        <div className="flex flex-col gap-2.5">
          {current.choices.map((choice, idx) => {
            const selected = picked === choice;
            const correctChoice = choice === current.clue.term;
            let stateClass =
              "bg-white dark:bg-black border-[#D4D4D4] dark:border-[#333333] text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white hover:bg-[#F5F5F5] dark:hover:bg-[#141414] cursor-pointer";
            let marker = "";

            if (picked !== null) {
              if (correctChoice) {
                stateClass = "bg-[#0A0A0A] dark:bg-white border-[#0A0A0A] dark:border-white text-white dark:text-black";
                marker = "✓ MATCH";
              } else if (selected && !correctChoice) {
                stateClass = "bg-white dark:bg-black border-[#D92626] text-[#D92626]";
                marker = "× MISS";
              } else {
                stateClass = "bg-[#F5F5F5] dark:bg-[#0D0D0D] border-[#E2E2E2] dark:border-[#262626] text-[#737373]";
              }
            }

            return (
              <button
                key={choice}
                type="button"
                disabled={picked !== null || gameState !== "PLAYING"}
                onClick={() => handleAnswer(choice)}
                className={`min-h-[50px] px-4 py-3 border text-left text-sm font-semibold transition-all duration-150 flex items-center justify-between gap-3 ${stateClass}`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-num text-xs opacity-60 shrink-0">0{idx + 1}</span>
                  <span className="truncate">{choice}</span>
                </span>
                {marker && <span className="font-mono-num text-[11px] shrink-0">{marker}</span>}
              </button>
            );
          })}
        </div>

        {picked !== null && (
          <div className="mt-6 pt-4 border-t border-[#E2E2E2] dark:border-[#262626] flex items-center justify-between gap-4 animate-swiss-in">
            <div className="text-sm text-[#0A0A0A] dark:text-white">
              {isCorrect ? (
                <span className="font-semibold">Correct — streak {streak}.</span>
              ) : (
                <span>
                  Answer: <strong className="font-semibold">{current.clue.term}</strong>
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleNext}
              className="px-4 py-2.5 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
            >
              {index + 1 >= questions.length ? "Finish" : "Next Question"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
