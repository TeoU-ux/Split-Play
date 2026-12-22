import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "firebase/auth";
import {
  Globe,
  LogIn,
  Play,
  RefreshCw,
  Trash2,
  Trophy,
  UploadCloud,
} from "lucide-react";
import {
  deleteLeaderboardEntry,
  fetchLeaderboardEntries,
  submitLeaderboardScore,
  syncAllLocalScoresToLeaderboard,
  type LeaderboardEntry,
} from "../lib/firebase";
import { sfx } from "../lib/audio";
import type { GameRecord } from "../types";

interface Props {
  games: GameRecord[];
  user: User | null;
  authBusy: boolean;
  initialGameId?: string | null;
  onSignIn: () => void;
  onPlayGame: (game: GameRecord) => void;
}

interface GlobalPlayerRow {
  ownerId: string;
  playerName: string;
  photoURL?: string;
  totalScore: number;
  bestSingle: number;
  bestGameTitle: string;
  gamesCount: number;
  updatedAt: number;
}

function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return "just now";
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d ago`;
  return new Date(timestampMs).toLocaleDateString();
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "PL";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function parseFriendlyError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.toLowerCase().includes("quota exceeded")) {
    return "Daily Firestore quota reached. Rankings will reset at midnight Pacific.";
  }
  if (raw.toLowerCase().includes("insufficient permissions") || raw.toLowerCase().includes("permission-denied")) {
    return "Unable to access leaderboard right now. Sign in with a verified account to post scores.";
  }
  return "Could not load global scores. Try refreshing in a moment.";
}

export function LeaderboardView({
  games,
  user,
  authBusy,
  initialGameId,
  onSignIn,
  onPlayGame,
}: Props) {
  const [selectedGameId, setSelectedGameId] = useState<string>(initialGameId || "all");
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [stripFade, setStripFade] = useState({ left: false, right: false });

  const stripRef = useRef<HTMLDivElement>(null);

  const selectedGame = useMemo(
    () => (selectedGameId === "all" ? null : games.find((g) => g.id === selectedGameId) ?? null),
    [games, selectedGameId]
  );

  const localGamesWithScores = useMemo(
    () => games.filter((g) => g.highScore > 0),
    [games]
  );

  const loadRankings = useCallback(async (targetGameId: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLeaderboardEntries(
        targetGameId === "all" ? undefined : targetGameId,
        targetGameId === "all" ? 120 : 50
      );
      setEntries(data);
    } catch (err) {
      setError(parseFriendlyError(err));
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRankings(selectedGameId);
  }, [selectedGameId, loadRankings]);

  useEffect(() => {
    if (initialGameId && initialGameId !== selectedGameId) {
      setSelectedGameId(initialGameId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialGameId]);

  const updateStripFade = useCallback(() => {
    const el = stripRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setStripFade({
      left: el.scrollLeft > 2,
      right: maxScroll > 2 && el.scrollLeft < maxScroll - 2,
    });
  }, []);

  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        const atStart = el.scrollLeft <= 0 && e.deltaY < 0;
        const atEnd = el.scrollLeft >= el.scrollWidth - el.clientWidth - 1 && e.deltaY > 0;
        if (!atStart && !atEnd) {
          e.preventDefault();
          el.scrollLeft += e.deltaY;
        }
      }
    };
    updateStripFade();
    const ro = new ResizeObserver(updateStripFade);
    ro.observe(el);
    el.addEventListener("wheel", handleWheel, { passive: false });
    el.addEventListener("scroll", updateStripFade, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", handleWheel);
      el.removeEventListener("scroll", updateStripFade);
    };
  }, [updateStripFade, games.length]);

  const globalRows = useMemo<GlobalPlayerRow[]>(() => {
    if (selectedGameId !== "all") return [];
    const byPlayer = new Map<string, GlobalPlayerRow>();
    for (const entry of entries) {
      const existing = byPlayer.get(entry.ownerId);
      if (!existing) {
        byPlayer.set(entry.ownerId, {
          ownerId: entry.ownerId,
          playerName: entry.playerName,
          photoURL: entry.photoURL,
          totalScore: entry.score,
          bestSingle: entry.score,
          bestGameTitle: entry.gameTitle,
          gamesCount: 1,
          updatedAt: entry.updatedAt,
        });
      } else {
        existing.totalScore += entry.score;
        existing.gamesCount += 1;
        if (entry.score > existing.bestSingle) {
          existing.bestSingle = entry.score;
          existing.bestGameTitle = entry.gameTitle;
        }
        if (entry.updatedAt > existing.updatedAt) {
          existing.updatedAt = entry.updatedAt;
          existing.playerName = entry.playerName;
          if (entry.photoURL) existing.photoURL = entry.photoURL;
        }
      }
    }
    return Array.from(byPlayer.values()).sort(
      (a, b) => b.totalScore - a.totalScore || b.bestSingle - a.bestSingle
    );
  }, [entries, selectedGameId]);

  const myCurrentPostedScore = useMemo(() => {
    if (!user || !selectedGame) return 0;
    const match = entries.find((e) => e.ownerId === user.uid);
    return match ? match.score : 0;
  }, [entries, selectedGame, user]);

  const canPostHigherForSelected = Boolean(
    user && selectedGame && selectedGame.highScore > myCurrentPostedScore
  );

  const handleSyncAll = async () => {
    if (!user || syncing) return;
    sfx.click();
    setSyncing(true);
    setNotice(null);
    setError(null);
    try {
      const count = await syncAllLocalScoresToLeaderboard(user, games);
      setNotice(
        count > 0
          ? `Synced ${count} high ${count === 1 ? "score" : "scores"} to global rankings.`
          : "All your local bests are already up to date."
      );
      await loadRankings(selectedGameId);
      setTimeout(() => setNotice(null), 4000);
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setSyncing(false);
    }
  };

  const handlePostSelectedBest = async () => {
    if (!user || !selectedGame || syncing) return;
    sfx.click();
    setSyncing(true);
    setNotice(null);
    setError(null);
    try {
      await submitLeaderboardScore(user, selectedGame, selectedGame.highScore);
      setNotice(`Posted ${selectedGame.highScore.toLocaleString()} for ${selectedGame.title}.`);
      await loadRankings(selectedGameId);
      setTimeout(() => setNotice(null), 4000);
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setSyncing(false);
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    if (!user || deletingId) return;
    sfx.click();
    setDeletingId(entryId);
    setError(null);
    try {
      await deleteLeaderboardEntry(entryId);
      setEntries((prev) => prev.filter((e) => e.id !== entryId));
      setNotice("Removed your score from this board.");
      setTimeout(() => setNotice(null), 3500);
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setDeletingId(null);
    }
  };

  const podiumItems =
    selectedGameId === "all"
      ? globalRows.slice(0, 3).map((r, idx) => ({
          key: r.ownerId,
          rank: idx + 1,
          name: r.playerName,
          photoURL: r.photoURL,
          score: r.totalScore,
          meta: `${r.gamesCount} ${r.gamesCount === 1 ? "game" : "games"} · Best: ${r.bestGameTitle}`,
          isMe: Boolean(user && r.ownerId === user.uid),
        }))
      : entries.slice(0, 3).map((e, idx) => ({
          key: e.id,
          rank: idx + 1,
          name: e.playerName,
          photoURL: e.photoURL,
          score: e.score,
          meta: `${e.plays} ${e.plays === 1 ? "play" : "plays"} · ${formatRelativeTime(e.updatedAt)}`,
          isMe: Boolean(user && e.ownerId === user.uid),
        }));

  const rowCount = selectedGameId === "all" ? globalRows.length : entries.length;

  return (
    <div className="flex flex-col h-full bg-white dark:bg-black overflow-hidden">
      {/* Header */}
      <div className="px-4 sm:px-5 pt-3.5 sm:pt-4 pb-3 sm:pb-3.5 border-b border-[#E2E2E2] dark:border-[#262626] shrink-0">
        <div className="flex items-start justify-between gap-3 sm:gap-4 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#D92626] shrink-0" />
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#0A0A0A] dark:text-white leading-none">
                Leaderboard
              </h1>
            </div>
            <p className="text-xs text-[#525252] dark:text-[#A3A3A3] mt-1.5 flex items-center gap-1.5 truncate">
              <Globe className="w-3 h-3 shrink-0" />
              Worldwide high scores ·{" "}
              <span className="text-[#0A0A0A] dark:text-white font-medium">
                {selectedGame ? selectedGame.title : "All Games Combined"}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                sfx.click();
                void loadRankings(selectedGameId);
              }}
              disabled={loading}
              aria-label="Refresh leaderboard"
              title="Refresh rankings"
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 px-2.5 py-2 border border-[#D4D4D4] dark:border-[#333333] text-xs font-medium text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            {user ? (
              localGamesWithScores.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleSyncAll()}
                  disabled={syncing}
                  className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-2 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  {syncing ? "Syncing…" : "Sync Bests"}
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-2 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <LogIn className="w-3.5 h-3.5" />
                {authBusy ? "Signing in…" : "Sign in to Rank"}
              </button>
            )}
          </div>
        </div>

        {/* Scrollbar-free Game Filter Strip */}
        <div
          ref={stripRef}
          className={`flex items-center gap-1 mt-3.5 overflow-x-auto no-scrollbar select-none ${
            stripFade.left && stripFade.right
              ? "scroll-fade-both"
              : stripFade.left
              ? "scroll-fade-left"
              : stripFade.right
              ? "scroll-fade-right"
              : ""
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              sfx.click();
              setSelectedGameId("all");
              e.currentTarget.scrollIntoView({
                behavior: "smooth",
                inline: "nearest",
                block: "nearest",
              });
            }}
            className={`min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedGameId === "all"
                ? "bg-[#0A0A0A] dark:bg-white text-white dark:text-black"
                : "text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white hover:bg-[#F5F5F5] dark:hover:bg-[#141414]"
            }`}
          >
            All Games
          </button>
          {games.map((g) => {
            const active = selectedGameId === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={(e) => {
                  sfx.click();
                  setSelectedGameId(g.id);
                  e.currentTarget.scrollIntoView({
                    behavior: "smooth",
                    inline: "nearest",
                    block: "nearest",
                  });
                }}
                className={`min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-[#0A0A0A] dark:bg-white text-white dark:text-black"
                    : "text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white hover:bg-[#F5F5F5] dark:hover:bg-[#141414]"
                }`}
              >
                {g.title}
              </button>
            );
          })}
        </div>

        {/* Status Feedback */}
        {error && (
          <div className="mt-2.5 text-xs text-[#D92626] leading-snug">{error}</div>
        )}
        {notice && (
          <div className="mt-2.5 text-xs text-[#0A0A0A] dark:text-white font-medium leading-snug">
            {notice}
          </div>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto swiss-scroll p-4 sm:p-5 space-y-4 sm:space-y-5">
        {/* Selected Game Action / Unposted Local Best Banner */}
        {selectedGame && (
          <div className="flex items-center justify-between gap-3 flex-wrap border border-[#E2E2E2] dark:border-[#262626] bg-[#F5F5F5] dark:bg-[#0D0D0D] px-4 py-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#0A0A0A] dark:text-white truncate">
                {selectedGame.title}
              </div>
              <div className="text-[11px] font-mono-num text-[#525252] dark:text-[#A3A3A3] mt-0.5">
                {selectedGame.highScore > 0
                  ? `Your best: ${selectedGame.highScore.toLocaleString()}`
                  : "No local score recorded yet"}
                {user && myCurrentPostedScore > 0
                  ? ` · Global: ${myCurrentPostedScore.toLocaleString()}`
                  : ""}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {canPostHigherForSelected && (
                <button
                  type="button"
                  onClick={() => void handlePostSelectedBest()}
                  disabled={syncing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#D92626] text-[#D92626] text-xs font-semibold hover:bg-[#D92626] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  Post {selectedGame.highScore.toLocaleString()}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  sfx.click();
                  onPlayGame(selectedGame);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Play
              </button>
            </div>
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <div className="space-y-2 py-2">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="h-12 border border-[#E2E2E2] dark:border-[#262626] bg-[#F5F5F5] dark:bg-[#0D0D0D] animate-pulse"
              />
            ))}
          </div>
        ) : rowCount === 0 ? (
          <div className="border border-dashed border-[#D4D4D4] dark:border-[#333333] p-10 text-center">
            <Trophy className="w-8 h-8 text-[#737373] dark:text-[#525252] mx-auto mb-3" />
            <h2 className="font-display text-base font-bold text-[#0A0A0A] dark:text-white">
              No scores posted yet
            </h2>
            <p className="text-xs text-[#525252] dark:text-[#A3A3A3] mt-1.5 max-w-xs mx-auto leading-relaxed">
              {user
                ? selectedGame
                  ? `Play ${selectedGame.title} to claim the #1 worldwide spot.`
                  : "Finish any mini-game or sync your local high scores to open the global board."
                : "Sign in with Google to publish your mini-game high scores and claim #1."}
            </p>
            <div className="flex items-center justify-center gap-2 mt-4">
              {!user ? (
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={authBusy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] transition-colors cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Sign in to Post Score
                </button>
              ) : selectedGame ? (
                <button
                  type="button"
                  onClick={() => onPlayGame(selectedGame)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Play {selectedGame.title}
                </button>
              ) : localGamesWithScores.length > 0 ? (
                <button
                  type="button"
                  onClick={() => void handleSyncAll()}
                  disabled={syncing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] transition-colors cursor-pointer"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  Sync {localGamesWithScores.length} Local Scores
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <>
            {/* Top 3 Swiss Podium */}
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {podiumItems.map((item) => (
                <div
                  key={item.key}
                  className={`border p-3.5 flex flex-col justify-between gap-2.5 ${
                    item.rank === 1
                      ? "border-[#D92626] bg-[#FFF8F8] dark:bg-[#190808]"
                      : "border-[#0A0A0A] dark:border-[#333333] bg-[#F5F5F5] dark:bg-[#0D0D0D]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-mono-num text-xs font-bold ${
                        item.rank === 1
                          ? "text-[#D92626]"
                          : "text-[#0A0A0A] dark:text-white"
                      }`}
                    >
                      #{String(item.rank).padStart(2, "0")}
                    </span>
                    {item.isMe && (
                      <span className="font-mono-num text-[10px] font-bold text-[#D92626]">
                        YOU
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.photoURL ? (
                      <img
                        src={item.photoURL}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 object-cover border border-[#D4D4D4] dark:border-[#404040] shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 bg-[#0A0A0A] dark:bg-white text-white dark:text-black flex items-center justify-center font-mono-num text-[11px] font-bold shrink-0">
                        {getInitials(item.name)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0A0A0A] dark:text-white truncate">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-[#525252] dark:text-[#A3A3A3] truncate">
                        {item.meta}
                      </div>
                    </div>
                  </div>

                  <div className="font-mono-num text-xl font-bold text-[#0A0A0A] dark:text-white leading-none pt-1 border-t border-[#E2E2E2] dark:border-[#262626]">
                    {item.score.toLocaleString()}
                  </div>
                </div>
              ))}
            </section>

            {/* Full Standings Table */}
            <section className="border border-[#E2E2E2] dark:border-[#262626] overflow-hidden">
              <div className="grid grid-cols-[44px_1fr_auto] sm:grid-cols-[52px_1fr_110px_104px] items-center px-3.5 py-2 border-b border-[#0A0A0A] dark:border-[#333333] bg-[#F5F5F5] dark:bg-[#0D0D0D] font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#525252] dark:text-[#A3A3A3]">
                <span>Rank</span>
                <span>Player</span>
                <span className="hidden sm:block text-right">
                  {selectedGameId === "all" ? "Games" : "Updated"}
                </span>
                <span className="text-right">
                  {selectedGameId === "all" ? "Total" : "Score"}
                </span>
              </div>

              <div className="divide-y divide-[#E2E2E2] dark:divide-[#262626]">
                {selectedGameId === "all"
                  ? globalRows.map((row, idx) => {
                      const rank = idx + 1;
                      const isMe = Boolean(user && row.ownerId === user.uid);
                      return (
                        <div
                          key={row.ownerId}
                          className={`grid grid-cols-[44px_1fr_auto] sm:grid-cols-[52px_1fr_110px_104px] items-center px-3.5 py-2.5 text-xs ${
                            isMe
                              ? "bg-[#FFF8F8] dark:bg-[#190808]"
                              : "bg-white dark:bg-black hover:bg-[#FAFAFA] dark:hover:bg-[#0A0A0A]"
                          }`}
                        >
                          <span
                            className={`font-mono-num font-bold ${
                              rank === 1
                                ? "text-[#D92626]"
                                : "text-[#525252] dark:text-[#A3A3A3]"
                            }`}
                          >
                            {String(rank).padStart(2, "0")}
                          </span>

                          <div className="flex items-center gap-2.5 min-w-0 pr-3">
                            {row.photoURL ? (
                              <img
                                src={row.photoURL}
                                alt={row.playerName}
                                referrerPolicy="no-referrer"
                                className="w-6 h-6 object-cover border border-[#E2E2E2] dark:border-[#333333] shrink-0"
                              />
                            ) : (
                              <div className="w-6 h-6 bg-[#0A0A0A] dark:bg-white text-white dark:text-black flex items-center justify-center font-mono-num text-[10px] font-bold shrink-0">
                                {getInitials(row.playerName)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-semibold text-[#0A0A0A] dark:text-white truncate">
                                  {row.playerName}
                                </span>
                                {isMe && (
                                  <span className="font-mono-num text-[10px] font-bold text-[#D92626] shrink-0">
                                    YOU
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[#737373] dark:text-[#737373] truncate">
                                Top: {row.bestGameTitle} ({row.bestSingle.toLocaleString()})
                              </div>
                            </div>
                          </div>

                          <span className="hidden sm:block text-right font-mono-num text-[#525252] dark:text-[#A3A3A3]">
                            {row.gamesCount}
                          </span>

                          <span className="text-right font-mono-num font-bold text-[#0A0A0A] dark:text-white">
                            {row.totalScore.toLocaleString()}
                          </span>
                        </div>
                      );
                    })
                  : entries.map((entry, idx) => {
                      const rank = idx + 1;
                      const isMe = Boolean(user && entry.ownerId === user.uid);
                      return (
                        <div
                          key={entry.id}
                          className={`grid grid-cols-[44px_1fr_auto] sm:grid-cols-[52px_1fr_110px_104px] items-center px-3.5 py-2.5 text-xs ${
                            isMe
                              ? "bg-[#FFF8F8] dark:bg-[#190808]"
                              : "bg-white dark:bg-black hover:bg-[#FAFAFA] dark:hover:bg-[#0A0A0A]"
                          }`}
                        >
                          <span
                            className={`font-mono-num font-bold ${
                              rank === 1
                                ? "text-[#D92626]"
                                : "text-[#525252] dark:text-[#A3A3A3]"
                            }`}
                          >
                            {String(rank).padStart(2, "0")}
                          </span>

                          <div className="flex items-center gap-2.5 min-w-0 pr-3">
                            {entry.photoURL ? (
                              <img
                                src={entry.photoURL}
                                alt={entry.playerName}
                                referrerPolicy="no-referrer"
                                className="w-6 h-6 object-cover border border-[#E2E2E2] dark:border-[#333333] shrink-0"
                              />
                            ) : (
                              <div className="w-6 h-6 bg-[#0A0A0A] dark:bg-white text-white dark:text-black flex items-center justify-center font-mono-num text-[10px] font-bold shrink-0">
                                {getInitials(entry.playerName)}
                              </div>
                            )}
                            <div className="min-w-0 flex items-center gap-1.5">
                              <span className="font-semibold text-[#0A0A0A] dark:text-white truncate">
                                {entry.playerName}
                              </span>
                              {isMe && (
                                <span className="font-mono-num text-[10px] font-bold text-[#D92626] shrink-0">
                                  YOU
                                </span>
                              )}
                            </div>
                          </div>

                          <span className="hidden sm:block text-right font-mono-num text-[11px] text-[#525252] dark:text-[#A3A3A3]">
                            {formatRelativeTime(entry.updatedAt)}
                          </span>

                          <div className="flex items-center justify-end gap-2">
                            <span className="font-mono-num font-bold text-[#0A0A0A] dark:text-white">
                              {entry.score.toLocaleString()}
                            </span>
                            {isMe && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteEntry(entry.id)}
                                disabled={deletingId === entry.id}
                                title="Remove your entry"
                                aria-label="Remove your entry"
                                className="min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-[#737373] hover:text-[#D92626] transition-colors cursor-pointer disabled:opacity-40"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
