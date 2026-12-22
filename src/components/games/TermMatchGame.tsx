import { useCallback, useEffect, useMemo, useState } from "react";
import { Lightbulb } from "lucide-react";
import { sfx } from "../../lib/audio";
import type { ClueItem, GameConfig, GameState } from "../../types";

interface Props {
  gameState: GameState;
  config?: GameConfig;
  clues: ClueItem[];
  onHudUpdate: (hud: { score: number; matched: number; total: number; hintsUsed: number; activeTerm?: string }) => void;
  onFinish: (score: number, summary: string, victory?: boolean) => void;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function TermMatchGame({ gameState, config, clues, onHudUpdate, onFinish }: Props) {
  const pairLimit = Math.max(3, Math.min(10, Math.round(config?.rounds ?? 6)));
  const deck = useMemo(() => clues.slice(0, pairLimit), [clues, pairLimit]);
  const [shuffledClues, setShuffledClues] = useState<ClueItem[]>(() => shuffle(deck));
  const [selectedTermId, setSelectedTermId] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [missPair, setMissPair] = useState<{ termId: string; clueId: string } | null>(null);
  const [score, setScore] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintTier, setHintTier] = useState(0);
  const [hintTargetId, setHintTargetId] = useState<string | null>(null);
  const [hintText, setHintText] = useState<string>("");

  useEffect(() => {
    if (gameState === "TITLE_MENU") {
      setShuffledClues(shuffle(deck));
      setSelectedTermId(null);
      setMatchedIds([]);
      setMissPair(null);
      setScore(0);
      setHintsUsed(0);
      setHintTier(0);
      setHintTargetId(null);
      setHintText("");
    }
  }, [gameState, deck]);

  useEffect(() => {
    const selectedTerm = selectedTermId ? deck.find((d) => d.id === selectedTermId)?.term : undefined;
    onHudUpdate({ score, matched: matchedIds.length, total: deck.length, hintsUsed, activeTerm: selectedTerm });
  }, [score, matchedIds.length, deck, selectedTermId, hintsUsed, onHudUpdate]);

  const handleHint = useCallback(() => {
    if (gameState !== "PLAYING") return;
    const unmatched = deck.filter((d) => !matchedIds.includes(d.id));
    if (unmatched.length === 0) return;

    const target =
      (selectedTermId && unmatched.find((u) => u.id === selectedTermId)) ||
      (hintTargetId && unmatched.find((u) => u.id === hintTargetId)) ||
      unmatched[0];

    const nextTier = hintTargetId === target.id ? Math.min(3, hintTier + 1) : 1;
    setHintTargetId(target.id);
    setHintTier(nextTier);
    setHintsUsed((h) => h + 1);
    setSelectedTermId(target.id);
    sfx.click();

    if (nextTier === 1) {
      setHintText(`Tier 1 · Category is "${target.category}". First letter: "${target.term[0]}".`);
    } else if (nextTier === 2) {
      setHintText(`Tier 2 · Look for the highlighted clue row linked to "${target.term}".`);
    } else {
      setMatchedIds((prev) => {
        const next = prev.includes(target.id) ? prev : [...prev, target.id];
        if (next.length === deck.length) {
          setTimeout(() => {
            onFinish(score, `Matched ${deck.length} pairs · ${hintsUsed + 1} hints used`, true);
          }, 360);
        }
        return next;
      });
      setSelectedTermId(null);
      setHintTargetId(null);
      setHintTier(0);
      setHintText(`Tier 3 · Locked "${target.term}" automatically.`);
      sfx.chime();
    }
  }, [gameState, deck, matchedIds, selectedTermId, hintTargetId, hintTier, score, hintsUsed, onFinish]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "h" && gameState === "PLAYING") {
        handleHint();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [gameState, handleHint]);

  const handleSelectClue = (clue: ClueItem) => {
    if (gameState !== "PLAYING" || matchedIds.includes(clue.id)) return;
    if (!selectedTermId) return;

    if (selectedTermId === clue.id) {
      sfx.chime();
      const nextMatched = [...matchedIds, clue.id];
      const nextScore = score + 100;
      setMatchedIds(nextMatched);
      setScore(nextScore);
      setSelectedTermId(null);
      setHintTargetId(null);
      setHintTier(0);
      setHintText("");
      if (nextMatched.length === deck.length) {
        setTimeout(() => {
          onFinish(nextScore, `Matched all ${deck.length} terms · ${hintsUsed} hints used`, true);
        }, 320);
      }
    } else {
      sfx.miss();
      setScore((s) => Math.max(0, s - 15));
      setMissPair({ termId: selectedTermId, clueId: clue.id });
      setTimeout(() => setMissPair(null), 420);
    }
  };

  if (deck.length === 0) {
    return (
      <div className="flex items-center justify-center h-full p-8 text-sm text-[#525252] dark:text-[#A3A3A3] dark:bg-black">
        Load or paste a web page with readable text to populate Term Match pairs.
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white dark:bg-black p-5 sm:p-6 overflow-y-auto swiss-scroll">
      <div className="flex items-center justify-between gap-4 pb-4 mb-4 border-b border-[#E2E2E2] dark:border-[#262626]">
        <p className="text-xs text-[#525252] dark:text-[#A3A3A3]">
          {hintText || "Select a term on the left, then pair it with its matching clue."}
        </p>
        <button
          type="button"
          onClick={handleHint}
          disabled={gameState !== "PLAYING"}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-[#0A0A0A] dark:border-white text-[#0A0A0A] dark:text-white hover:bg-[#0A0A0A] hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors whitespace-nowrap shrink-0 min-h-[38px] cursor-pointer"
        >
          <Lightbulb className="w-3.5 h-3.5" />
          Hint
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[190px_1fr] gap-4 flex-1 items-start">
        <div className="flex flex-col gap-2">
          <div className="text-[11px] font-mono-num text-[#737373] dark:text-[#A3A3A3] mb-1">TERMS</div>
          {deck.map((item) => {
            const matched = matchedIds.includes(item.id);
            const selected = selectedTermId === item.id;
            const missed = missPair?.termId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={matched || gameState !== "PLAYING"}
                onClick={() => {
                  setSelectedTermId(item.id);
                  sfx.click();
                }}
                className={`min-h-[48px] px-3.5 py-2.5 text-left text-sm font-semibold border transition-all duration-150 cursor-pointer flex items-center justify-between gap-2 ${
                  matched
                    ? "bg-[#F5F5F5] dark:bg-[#0D0D0D] border-[#E2E2E2] dark:border-[#262626] text-[#737373] line-through"
                    : missed
                      ? "bg-white dark:bg-black border-[#D92626] text-[#D92626]"
                      : selected
                        ? "bg-[#0A0A0A] dark:bg-white border-[#0A0A0A] dark:border-white text-white dark:text-black"
                        : "bg-white dark:bg-black border-[#0A0A0A] dark:border-[#404040] text-[#0A0A0A] dark:text-white hover:bg-[#F5F5F5] dark:hover:bg-[#141414]"
                }`}
              >
                <span className="truncate">{item.term}</span>
                {matched ? (
                  <span className="font-mono-num text-[11px] shrink-0">✓</span>
                ) : typeof item.similarity === "number" ? (
                  <span
                    className={`font-mono-num text-[10px] shrink-0 ${
                      selected ? "text-[#D4D4D4] dark:text-[#525252]" : "text-[#737373]"
                    }`}
                  >
                    {item.similarity.toFixed(2)}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2">
          <div className="text-[11px] font-mono-num text-[#737373] dark:text-[#A3A3A3] mb-1">CLUES FROM PAGE</div>
          {shuffledClues.map((item) => {
            const matched = matchedIds.includes(item.id);
            const missed = missPair?.clueId === item.id;
            const hinted = hintTier >= 2 && hintTargetId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={matched || !selectedTermId || gameState !== "PLAYING"}
                onClick={() => handleSelectClue(item)}
                className={`min-h-[48px] px-3.5 py-2.5 text-left text-sm border transition-all duration-150 ${
                  matched
                    ? "bg-[#F5F5F5] dark:bg-[#0D0D0D] border-[#E2E2E2] dark:border-[#262626] text-[#737373]"
                    : missed
                      ? "bg-white dark:bg-black border-[#D92626] text-[#D92626]"
                      : hinted
                        ? "bg-[#FFF5F5] dark:bg-[#1F0A0A] border-[#D92626] text-[#0A0A0A] dark:text-white cursor-pointer"
                        : selectedTermId
                          ? "bg-white dark:bg-black border-[#D4D4D4] dark:border-[#333333] text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white hover:bg-[#F5F5F5] dark:hover:bg-[#141414] cursor-pointer"
                          : "bg-white dark:bg-black border-[#E2E2E2] dark:border-[#262626] text-[#525252] dark:text-[#A3A3A3]"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="leading-snug">{item.clue}</span>
                  {matched && (
                    <span className="font-mono-num text-[11px] shrink-0 text-[#0A0A0A] dark:text-white">
                      ✓ {item.term}
                    </span>
                  )}
                  {hinted && !matched && (
                    <span className="font-mono-num text-[10px] shrink-0 text-[#D92626]">
                      HINT
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
