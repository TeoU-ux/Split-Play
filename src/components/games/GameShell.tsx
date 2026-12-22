import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Heart, Pause, Play, RotateCcw, Volume2, VolumeX, Copy } from "lucide-react";
import { sfx } from "../../lib/audio";
import { getActiveCluesForGame } from "../../lib/storage";
import type { GameRecord, GameState, WebPageContext } from "../../types";
import { GameArtwork } from "./GameArtwork";
import { MarginDropGame } from "./MarginDropGame";
import { FocusDriftGame } from "./FocusDriftGame";
import { GridBreakGame } from "./GridBreakGame";
import { TermMatchGame } from "./TermMatchGame";
import { ContextQuizGame } from "./ContextQuizGame";
import { SignalMemoryGame } from "./SignalMemoryGame";
import { TypingSprintGame } from "./TypingSprintGame";
import { WordSearchGame } from "./WordSearchGame";
import { ApexDriveGame } from "./ApexDriveGame";
import { MazeChaseGame } from "./MazeChaseGame";
import { VectorSnakeGame } from "./VectorSnakeGame";
import { OrbitalInvadersGame } from "./OrbitalInvadersGame";
import { CustomSandboxGame } from "./CustomSandboxGame";

interface Props {
  game: GameRecord;
  page: WebPageContext;
  clueScores: Record<string, number>;
  gameMatchScore?: number;
  muted: boolean;
  isDark: boolean;
  isDailyMode?: boolean;
  onToggleMute: () => void;
  onBack: () => void;
  onToggleFavorite: (gameId: string) => void;
  onRemix: (game: GameRecord) => void;
  onRecordScore: (gameId: string, score: number, isDaily?: boolean) => void;
  onActiveTermChange?: (term: string) => void;
}

export function GameShell({
  game,
  page,
  clueScores,
  gameMatchScore,
  muted,
  isDark,
  isDailyMode = false,
  onToggleMute,
  onBack,
  onToggleFavorite,
  onRemix,
  onRecordScore,
  onActiveTermChange,
}: Props) {
  const [gameState, setGameState] = useState<GameState>("TITLE_MENU");
  const [sessionId, setSessionId] = useState(0);
  const [score, setScore] = useState(0);
  const [secondaryLabel, setSecondaryLabel] = useState("");
  const [activeTerm, setActiveTerm] = useState("");
  const [summaryText, setSummaryText] = useState("");
  const [wasVictory, setWasVictory] = useState(false);

  const clues = useMemo(
    () => getActiveCluesForGame(game, page, clueScores),
    [game, page, clueScores]
  );

  useEffect(() => {
    setGameState("TITLE_MENU");
    setSessionId((n) => n + 1);
    setScore(0);
    setSecondaryLabel("");
    setActiveTerm("");
    setSummaryText("");
    setWasVictory(false);
  }, [game.id]);

  useEffect(() => {
    onActiveTermChange?.(gameState === "PLAYING" ? activeTerm : "");
  }, [activeTerm, gameState, onActiveTermChange]);

  useEffect(() => {
    return () => {
      onActiveTermChange?.("");
    };
  }, [onActiveTermChange]);

  const startGame = useCallback(() => {
    setScore(0);
    setActiveTerm("");
    setSummaryText("");
    setWasVictory(false);
    setSessionId((n) => n + 1);
    setGameState("PLAYING");
    sfx.jump();
  }, []);

  const handleFinish = useCallback(
    (finalScore: number, summary: string, victory = false) => {
      setScore(finalScore);
      setSummaryText(summary);
      setWasVictory(victory);
      setGameState(victory ? "ROUND_SUMMARY" : "GAME_OVER");
      onRecordScore(game.id, finalScore, isDailyMode);
      if (victory) sfx.victory();
      else sfx.gameOver();
    },
    [game.id, isDailyMode, onRecordScore]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT");
      if (inInput) return;

      if (gameState === "TITLE_MENU" && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        startGame();
      } else if (e.key === "Escape") {
        if (gameState === "PLAYING") setGameState("PAUSED");
        else if (gameState === "PAUSED") setGameState("PLAYING");
      } else if (
        (gameState === "GAME_OVER" || gameState === "ROUND_SUMMARY") &&
        e.key === "Enter"
      ) {
        e.preventDefault();
        startGame();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [gameState, startGame]);

  const isCanvas =
    game.engine === "margin-drop" ||
    game.engine === "focus-drift" ||
    game.engine === "grid-break" ||
    game.engine === "apex-drive" ||
    game.engine === "maze-chase" ||
    game.engine === "vector-snake" ||
    game.engine === "orbital-invaders";

  return (
    <div className="flex flex-col h-full w-full bg-white dark:bg-black overflow-hidden">
      {/* Slim perimeter HUD rail */}
      <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-1.5 sm:py-2.5 border-b border-[#E2E2E2] dark:border-[#262626] bg-white dark:bg-black shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              sfx.click();
              onBack();
            }}
            className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-1 sm:px-0 text-xs font-medium text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Hub
          </button>
          <span className="text-[#D4D4D4] dark:text-[#404040]" aria-hidden="true">/</span>
          <span className="font-display text-sm font-semibold text-[#0A0A0A] dark:text-white truncate">
            {game.title}
          </span>
          {isDailyMode && (
            <span className="font-mono-num text-[10px] font-semibold text-[#D92626] shrink-0">
              DAILY
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {gameState === "PLAYING" && game.engine !== "custom-sandbox" && (
            <div className="hidden sm:flex items-center gap-2.5 text-xs font-mono-num text-[#0A0A0A] dark:text-white">
              <span>SCORE {score}</span>
              {secondaryLabel && (
                <>
                  <span className="text-[#D4D4D4] dark:text-[#404040]" aria-hidden="true">·</span>
                  <span className="text-[#525252] dark:text-[#A3A3A3]">{secondaryLabel}</span>
                </>
              )}
              {activeTerm && (
                <>
                  <span className="text-[#D4D4D4] dark:text-[#404040]" aria-hidden="true">·</span>
                  <span className="text-[#D92626] max-w-[96px] truncate">{activeTerm}</span>
                </>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              sfx.click();
              onToggleFavorite(game.id);
            }}
            title={game.favorite ? "Remove favorite" : "Favorite game"}
            aria-label={game.favorite ? "Remove favorite" : "Favorite game"}
            className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white transition-colors cursor-pointer"
          >
            <Heart
              className="w-4 h-4"
              fill={game.favorite ? "#D92626" : "none"}
              stroke={game.favorite ? "#D92626" : "currentColor"}
            />
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleMute();
              if (muted) setTimeout(() => sfx.click(), 30);
            }}
            title={muted ? "Unmute audio" : "Mute audio"}
            aria-label={muted ? "Unmute audio" : "Mute audio"}
            className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {gameState === "PLAYING" && (
            <button
              type="button"
              onClick={() => {
                sfx.click();
                setGameState("PAUSED");
              }}
              title="Pause (Esc)"
              aria-label="Pause"
              className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white transition-colors cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Compact live HUD bar on mobile for all non-canvas engines */}
      {!isCanvas && gameState === "PLAYING" && game.engine !== "custom-sandbox" && (
        <div className="sm:hidden flex items-center justify-between gap-2 px-3.5 py-1.5 border-b border-[#E2E2E2] dark:border-[#262626] bg-[#F5F5F5] dark:bg-[#0D0D0D] text-[11px] font-mono-num shrink-0">
          <span className="font-semibold text-[#0A0A0A] dark:text-white">
            SCORE {score}
          </span>
          <div className="flex items-center gap-2 min-w-0">
            {secondaryLabel && (
              <span className="text-[#525252] dark:text-[#A3A3A3] truncate">
                {secondaryLabel}
              </span>
            )}
            {activeTerm && (
              <span className="text-[#D92626] font-semibold max-w-[100px] truncate">
                {activeTerm}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Main isolated game viewport */}
      <div className="relative flex-1 min-h-0 overflow-hidden bg-white dark:bg-black">
        {game.engine === "margin-drop" && (
          <MarginDropGame
            key={`md-${sessionId}`}
            gameState={gameState}
            config={game.config}
            clues={clues}
            isDark={isDark}
            onHudUpdate={(hud) => {
              setScore(hud.score);
              setSecondaryLabel(`BALLS ${hud.remaining} · ×${hud.combo}`);
              if (hud.lastTerm) setActiveTerm(hud.lastTerm);
            }}
            onFinish={handleFinish}
          />
        )}

        {game.engine === "focus-drift" && (
          <FocusDriftGame
            key={`fd-${sessionId}`}
            gameState={gameState}
            config={game.config}
            clues={clues}
            isDark={isDark}
            onHudUpdate={(hud) => {
              setScore(hud.score);
              setSecondaryLabel(`NODES ${hud.nodes} · ${hud.speedMult.toFixed(1)}×`);
              if (hud.lastTerm) setActiveTerm(hud.lastTerm);
            }}
            onFinish={handleFinish}
          />
        )}

        {game.engine === "grid-break" && (
          <GridBreakGame
            key={`gb-${sessionId}`}
            gameState={gameState}
            config={game.config}
            clues={clues}
            isDark={isDark}
            onHudUpdate={(hud) => {
              setScore(hud.score);
              setSecondaryLabel(`LIVES ${hud.lives} · LEFT ${hud.bricksLeft}`);
              if (hud.lastTerm) setActiveTerm(hud.lastTerm);
            }}
            onFinish={handleFinish}
          />
        )}

        {game.engine === "term-match" && (
          <TermMatchGame
            key={`tm-${sessionId}`}
            gameState={gameState}
            config={game.config}
            clues={clues}
            onHudUpdate={(hud) => {
              setScore(hud.score);
              setSecondaryLabel(`${hud.matched}/${hud.total} PAIRED`);
              if (hud.activeTerm) setActiveTerm(hud.activeTerm);
            }}
            onFinish={handleFinish}
          />
        )}

        {game.engine === "context-quiz" && (
          <ContextQuizGame
            key={`cq-${sessionId}`}
            gameState={gameState}
            config={game.config}
            clues={clues}
            onHudUpdate={(hud) => {
              setScore(hud.score);
              setSecondaryLabel(`${hud.index}/${hud.total} · STREAK ${hud.streak}`);
              if (hud.activeTerm) setActiveTerm(hud.activeTerm);
            }}
            onFinish={handleFinish}
          />
        )}

        {game.engine === "signal-memory" && (
          <SignalMemoryGame
            key={`sm-${sessionId}`}
            gameState={gameState}
            config={game.config}
            clues={clues}
            onHudUpdate={(hud) => {
              setScore(hud.score);
              setSecondaryLabel(`MOVES ${hud.moves} · ${hud.pairs}/${hud.totalPairs}`);
              if (hud.activeTerm) setActiveTerm(hud.activeTerm);
            }}
            onFinish={handleFinish}
          />
        )}

        {game.engine === "typing-sprint" && (
          <TypingSprintGame
            key={`ts-${sessionId}`}
            gameState={gameState}
            config={game.config}
            page={page}
            clues={clues}
            onHudUpdate={(hud) => {
              setScore(hud.score);
              setSecondaryLabel(`${hud.wpm} WPM · ${hud.accuracy}%`);
              if (hud.activeTerm) setActiveTerm(hud.activeTerm);
            }}
            onFinish={handleFinish}
          />
        )}

        {game.engine === "word-search" && (
          <WordSearchGame
            key={`ws-${sessionId}`}
            gameState={gameState}
            config={game.config}
            page={page}
            clues={clues}
            onHudUpdate={(hud) => {
              setScore(hud.score);
              setSecondaryLabel(`${hud.found}/${hud.total} FOUND`);
              if (hud.activeTerm) setActiveTerm(hud.activeTerm);
            }}
            onFinish={handleFinish}
          />
        )}

        {game.engine === "apex-drive" && (
          <ApexDriveGame
            key={`ad-${sessionId}`}
            gameState={gameState}
            config={game.config}
            clues={clues}
            isDark={isDark}
            onHudUpdate={(hud) => {
              setScore(hud.score);
              setSecondaryLabel(`${hud.speedKmh} KM/H · ${hud.distanceM}M`);
              if (hud.lastTerm) setActiveTerm(hud.lastTerm);
            }}
            onFinish={handleFinish}
          />
        )}

        {game.engine === "maze-chase" && (
          <MazeChaseGame
            key={`mc-${sessionId}`}
            gameState={gameState}
            config={game.config}
            clues={clues}
            isDark={isDark}
            onHudUpdate={(hud) => {
              setScore(hud.score);
              setSecondaryLabel(`DOTS ${hud.dotsLeft} · LIVES ${hud.lives}`);
              if (hud.lastTerm) setActiveTerm(hud.lastTerm);
            }}
            onFinish={handleFinish}
          />
        )}

        {game.engine === "vector-snake" && (
          <VectorSnakeGame
            key={`vs-${sessionId}`}
            gameState={gameState}
            config={game.config}
            clues={clues}
            isDark={isDark}
            onHudUpdate={(hud) => {
              setScore(hud.score);
              setSecondaryLabel(`LEN ${hud.length} · STREAK ${hud.streak}`);
              if (hud.lastTerm) setActiveTerm(hud.lastTerm);
            }}
            onFinish={handleFinish}
          />
        )}

        {game.engine === "orbital-invaders" && (
          <OrbitalInvadersGame
            key={`oi-${sessionId}`}
            gameState={gameState}
            config={game.config}
            clues={clues}
            isDark={isDark}
            onHudUpdate={(hud) => {
              setScore(hud.score);
              setSecondaryLabel(`WAVE ${hud.wave} · LIVES ${hud.lives}`);
              if (hud.lastTerm) setActiveTerm(hud.lastTerm);
            }}
            onFinish={handleFinish}
          />
        )}

        {game.engine === "custom-sandbox" && (
          <CustomSandboxGame
            key={`cs-${sessionId}`}
            title={game.title}
            html={
              game.sandboxHtml ||
              "<!doctype html><html><body style='font-family:sans-serif;padding:24px'>No sandbox markup saved yet.</body></html>"
            }
          />
        )}

        {/* Title Screen overlay */}
        {gameState === "TITLE_MENU" && (
          <div className="absolute inset-0 bg-white dark:bg-black flex flex-col items-center justify-center p-6 sm:p-10 text-center">
            <div className="w-full max-w-md flex flex-col items-center">
              <div className="w-48 h-24 border border-[#0A0A0A] dark:border-white mb-6 overflow-hidden">
                <GameArtwork engine={game.engine} compact isDark={isDark} />
              </div>

              <div className="text-xs font-mono-num text-[#737373] dark:text-[#A3A3A3] mb-2">
                {game.category} · {game.difficulty}
                {typeof gameMatchScore === "number" ? ` · Match ${gameMatchScore.toFixed(2)}` : ""}
              </div>

              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0A0A0A] dark:text-white [text-wrap:balance]">
                {game.title}
              </h1>

              <p className="text-sm text-[#525252] dark:text-[#A3A3A3] mt-3 leading-relaxed max-w-sm">
                {game.description}
              </p>

              <div className="mt-4 text-xs font-mono-num text-[#525252] dark:text-[#A3A3A3]">
                Synced to: <span className="text-[#0A0A0A] dark:text-white">{page.title}</span>
              </div>

              <div className="mt-7 flex items-center gap-3">
                <button
                  type="button"
                  onClick={startGame}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-sm font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Start Game
                </button>
                <button
                  type="button"
                  onClick={() => onRemix(game)}
                  className="inline-flex items-center gap-1.5 px-4 py-3 border border-[#D4D4D4] dark:border-[#404040] text-[#0A0A0A] dark:text-white text-sm font-medium hover:border-[#0A0A0A] dark:hover:border-white transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Remix
                </button>
              </div>

              <p className="mt-6 text-xs font-mono-num text-[#737373] dark:text-[#A3A3A3]">
                {game.controlsHint}
                {game.highScore > 0 ? ` · Best ${game.highScore}` : ""}
              </p>
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {gameState === "PAUSED" && (
          <div className="absolute inset-0 bg-white/95 dark:bg-black/95 flex items-center justify-center p-6">
            <div className="w-full max-w-xs border border-[#0A0A0A] dark:border-white bg-white dark:bg-[#0D0D0D] p-6 text-center">
              <div className="text-xs font-mono-num text-[#737373] dark:text-[#A3A3A3] mb-1">PAUSED</div>
              <h2 className="font-display text-2xl font-bold text-[#0A0A0A] dark:text-white">{game.title}</h2>
              <div className="mt-2 font-mono-num text-sm text-[#525252] dark:text-[#A3A3A3]">Score {score}</div>
              <div className="mt-6 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setGameState("PLAYING")}
                  className="w-full py-2.5 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-sm font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] transition-colors cursor-pointer min-h-[44px]"
                >
                  Resume
                </button>
                <button
                  type="button"
                  onClick={startGame}
                  className="w-full py-2.5 border border-[#0A0A0A] dark:border-white text-[#0A0A0A] dark:text-white text-sm font-medium hover:bg-[#F5F5F5] dark:hover:bg-[#1A1A1A] transition-colors cursor-pointer min-h-[44px]"
                >
                  Restart
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="w-full py-2 text-xs text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white transition-colors cursor-pointer"
                >
                  Back to Discover
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Victory / Game Over Modal */}
        {(gameState === "GAME_OVER" || gameState === "ROUND_SUMMARY") && (
          <div className="absolute inset-0 bg-white/95 dark:bg-black/95 flex items-center justify-center p-6">
            <div className="w-full max-w-sm border border-[#0A0A0A] dark:border-white bg-white dark:bg-[#0D0D0D] p-7 text-center">
              <div
                className={`text-xs font-mono-num mb-1 ${
                  wasVictory ? "text-[#0A0A0A] dark:text-white" : "text-[#D92626]"
                }`}
              >
                {wasVictory ? "ROUND COMPLETE" : "GAME OVER"}
              </div>
              <h2 className="font-display text-3xl font-bold font-mono-num text-[#0A0A0A] dark:text-white">
                {score}
              </h2>
              <p className="text-sm text-[#525252] dark:text-[#A3A3A3] mt-2">{summaryText}</p>
              <div className="mt-3 text-xs font-mono-num text-[#737373] dark:text-[#A3A3A3]">
                Best {Math.max(game.highScore, score)} · Plays {game.plays}
              </div>

              <div className="mt-6 flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={startGame}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-sm font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] transition-colors cursor-pointer min-h-[44px]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Play Again
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="px-4 py-2.5 border border-[#D4D4D4] dark:border-[#404040] text-[#0A0A0A] dark:text-white text-sm font-medium hover:border-[#0A0A0A] dark:hover:border-white transition-colors cursor-pointer min-h-[44px]"
                >
                  All Games
                </button>
              </div>
            </div>
          </div>
        )}

        {isCanvas && gameState === "PLAYING" && (
          <div className="sm:hidden pointer-events-none absolute top-2 left-3 right-3 flex justify-between text-[11px] font-mono-num text-[#0A0A0A] dark:text-white">
            <span>{score}</span>
            <span>{secondaryLabel}</span>
          </div>
        )}
      </div>
    </div>
  );
}
