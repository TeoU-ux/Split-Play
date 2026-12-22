import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Lightbulb } from "lucide-react";
import { sfx } from "../../lib/audio";
import type { ClueItem, GameConfig, GameState, WebPageContext } from "../../types";

interface Props {
  gameState: GameState;
  config?: GameConfig;
  page: WebPageContext;
  clues: ClueItem[];
  onHudUpdate: (hud: {
    score: number;
    found: number;
    total: number;
    hintsUsed: number;
    activeTerm?: string;
  }) => void;
  onFinish: (score: number, summary: string, victory?: boolean) => void;
}

interface PlacedWord {
  word: string;
  display: string;
  cells: Array<{ r: number; c: number }>;
}

const DEFAULT_GRID_SIZE = 10;
const DIRS: Array<[number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [0, -1],
  [-1, 0],
  [-1, 1],
];

const BALANCED_SCHEDULE: Array<[number, number]> = [
  [0, 1],
  [1, 0],
  [0, 1],
  [1, 1],
  [0, -1],
  [-1, 0],
  [0, 1],
  [1, 0],
];

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildGrid(
  rawWords: string[],
  gridSize: number,
  wordLimit: number
): { grid: string[][]; placed: PlacedWord[] } {
  const maxWordLen = Math.max(4, gridSize - 1);
  const cleanCandidates = Array.from(
    new Map(
      rawWords
        .map((w) => ({
          display: w,
          word: w.toUpperCase().replace(/[^A-Z]/g, ""),
        }))
        .filter((x) => x.word.length >= 4 && x.word.length <= maxWordLen)
        .map((x) => [x.word, x])
    ).values()
  ).slice(0, wordLimit);

  const grid: string[][] = Array.from({ length: gridSize }, () =>
    Array.from({ length: gridSize }, () => "")
  );
  const placed: PlacedWord[] = [];

  // Assign a balanced set of directions (always guaranteeing horizontal + vertical)
  // while placing longer words first for reliable grid packing.
  const scheduled = cleanCandidates.map(
    (_, idx) => BALANCED_SCHEDULE[idx % BALANCED_SCHEDULE.length]
  );
  const preferredDirs = shuffleArray(scheduled);
  const orderedCandidates = [...cleanCandidates]
    .map((item, idx) => ({ item, idx, preferredDir: preferredDirs[idx] }))
    .sort((a, b) => b.item.word.length - a.item.word.length);

  for (const { item, preferredDir } of orderedCandidates) {
    const fallbackDirs = shuffleArray(
      DIRS.filter(([dr, dc]) => dr !== preferredDir[0] || dc !== preferredDir[1])
    );
    const dirOrder = [preferredDir, ...fallbackDirs];

    let ok = false;
    for (const [dr, dc] of dirOrder) {
      if (ok) break;
      const validStarts: Array<{ r0: number; c0: number }> = [];
      for (let r0 = 0; r0 < gridSize; r0++) {
        for (let c0 = 0; c0 < gridSize; c0++) {
          const endR = r0 + dr * (item.word.length - 1);
          const endC = c0 + dc * (item.word.length - 1);
          if (endR >= 0 && endR < gridSize && endC >= 0 && endC < gridSize) {
            validStarts.push({ r0, c0 });
          }
        }
      }

      for (const { r0, c0 } of shuffleArray(validStarts)) {
        let conflict = false;
        const cells: Array<{ r: number; c: number }> = [];
        for (let i = 0; i < item.word.length; i++) {
          const r = r0 + dr * i;
          const c = c0 + dc * i;
          if (grid[r][c] && grid[r][c] !== item.word[i]) {
            conflict = true;
            break;
          }
          cells.push({ r, c });
        }
        if (!conflict) {
          cells.forEach(({ r, c }, idx) => {
            grid[r][c] = item.word[idx];
          });
          placed.push({ word: item.word, display: item.display, cells });
          ok = true;
          break;
        }
      }
    }
  }

  // Restore original candidate order in the word list display
  const orderMap = new Map(cleanCandidates.map((c, idx) => [c.word, idx]));
  placed.sort((a, b) => (orderMap.get(a.word) ?? 0) - (orderMap.get(b.word) ?? 0));

  const alphabet = "ABCDEFGHILMNOPRSTUVY";
  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      if (!grid[r][c]) {
        grid[r][c] = alphabet[Math.floor(Math.random() * alphabet.length)];
      }
    }
  }
  return { grid, placed };
}

function getLineCells(
  a: { r: number; c: number },
  b: { r: number; c: number }
): Array<{ r: number; c: number }> | null {
  const dr = b.r - a.r;
  const dc = b.c - a.c;
  const steps = Math.max(Math.abs(dr), Math.abs(dc));
  if (steps === 0) return [a];
  if (dr !== 0 && dc !== 0 && Math.abs(dr) !== Math.abs(dc)) return null;
  const stepR = dr === 0 ? 0 : dr / steps;
  const stepC = dc === 0 ? 0 : dc / steps;
  const out: Array<{ r: number; c: number }> = [];
  for (let i = 0; i <= steps; i++) {
    out.push({ r: a.r + stepR * i, c: a.c + stepC * i });
  }
  return out;
}

export function WordSearchGame({
  gameState,
  config,
  page,
  clues,
  onHudUpdate,
  onFinish,
}: Props) {
  const gridSize = Math.max(8, Math.min(12, Math.round(config?.gridSize ?? DEFAULT_GRID_SIZE)));
  const wordLimit = Math.max(3, Math.min(8, Math.round(config?.rounds ?? 6)));

  const sourceWords = useMemo(() => {
    const fromClues = clues.map((c) => c.term);
    return [...fromClues, ...page.keywords];
  }, [clues, page.keywords]);

  const [puzzle, setPuzzle] = useState(() => buildGrid(sourceWords, gridSize, wordLimit));
  const [anchor, setAnchor] = useState<{ r: number; c: number } | null>(null);
  const [hoverCell, setHoverCell] = useState<{ r: number; c: number } | null>(null);
  const [foundWords, setFoundWords] = useState<string[]>([]);
  const [score, setScore] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintTier, setHintTier] = useState(0);
  const [hintWord, setHintWord] = useState<string | null>(null);
  const [hintText, setHintText] = useState("");
  const [activeTerm, setActiveTerm] = useState<string | undefined>(undefined);

  const dragActiveRef = useRef(false);
  const dragMovedRef = useRef(false);
  const anchorRef = useRef<{ r: number; c: number } | null>(null);
  const hoverCellRef = useRef<{ r: number; c: number } | null>(null);

  useEffect(() => {
    anchorRef.current = anchor;
  }, [anchor]);

  useEffect(() => {
    hoverCellRef.current = hoverCell;
  }, [hoverCell]);

  useEffect(() => {
    if (gameState === "TITLE_MENU") {
      setPuzzle(buildGrid(sourceWords, gridSize, wordLimit));
      setAnchor(null);
      setHoverCell(null);
      dragActiveRef.current = false;
      dragMovedRef.current = false;
      setFoundWords([]);
      setScore(0);
      setHintsUsed(0);
      setHintTier(0);
      setHintWord(null);
      setHintText("");
      setActiveTerm(undefined);
    }
  }, [gameState, sourceWords, gridSize, wordLimit]);

  useEffect(() => {
    onHudUpdate({
      score,
      found: foundWords.length,
      total: puzzle.placed.length,
      hintsUsed,
      activeTerm,
    });
  }, [score, foundWords.length, puzzle.placed.length, hintsUsed, activeTerm, onHudUpdate]);

  const foundCellSet = useMemo(() => {
    const set = new Set<string>();
    for (const pw of puzzle.placed) {
      if (foundWords.includes(pw.word)) {
        pw.cells.forEach((cell) => set.add(`${cell.r}-${cell.c}`));
      }
    }
    return set;
  }, [puzzle.placed, foundWords]);

  const previewCellSet = useMemo(() => {
    const set = new Set<string>();
    if (!anchor || !hoverCell) return set;
    const line = getLineCells(anchor, hoverCell);
    if (!line) return set;
    for (const cell of line) {
      set.add(`${cell.r}-${cell.c}`);
    }
    return set;
  }, [anchor, hoverCell]);

  const hintedCellSet = useMemo(() => {
    const set = new Set<string>();
    if (!hintWord || hintTier < 2) return set;
    const pw = puzzle.placed.find((p) => p.word === hintWord);
    if (!pw) return set;
    if (hintTier === 2) {
      set.add(`${pw.cells[0].r}-${pw.cells[0].c}`);
    } else if (hintTier >= 3) {
      pw.cells.slice(0, 2).forEach((cell) => set.add(`${cell.r}-${cell.c}`));
    }
    return set;
  }, [puzzle.placed, hintWord, hintTier]);

  const handleHint = useCallback(() => {
    if (gameState !== "PLAYING") return;
    const remaining = puzzle.placed.filter((p) => !foundWords.includes(p.word));
    if (remaining.length === 0) return;
    const target =
      (hintWord && remaining.find((r) => r.word === hintWord)) || remaining[0];
    const nextTier = hintWord === target.word ? Math.min(4, hintTier + 1) : 1;
    setHintWord(target.word);
    setHintTier(nextTier);
    setHintsUsed((h) => h + 1);
    setActiveTerm(target.display);
    sfx.click();

    if (nextTier === 1) {
      const dr = target.cells[1]?.r - target.cells[0].r || 0;
      const dc = target.cells[1]?.c - target.cells[0].c || 0;
      const dir =
        dr === 0 ? "horizontal" : dc === 0 ? "vertical" : "diagonal";
      setHintText(`Tier 1 · "${target.display}" runs ${dir}.`);
    } else if (nextTier === 2) {
      setHintText(`Tier 2 · Starting letter of "${target.display}" is marked.`);
    } else if (nextTier === 3) {
      setHintText(`Tier 3 · First two letters of "${target.display}" are marked.`);
    } else {
      const nextFound = [...foundWords, target.word];
      setFoundWords(nextFound);
      setHintWord(null);
      setHintTier(0);
      setHintText(`Tier 4 · Revealed "${target.display}".`);
      sfx.chime();
      if (nextFound.length === puzzle.placed.length) {
        setTimeout(() => {
          onFinish(score, `Cleared all ${puzzle.placed.length} terms · ${hintsUsed + 1} hints used`, true);
        }, 320);
      }
    }
  }, [gameState, puzzle.placed, foundWords, hintWord, hintTier, score, hintsUsed, onFinish]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "h" && gameState === "PLAYING") {
        handleHint();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [gameState, handleHint]);

  const submitLine = useCallback(
    (start: { r: number; c: number }, end: { r: number; c: number }) => {
      if (gameState !== "PLAYING") return;
      if (start.r === end.r && start.c === end.c) return;
      const line = getLineCells(start, end);
      if (!line) {
        sfx.miss();
        return;
      }
      const letters = line.map((pt) => puzzle.grid[pt.r][pt.c]).join("");
      const reversed = letters.split("").reverse().join("");
      const match = puzzle.placed.find(
        (pw) =>
          !foundWords.includes(pw.word) &&
          (pw.word === letters || pw.word === reversed)
      );
      if (match) {
        const nextFound = [...foundWords, match.word];
        const nextScore = score + 120;
        setFoundWords(nextFound);
        setScore(nextScore);
        setActiveTerm(match.display);
        setHintWord(null);
        setHintTier(0);
        setHintText(`Found "${match.display}".`);
        sfx.chime(nextFound.length);
        if (nextFound.length === puzzle.placed.length) {
          setTimeout(() => {
            onFinish(nextScore, `Found all ${puzzle.placed.length} hidden terms · ${hintsUsed} hints`, true);
          }, 320);
        }
      } else {
        sfx.miss();
      }
    },
    [gameState, puzzle.grid, puzzle.placed, foundWords, score, hintsUsed, onFinish]
  );

  useEffect(() => {
    const handlePointerUp = () => {
      if (!dragActiveRef.current) return;
      const activeAnchor = anchorRef.current;
      const endCell = hoverCellRef.current;
      const moved = dragMovedRef.current;
      dragActiveRef.current = false;
      dragMovedRef.current = false;

      if (moved && activeAnchor && endCell) {
        setAnchor(null);
        setHoverCell(null);
        submitLine(activeAnchor, endCell);
      }
    };
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [submitLine]);

  const handleCellPointerDown = (r: number, c: number) => {
    if (gameState !== "PLAYING") return;
    if (!anchor) {
      dragActiveRef.current = true;
      dragMovedRef.current = false;
      setAnchor({ r, c });
      setHoverCell({ r, c });
      sfx.click();
      return;
    }
    dragActiveRef.current = false;
    dragMovedRef.current = false;
    if (anchor.r === r && anchor.c === c) {
      setAnchor(null);
      setHoverCell(null);
      return;
    }
    const start = anchor;
    setAnchor(null);
    setHoverCell(null);
    submitLine(start, { r, c });
  };

  const handleGridPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (gameState !== "PLAYING" || !anchor) return;
    const target = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const cellEl = target?.closest("[data-ws-r]") as HTMLElement | null;
    if (!cellEl) return;
    const r = Number(cellEl.dataset.wsR);
    const c = Number(cellEl.dataset.wsC);
    if (Number.isNaN(r) || Number.isNaN(c)) return;
    if (dragActiveRef.current && (r !== anchor.r || c !== anchor.c)) {
      dragMovedRef.current = true;
    }
    setHoverCell((prev) => (prev?.r === r && prev?.c === c ? prev : { r, c }));
  };

  const handleCellKeyboardClick = (
    r: number,
    c: number,
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    // Pointer interactions are handled on pointerdown/pointerup; detail === 0 is keyboard activation.
    if (e.detail !== 0 || gameState !== "PLAYING") return;
    if (!anchor) {
      setAnchor({ r, c });
      setHoverCell({ r, c });
      sfx.click();
      return;
    }
    if (anchor.r === r && anchor.c === c) {
      setAnchor(null);
      setHoverCell(null);
      return;
    }
    const start = anchor;
    setAnchor(null);
    setHoverCell(null);
    submitLine(start, { r, c });
  };

  if (puzzle.placed.length === 0) {
    return (
      <div className="flex items-center justify-center h-full p-8 text-sm text-[#525252] dark:text-[#A3A3A3] dark:bg-black">
        Load a page with terms to populate the Word Search matrix.
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white dark:bg-black p-4 sm:p-5 overflow-y-auto swiss-scroll">
      <div className="flex items-center justify-between gap-3 pb-3 mb-3 border-b border-[#E2E2E2] dark:border-[#262626]">
        <p className="text-xs text-[#525252] dark:text-[#A3A3A3] truncate">
          {hintText || "Drag or click first then last letter (horizontal, vertical, diagonal)."}
        </p>
        <button
          type="button"
          onClick={handleHint}
          disabled={gameState !== "PLAYING"}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#0A0A0A] dark:border-white text-[#0A0A0A] dark:text-white hover:bg-[#0A0A0A] hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors whitespace-nowrap shrink-0 min-h-[36px] cursor-pointer"
        >
          <Lightbulb className="w-3.5 h-3.5" />
          Hint
        </button>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center gap-4 min-h-0">
        <div
          onPointerMove={handleGridPointerMove}
          onPointerLeave={() => {
            if (!dragActiveRef.current) setHoverCell(null);
          }}
          className="grid gap-0.5 bg-[#E2E2E2] dark:bg-[#262626] p-0.5 border border-[#0A0A0A] dark:border-white w-full max-w-[390px] touch-none select-none"
          style={{ gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))` }}
        >
          {puzzle.grid.map((row, r) =>
            row.map((letter, c) => {
              const key = `${r}-${c}`;
              const isAnchor = anchor?.r === r && anchor?.c === c;
              const isPreview = !isAnchor && previewCellSet.has(key);
              const isFound = foundCellSet.has(key);
              const isHinted = hintedCellSet.has(key);

              return (
                <button
                  key={key}
                  type="button"
                  data-ws-r={r}
                  data-ws-c={c}
                  disabled={gameState !== "PLAYING"}
                  onPointerDown={() => handleCellPointerDown(r, c)}
                  onClick={(e) => handleCellKeyboardClick(r, c, e)}
                  aria-label={`Row ${r + 1} column ${c + 1} letter ${letter}`}
                  className={`aspect-square flex items-center justify-center font-mono-num text-xs sm:text-sm font-semibold transition-colors cursor-pointer select-none ${
                    isAnchor
                      ? "bg-[#0A0A0A] dark:bg-white text-white dark:text-black"
                      : isPreview
                        ? "bg-[#D4D4D4] dark:bg-[#333333] text-[#0A0A0A] dark:text-white"
                        : isFound
                          ? "bg-[#D92626] text-white"
                          : isHinted
                            ? "bg-[#FFF5F5] dark:bg-[#2A0D0D] text-[#D92626]"
                            : "bg-white dark:bg-black text-[#0A0A0A] dark:text-white hover:bg-[#F5F5F5] dark:hover:bg-[#171717]"
                  }`}
                >
                  {letter}
                </button>
              );
            })
          )}
        </div>

        <div className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 max-w-md text-xs font-mono-num">
          {puzzle.placed.map((pw) => {
            const done = foundWords.includes(pw.word);
            return (
              <button
                key={pw.word}
                type="button"
                onClick={() => setActiveTerm(pw.display)}
                className={`cursor-pointer ${
                  done
                    ? "text-[#737373] line-through"
                    : activeTerm === pw.display
                      ? "text-[#D92626] font-semibold"
                      : "text-[#0A0A0A] dark:text-white font-medium hover:text-[#D92626]"
                }`}
              >
                {pw.display}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
