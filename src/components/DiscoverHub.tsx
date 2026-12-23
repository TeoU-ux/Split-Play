import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Heart,
  ImagePlus,
  LogIn,
  LogOut,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { User } from "firebase/auth";
import type {
  DailyProgress,
  GameRecord,
  MediaAttachment,
  SemanticMatchState,
  WebPageContext,
} from "../types";
import type { DailyChallengeLineup } from "../lib/dailyChallenge";
import { GameArtwork } from "./games/GameArtwork";

interface Props {
  games: GameRecord[];
  page: WebPageContext;
  matchState: SemanticMatchState;
  searchQuery: string;
  mediaAttachment: MediaAttachment | null;
  isDark: boolean;
  user: User | null;
  authBusy: boolean;
  dailyLineup: DailyChallengeLineup;
  dailyProgress: DailyProgress;
  onSignIn: () => void;
  onSignOut: () => void;
  onSearchChange: (q: string) => void;
  onAttachMedia: (media: MediaAttachment | null) => void;
  onRunSemanticSearch: (overrideQuery?: string, overrideMedia?: MediaAttachment | null) => void;
  onPlayGame: (game: GameRecord, isDaily?: boolean) => void;
  onStartDailyGame: (game: GameRecord) => void;
  onRemixGame: (game: GameRecord) => void;
  onEditGame: (game: GameRecord) => void;
  onDeleteGame: (gameId: string) => void;
  onToggleFavorite: (gameId: string) => void;
  onOpenCreate: () => void;
  onImportGameJson: (jsonText: string) => { ok: boolean; message: string };
}

const FILTERS = [
  "All",
  "My Games",
  "Arcade",
  "Physics",
  "Puzzle",
  "Quiz",
  "Memory",
  "Typing",
  "Custom",
  "Community",
  "Saved",
] as const;
type FilterKey = (typeof FILTERS)[number];

export function DiscoverHub({
  games,
  page,
  matchState,
  searchQuery,
  mediaAttachment,
  isDark,
  user,
  authBusy,
  dailyLineup,
  dailyProgress,
  onSignIn,
  onSignOut,
  onSearchChange,
  onAttachMedia,
  onRunSemanticSearch,
  onPlayGame,
  onStartDailyGame,
  onRemixGame,
  onEditGame,
  onDeleteGame,
  onToggleFavorite,
  onOpenCreate,
  onImportGameJson,
}: Props) {
  const [filter, setFilter] = useState<FilterKey>("All");
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [filterFade, setFilterFade] = useState({ left: false, right: false });
  const [dailyCollapsed, setDailyCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("splitplay_daily_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const filterScrollRef = useRef<HTMLDivElement>(null);

  const toggleDailyCollapsed = useCallback(() => {
    setDailyCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("splitplay_daily_collapsed", String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const updateFilterFade = useCallback(() => {
    const el = filterScrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setFilterFade({
      left: el.scrollLeft > 2,
      right: maxScroll > 2 && el.scrollLeft < maxScroll - 2,
    });
  }, []);

  useEffect(() => {
    const el = filterScrollRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      // Convert vertical wheel ticks into horizontal strip scrolling
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        const atStart = el.scrollLeft <= 0 && e.deltaY < 0;
        const atEnd = el.scrollLeft >= el.scrollWidth - el.clientWidth - 1 && e.deltaY > 0;
        if (!atStart && !atEnd) {
          e.preventDefault();
          el.scrollLeft += e.deltaY;
        }
      }
    };

    updateFilterFade();
    const ro = new ResizeObserver(updateFilterFade);
    ro.observe(el);
    el.addEventListener("wheel", handleWheel, { passive: false });
    el.addEventListener("scroll", updateFilterFade, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", handleWheel);
      el.removeEventListener("scroll", updateFilterFade);
    };
  }, [updateFilterFade]);

  const isUserOwnedGame = useCallback(
    (g: GameRecord) =>
      g.source === "user" || (Boolean(user?.uid) && g.ownerId === user?.uid),
    [user?.uid]
  );

  const visibleGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = games.filter((g) => {
      if (filter === "My Games" && !isUserOwnedGame(g)) return false;
      if (filter === "Saved" && !g.favorite) return false;
      if (filter === "Community" && g.source !== "community" && !g.isPublic) return false;
      if (
        filter !== "All" &&
        filter !== "My Games" &&
        filter !== "Saved" &&
        filter !== "Community" &&
        g.category !== filter
      ) {
        return false;
      }
      if (q && matchState.status !== "ready") {
        const hay = `${g.title} ${g.subtitle} ${g.description} ${g.category} ${g.semanticProfile}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      const sa = matchState.gameScores[a.id];
      const sb = matchState.gameScores[b.id];
      if (typeof sa === "number" && typeof sb === "number") {
        if (Math.abs(sb - sa) > 0.0001) return sb - sa;
      }
      return (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || b.plays - a.plays;
    });
  }, [games, filter, searchQuery, matchState.gameScores, matchState.status, isUserOwnedGame]);

  const dailyGames = useMemo(
    () =>
      dailyLineup.lineupGameIds
        .map((id) => games.find((g) => g.id === id))
        .filter((g): g is GameRecord => Boolean(g)),
    [dailyLineup.lineupGameIds, games]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3_800_000) {
      setImportFeedback("Attachment must be under 3.8 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      if (commaIdx === -1) return;
      const base64 = result.slice(commaIdx + 1);
      const attachment: MediaAttachment = {
        name: file.name,
        mimeType: file.type || "image/png",
        data: base64,
        previewUrl: result,
      };
      onAttachMedia(attachment);
      onRunSemanticSearch(searchQuery, attachment);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleJsonImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      const res = onImportGameJson(text);
      setImportFeedback(res.message);
      setTimeout(() => setImportFeedback(null), 3500);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onRunSemanticSearch();
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-black overflow-hidden">
      {/* Compact Search & Filter Bar */}
      <div className="px-4 sm:px-5 pt-3.5 sm:pt-4 pb-3 sm:pb-3.5 border-b border-[#E2E2E2] dark:border-[#262626] shrink-0">
        <div className="flex items-start justify-between gap-3 sm:gap-4 mb-3 sm:mb-3.5 flex-wrap">
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#0A0A0A] dark:text-white leading-none">
              Arcade Hub
            </h1>
            <p className="text-xs text-[#525252] dark:text-[#A3A3A3] mt-1 sm:mt-1.5 truncate">
              Ranked for{" "}
              <span className="text-[#0A0A0A] dark:text-white font-medium">{page.title}</span>
              {matchState.status === "ready" && matchState.model ? (
                <span className="text-[#737373] dark:text-[#A3A3A3]"> · Semantic match active</span>
              ) : null}
            </p>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {user ? (
              <div className="inline-flex items-center gap-1.5 sm:gap-2 pr-1.5 sm:pr-2 border-r border-[#E2E2E2] dark:border-[#262626]">
                <span className="text-xs font-medium text-[#0A0A0A] dark:text-white max-w-[90px] sm:max-w-[110px] truncate">
                  {user.displayName || "Account"}
                </span>
                <button
                  type="button"
                  onClick={onSignOut}
                  disabled={authBusy}
                  title="Sign out"
                  aria-label="Sign out"
                  className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-2 border border-[#D4D4D4] dark:border-[#333333] text-xs font-medium text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <LogIn className="w-3.5 h-3.5" />
                {authBusy ? "Signing in…" : "Sign in"}
              </button>
            )}

            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              title="Import game JSON"
              aria-label="Import game JSON"
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 px-2.5 py-2 border border-[#D4D4D4] dark:border-[#333333] text-xs font-medium text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Import</span>
            </button>
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleJsonImport}
              className="hidden"
            />
            <button
              type="button"
              onClick={onOpenCreate}
              className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-2 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Game
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-1.5 sm:gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#737373] dark:text-[#A3A3A3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search games or match page…"
              className="w-full h-11 sm:h-10 pl-9 pr-3 border border-[#D4D4D4] dark:border-[#333333] bg-[#F5F5F5] dark:bg-[#0D0D0D] text-sm text-[#0A0A0A] dark:text-white placeholder:text-[#737373] focus:bg-white dark:focus:bg-black focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none transition-colors"
            />
          </div>

          <button
            type="button"
            onClick={() => mediaInputRef.current?.click()}
            title="Attach image or audio snippet for multimodal match"
            aria-label="Attach image or audio snippet"
            className={`h-11 sm:h-10 min-w-[44px] sm:min-w-0 px-3 border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mediaAttachment
                ? "border-[#D92626] text-[#D92626] bg-[#FFF5F5] dark:bg-[#1F0A0A]"
                : "border-[#D4D4D4] dark:border-[#333333] text-[#0A0A0A] dark:text-white bg-white dark:bg-black hover:border-[#0A0A0A] dark:hover:border-white"
            }`}
          >
            <ImagePlus className="w-4 h-4" />
            <span className="hidden sm:inline">Media</span>
          </button>
          <input
            ref={mediaInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,audio/mpeg,audio/wav,audio/ogg,audio/mp4"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="submit"
            disabled={matchState.status === "loading"}
            className="h-11 sm:h-10 px-4 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {matchState.status === "loading" ? "Matching…" : "Match"}
          </button>
        </form>

        {mediaAttachment && (
          <div className="mt-2.5 flex items-center justify-between gap-3 px-3 py-2 bg-[#F5F5F5] dark:bg-[#0D0D0D] border border-[#E2E2E2] dark:border-[#262626] text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              {mediaAttachment.mimeType.startsWith("image/") && (
                <img
                  src={mediaAttachment.previewUrl}
                  alt={mediaAttachment.name}
                  className="w-7 h-7 object-cover border border-[#D4D4D4] dark:border-[#404040] shrink-0"
                />
              )}
              <span className="truncate font-mono-num text-[#0A0A0A] dark:text-white">
                Multimodal query: {mediaAttachment.name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                onAttachMedia(null);
                onRunSemanticSearch(searchQuery, null);
              }}
              aria-label="Remove attachment"
              className="p-1 text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {matchState.error && (
          <div className="mt-2.5 text-xs text-[#D92626] leading-snug">
            {matchState.error}
          </div>
        )}
        {importFeedback && (
          <div className="mt-2.5 text-xs text-[#0A0A0A] dark:text-white font-medium">
            {importFeedback}
          </div>
        )}

        {/* Interactive Filter Tabs */}
        <div
          ref={filterScrollRef}
          className={`flex items-center gap-1 mt-3 overflow-x-auto no-scrollbar select-none ${
            filterFade.left && filterFade.right
              ? "scroll-fade-both"
              : filterFade.left
              ? "scroll-fade-left"
              : filterFade.right
              ? "scroll-fade-right"
              : ""
          }`}
        >
          {FILTERS.map((key) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={(e) => {
                  setFilter(key);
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
                {key}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Catalog + Daily Challenge */}
      <div className="flex-1 overflow-y-auto swiss-scroll p-4 sm:p-5 space-y-4 sm:space-y-5">
        {/* Daily Challenge Featured Band */}
        {dailyGames.length > 0 && filter === "All" && !searchQuery.trim() && (
          <section className="border border-[#0A0A0A] dark:border-white bg-[#F5F5F5] dark:bg-[#0D0D0D] p-4">
            <button
              type="button"
              onClick={toggleDailyCollapsed}
              aria-expanded={!dailyCollapsed}
              aria-controls="daily-challenge-grid"
              className={`w-full flex items-center justify-between gap-3 text-left cursor-pointer group ${
                dailyCollapsed ? "" : "mb-3"
              }`}
            >
              <div className="min-w-0">
                <div className="font-mono-num text-[11px] text-[#D92626] font-semibold">
                  DAILY CHALLENGE · {dailyLineup.dateKey}
                </div>
                <h2 className="font-display text-base font-bold text-[#0A0A0A] dark:text-white mt-0.5 truncate">
                  {dailyLineup.featuredPage.title}
                </h2>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="font-mono-num text-xs text-[#525252] dark:text-[#A3A3A3]">
                  {dailyProgress.gameIds.filter((id) => dailyLineup.lineupGameIds.includes(id)).length}/3 done
                  {dailyProgress.streak > 0 ? ` · ${dailyProgress.streak}d streak` : ""}
                </span>
                <span className="inline-flex items-center justify-center w-7 h-7 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-black text-[#0A0A0A] dark:text-white group-hover:border-[#0A0A0A] dark:group-hover:border-white transition-colors">
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                      dailyCollapsed ? "-rotate-90" : "rotate-0"
                    }`}
                  />
                </span>
              </div>
            </button>

            {!dailyCollapsed && (
              <div
                id="daily-challenge-grid"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2"
              >
                {dailyGames.map((dg) => {
                  const done = dailyProgress.gameIds.includes(dg.id);
                  return (
                    <button
                      key={dg.id}
                      type="button"
                      onClick={() => onStartDailyGame(dg)}
                      className={`px-3 py-2.5 border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        done
                          ? "border-[#0A0A0A] dark:border-white bg-[#0A0A0A] dark:bg-white text-white dark:text-black"
                          : "border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-black text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{dg.title}</div>
                        <div
                          className={`text-[10px] font-mono-num ${
                            done ? "text-[#D4D4D4] dark:text-[#525252]" : "text-[#737373] dark:text-[#A3A3A3]"
                          }`}
                        >
                          {dg.category}
                        </div>
                      </div>
                      {done ? (
                        <Check className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <Play className="w-3 h-3 fill-current shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Game Grid */}
        {visibleGames.length === 0 ? (
          <div className="border border-[#E2E2E2] dark:border-[#262626] p-8 text-center">
            <p className="text-sm text-[#525252] dark:text-[#A3A3A3]">
              {filter === "My Games"
                ? "You haven't created or remixed any games yet."
                : "No mini-games match this filter yet."}
            </p>
            <div className="mt-3 flex items-center justify-center gap-2 flex-wrap">
              {filter === "My Games" && (
                <button
                  type="button"
                  onClick={onOpenCreate}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Game
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setFilter("All");
                  onSearchChange("");
                }}
                className="px-4 py-2 border border-[#0A0A0A] dark:border-white text-xs font-semibold text-[#0A0A0A] dark:text-white hover:bg-[#0A0A0A] hover:text-white dark:hover:bg-white dark:hover:text-black transition-colors cursor-pointer"
              >
                {filter === "My Games" ? "Browse All Games" : "Reset Filters"}
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {visibleGames.map((game) => {
              const score = matchState.gameScores[game.id];
              const owned = isUserOwnedGame(game);
              const originLabel =
                game.source === "community"
                  ? "Community"
                  : game.source === "user"
                    ? game.isPublic
                      ? "Shared"
                      : "Custom"
                    : game.difficulty;
              return (
                <article
                  key={game.id}
                  className="group border border-[#E2E2E2] dark:border-[#262626] hover:border-[#0A0A0A] dark:hover:border-white bg-white dark:bg-black transition-colors flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => onPlayGame(game)}
                    className="block w-full text-left overflow-hidden border-b border-[#E2E2E2] dark:border-[#262626] cursor-pointer"
                  >
                    <GameArtwork engine={game.engine} isDark={isDark} />
                  </button>

                  <div className="p-4 flex flex-col flex-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num text-[#737373] dark:text-[#A3A3A3]">
                      <span className="truncate">
                        {game.category} · {originLabel}
                      </span>
                      {typeof score === "number" && (
                        <span
                          className={
                            score >= 0.45 ? "text-[#D92626] font-semibold" : "text-[#525252] dark:text-[#A3A3A3]"
                          }
                        >
                          {score.toFixed(2)}
                        </span>
                      )}
                    </div>

                    <h2 className="font-display text-lg font-semibold tracking-tight text-[#0A0A0A] dark:text-white mt-1.5 leading-snug">
                      {game.title}
                    </h2>
                    <p className="text-xs text-[#525252] dark:text-[#A3A3A3] mt-1 leading-relaxed line-clamp-2 flex-1">
                      {game.description}
                    </p>

                    <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-[#E2E2E2] dark:border-[#262626]">
                      <div className="text-[11px] font-mono-num text-[#737373] dark:text-[#A3A3A3] truncate">
                        {game.highScore > 0 ? `Best ${game.highScore}` : `${game.plays} plays`}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(game.id)}
                          aria-label={game.favorite ? "Unfavorite" : "Favorite"}
                          className="min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 text-[#737373] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white transition-colors cursor-pointer"
                        >
                          <Heart
                            className="w-4 h-4 sm:w-3.5 sm:h-3.5"
                            fill={game.favorite ? "#D92626" : "none"}
                            stroke={game.favorite ? "#D92626" : "currentColor"}
                          />
                        </button>
                        {owned ? (
                          <button
                            type="button"
                            onClick={() => onEditGame(game)}
                            title="Edit game"
                            aria-label="Edit game"
                            className="inline-flex items-center gap-1 min-h-[38px] sm:min-h-0 px-2.5 sm:px-2 py-1 border border-[#D4D4D4] dark:border-[#333333] text-[11px] font-medium text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onRemixGame(game)}
                            title="Remix game"
                            aria-label="Remix game"
                            className="min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 text-[#737373] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white transition-colors cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {owned && (
                          <button
                            type="button"
                            onClick={() => onDeleteGame(game.id)}
                            title="Delete game"
                            aria-label="Delete game"
                            className="min-h-[38px] min-w-[38px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1.5 text-[#737373] dark:text-[#A3A3A3] hover:text-[#D92626] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onPlayGame(game)}
                          className="ml-1 inline-flex items-center gap-1 min-h-[38px] sm:min-h-0 px-3.5 sm:px-3 py-2 sm:py-1.5 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          Play
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
