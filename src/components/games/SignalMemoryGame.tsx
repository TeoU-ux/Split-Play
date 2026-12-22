import { useEffect, useMemo, useState } from "react";
import { sfx } from "../../lib/audio";
import type { ClueItem, GameConfig, GameState } from "../../types";

interface Props {
  gameState: GameState;
  config?: GameConfig;
  clues: ClueItem[];
  onHudUpdate: (hud: { score: number; moves: number; pairs: number; totalPairs: number; activeTerm?: string }) => void;
  onFinish: (score: number, summary: string, victory?: boolean) => void;
}

interface Card {
  uid: string;
  pairId: string;
  kind: "term" | "clue";
  text: string;
}

function buildDeck(clues: ClueItem[], pairLimit: number): Card[] {
  const subset = clues.slice(0, pairLimit);
  const cards: Card[] = [];
  for (const c of subset) {
    cards.push({ uid: `${c.id}-t`, pairId: c.id, kind: "term", text: c.term });
    cards.push({
      uid: `${c.id}-c`,
      pairId: c.id,
      kind: "clue",
      text: c.clue.length > 68 ? `${c.clue.slice(0, 65)}...` : c.clue,
    });
  }
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function SignalMemoryGame({ gameState, config, clues, onHudUpdate, onFinish }: Props) {
  const pairLimit = Math.max(3, Math.min(8, Math.round(config?.rounds ?? 6)));
  const flipDelayMs = Math.max(350, Math.min(1400, Math.round(config?.flipDelayMs ?? 620)));
  const totalPairs = useMemo(() => Math.min(pairLimit, clues.length), [clues.length, pairLimit]);
  const [cards, setCards] = useState<Card[]>(() => buildDeck(clues, pairLimit));
  const [flipped, setFlipped] = useState<string[]>([]);
  const [matchedPairs, setMatchedPairs] = useState<string[]>([]);
  const [moves, setMoves] = useState(0);
  const [score, setScore] = useState(0);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (gameState === "TITLE_MENU") {
      setCards(buildDeck(clues, pairLimit));
      setFlipped([]);
      setMatchedPairs([]);
      setMoves(0);
      setScore(0);
      setLocked(false);
    }
  }, [gameState, clues, pairLimit]);

  useEffect(() => {
    const flippedTermCard = cards.find((c) => flipped.includes(c.uid) && c.kind === "term");
    const lastMatchedId = matchedPairs[matchedPairs.length - 1];
    const matchedTerm = lastMatchedId ? clues.find((c) => c.id === lastMatchedId)?.term : undefined;
    onHudUpdate({
      score,
      moves,
      pairs: matchedPairs.length,
      totalPairs,
      activeTerm: flippedTermCard?.text || matchedTerm,
    });
  }, [score, moves, matchedPairs, totalPairs, flipped, cards, clues, onHudUpdate]);

  const handleFlip = (card: Card) => {
    if (
      gameState !== "PLAYING" ||
      locked ||
      flipped.includes(card.uid) ||
      matchedPairs.includes(card.pairId)
    ) {
      return;
    }

    sfx.flip();
    const nextFlipped = [...flipped, card.uid];
    setFlipped(nextFlipped);

    if (nextFlipped.length === 2) {
      const [firstUid, secondUid] = nextFlipped;
      const first = cards.find((c) => c.uid === firstUid);
      const second = cards.find((c) => c.uid === secondUid);
      setMoves((m) => m + 1);
      setLocked(true);

      if (first && second && first.pairId === second.pairId) {
        const nextMatched = [...matchedPairs, first.pairId];
        const nextScore = score + Math.max(40, 140 - moves * 5);
        setTimeout(() => {
          sfx.chime();
          setMatchedPairs(nextMatched);
          setScore(nextScore);
          setFlipped([]);
          setLocked(false);
          if (nextMatched.length === totalPairs) {
            onFinish(nextScore, `Cleared ${totalPairs} pairs in ${moves + 1} moves`, true);
          }
        }, 280);
      } else {
        setTimeout(() => {
          sfx.miss();
          setFlipped([]);
          setLocked(false);
        }, flipDelayMs);
      }
    }
  };

  if (totalPairs === 0) {
    return (
      <div className="flex items-center justify-center h-full p-8 text-sm text-[#525252] dark:text-[#A3A3A3] dark:bg-black">
        Load or paste a web page to build a Signal Memory board.
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white dark:bg-black p-5 sm:p-6 overflow-y-auto swiss-scroll">
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 flex-1 content-center max-w-2xl w-full mx-auto">
        {cards.map((card, idx) => {
          const isMatched = matchedPairs.includes(card.pairId);
          const isShown = isMatched || flipped.includes(card.uid);

          return (
            <button
              key={card.uid}
              type="button"
              disabled={isMatched || gameState !== "PLAYING"}
              onClick={() => handleFlip(card)}
              className={`min-h-[96px] p-3 border text-left transition-all duration-150 flex flex-col justify-between cursor-pointer ${
                isMatched
                  ? "bg-[#F5F5F5] dark:bg-[#0D0D0D] border-[#D92626] text-[#525252] dark:text-[#A3A3A3]"
                  : isShown
                    ? "bg-white dark:bg-black border-[#0A0A0A] dark:border-white text-[#0A0A0A] dark:text-white animate-swiss-pop"
                    : "bg-[#0A0A0A] dark:bg-[#141414] border-[#0A0A0A] dark:border-[#333333] text-white hover:bg-[#262626] dark:hover:bg-[#262626]"
              }`}
            >
              {isShown ? (
                <>
                  <span
                    className={`font-mono-num text-[10px] ${
                      isMatched ? "text-[#D92626]" : "text-[#737373] dark:text-[#A3A3A3]"
                    }`}
                  >
                    {isMatched ? "✓ MATCH" : card.kind === "term" ? "TERM" : "CLUE"}
                  </span>
                  <span
                    className={`leading-tight ${
                      card.kind === "term" ? "font-display text-sm font-semibold" : "text-[11px]"
                    }`}
                  >
                    {card.text}
                  </span>
                </>
              ) : (
                <>
                  <span className="font-mono-num text-[11px] text-[#737373] dark:text-[#A3A3A3]">
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  <span className="w-3 h-0.5 bg-white self-end" aria-hidden="true" />
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
