/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { ArrowLeftRight, Globe, Moon, Music, Sun, Volume2, VolumeX } from "lucide-react";
import { SAMPLE_PAGES } from "./data/samplePages";
import { BUILT_IN_GAMES } from "./data/builtInGames";
import { setAudioSettings, type SynthPreset } from "./lib/audio";
import { syncBackgroundMusic, type MusicMood } from "./lib/ambientMusic";
import { getDailyChallengeLineup } from "./lib/dailyChallenge";
import {
  auth,
  deleteSharedGame,
  ensureUserProfile,
  fetchSharedGames,
  fetchUserDailyChallenges,
  fetchUserProgress,
  incrementSharedGamePlays,
  saveSharedGame,
  signInWithGoogle,
  signOutUser,
  submitLeaderboardScore,
  updateUserStats,
  upsertDailyChallenge,
  upsertUserProgress,
} from "./lib/firebase";
import {
  buildCustomPageContext,
  getLocalDateKey,
  getPreviousDateKey,
  loadCustomPages,
  loadDailyProgress,
  loadFocusStats,
  loadGames,
  loadPrefs,
  saveCustomPages,
  saveDailyProgress,
  saveFocusStats,
  saveGames,
  savePrefs,
} from "./lib/storage";
import type {
  DailyProgress,
  FocusStats,
  GameRecord,
  MediaAttachment,
  PlatformView,
  SemanticMatchState,
  WebPageContext,
} from "./types";
import { DiscoverHub } from "./components/DiscoverHub";
import { GameShell } from "./components/games/GameShell";
import { CreatorStudio } from "./components/CreatorStudio";
import { ExtensionExporter } from "./components/ExtensionExporter";
import { LeaderboardView } from "./components/LeaderboardView";
import { AudioSettingsModal } from "./components/AudioSettingsModal";
import { AudioVisualizer } from "./components/AudioVisualizer";
import { WebPagePane } from "./components/WebPagePane";

const EMPTY_MATCH_STATE: SemanticMatchState = {
  status: "idle",
  model: null,
  multimodal: false,
  error: null,
  lastUpdated: null,
  gameScores: {},
  sectionScores: {},
  clueScores: {},
};

export default function App() {
  const [games, setGames] = useState<GameRecord[]>(() => loadGames());
  const [customPages, setCustomPages] = useState<WebPageContext[]>(() => loadCustomPages());
  const [activePage, setActivePage] = useState<WebPageContext>(SAMPLE_PAGES[0]);
  const [prefs, setPrefs] = useState(() => loadPrefs());
  const [dailyProgress, setDailyProgress] = useState<DailyProgress>(() => loadDailyProgress());
  const [focusStats, setFocusStats] = useState<FocusStats>(() => loadFocusStats());
  const [view, setView] = useState<PlatformView>("discover");
  const [activeGameId, setActiveGameId] = useState<string | null>(null);
  const [isDailyMode, setIsDailyMode] = useState(false);
  const [activeTerm, setActiveTerm] = useState("");
  const [creatorDraft, setCreatorDraft] = useState<GameRecord | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [mediaAttachment, setMediaAttachment] = useState<MediaAttachment | null>(null);
  const [matchState, setMatchState] = useState<SemanticMatchState>(EMPTY_MATCH_STATE);
  const [mobilePane, setMobilePane] = useState<"platform" | "page">("platform");

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const [audioOpen, setAudioOpen] = useState(false);

  const splitContainerRef = useRef<HTMLDivElement>(null);
  const matchCacheRef = useRef<Map<string, SemanticMatchState>>(new Map());
  const draggingRef = useRef(false);

  const todayKey = getLocalDateKey();
  const dailyLineup = useMemo(
    () => getDailyChallengeLineup(todayKey, games),
    [todayKey, games]
  );

  const allPages = useMemo(
    () => [...customPages, ...SAMPLE_PAGES],
    [customPages]
  );

  const activeGame = useMemo(
    () => games.find((g) => g.id === activeGameId) ?? null,
    [games, activeGameId]
  );

  useEffect(() => {
    saveGames(games);
  }, [games]);

  useEffect(() => {
    saveCustomPages(customPages);
  }, [customPages]);

  useEffect(() => {
    saveDailyProgress(dailyProgress);
  }, [dailyProgress]);

  useEffect(() => {
    saveFocusStats(focusStats);
  }, [focusStats]);

  const isDark = prefs.theme === "dark";

  useEffect(() => {
    savePrefs(prefs);
    setAudioSettings({
      muted: prefs.muted,
      volume: prefs.volume,
      preset: prefs.synthPreset,
    });
    syncBackgroundMusic({
      enabled: prefs.musicEnabled,
      volume: prefs.musicVolume,
      mood: prefs.musicMood,
      globalMuted: prefs.muted,
    });
    document.documentElement.classList.toggle("dark", prefs.theme === "dark");
  }, [prefs]);

  // Resume chill background music smoothly on first user interaction if saved as enabled
  useEffect(() => {
    if (!prefs.musicEnabled || prefs.muted) return;
    const resume = () => {
      syncBackgroundMusic({
        enabled: true,
        volume: prefs.musicVolume,
        mood: prefs.musicMood,
        globalMuted: prefs.muted,
      });
    };
    window.addEventListener("pointerdown", resume, { once: true });
    window.addEventListener("keydown", resume, { once: true });
    return () => {
      window.removeEventListener("pointerdown", resume);
      window.removeEventListener("keydown", resume);
    };
  }, [prefs.musicEnabled, prefs.musicVolume, prefs.musicMood, prefs.muted]);

  // Firebase Auth readiness gate + cloud library hydration
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      try {
        const shared = await fetchSharedGames(nextUser?.uid ?? null);
        if (nextUser) {
          const [profile, progressMap, dailyMap] = await Promise.all([
            ensureUserProfile(nextUser, {
              focusSessions: focusStats.completedSessions,
              focusStreak: focusStats.streak,
              dailyStreak: dailyProgress.streak,
              lastDailyDate: dailyProgress.lastCompletedDate ?? undefined,
            }),
            fetchUserProgress(nextUser.uid),
            fetchUserDailyChallenges(nextUser.uid),
          ]);

          setFocusStats((prev) => ({
            completedSessions: Math.max(prev.completedSessions, profile.focusSessions),
            streak: Math.max(prev.streak, profile.focusStreak),
          }));

          const todayCloud = dailyMap[todayKey];
          if (todayCloud) {
            setDailyProgress((prev) => ({
              dateKey: todayKey,
              gameIds: Array.from(new Set([...prev.gameIds, ...todayCloud.gameIds])).slice(0, 12),
              bestScore: Math.max(prev.bestScore, todayCloud.bestScore),
              completedCount: Math.max(prev.completedCount, todayCloud.completedCount),
              streak: Math.max(prev.streak, profile.dailyStreak),
              lastCompletedDate: profile.lastDailyDate ?? prev.lastCompletedDate,
            }));
          } else {
            setDailyProgress((prev) => ({
              ...prev,
              streak: Math.max(prev.streak, profile.dailyStreak),
              lastCompletedDate: profile.lastDailyDate ?? prev.lastCompletedDate,
            }));
          }

          setGames((prev) => {
            const localMap = new Map(prev.map((g) => [g.id, g]));
            const mergedShared = shared.map((sg) => {
              const local = localMap.get(sg.id);
              const prog = progressMap[sg.id];
              return {
                ...sg,
                highScore: Math.max(local?.highScore ?? 0, prog?.highScore ?? 0),
                plays: Math.max(sg.plays, prog?.plays ?? 0),
                favorite: prog ? prog.favorite : Boolean(local?.favorite),
              };
            });
            const sharedIds = new Set(mergedShared.map((g) => g.id));
            const localOnly = prev
              .filter((g) => g.source !== "community" && !sharedIds.has(g.id))
              .map((g) => {
                const prog = progressMap[g.id];
                if (!prog) return g;
                return {
                  ...g,
                  highScore: Math.max(g.highScore, prog.highScore),
                  plays: Math.max(g.plays, prog.plays),
                  favorite: prog.favorite,
                };
              });
            const builtInIds = new Set(BUILT_IN_GAMES.map((b) => b.id));
            const builtIns = localOnly.filter((g) => builtInIds.has(g.id));
            const userLocal = localOnly.filter((g) => !builtInIds.has(g.id));
            return [...userLocal, ...mergedShared, ...builtIns];
          });
        } else {
          // Guest: show public community games alongside local/built-in games
          setGames((prev) => {
            const localOnly = prev.filter((g) => g.source !== "community");
            const localIds = new Set(localOnly.map((g) => g.id));
            const publicExtras = shared.filter((sg) => !localIds.has(sg.id));
            return [...localOnly, ...publicExtras];
          });
        }
      } catch (err) {
        console.error("Cloud sync warning:", err);
        setCloudNotice("Cloud library sync unavailable right now; using local storage.");
        setTimeout(() => setCloudNotice(null), 4000);
      }
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey]);

  const handleSignIn = async () => {
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error("Sign in failed:", err);
      setCloudNotice("Sign-in canceled or blocked by popup settings.");
      setTimeout(() => setCloudNotice(null), 4000);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOutUser();
    } finally {
      setAuthBusy(false);
    }
  };

  const runSemanticRank = useCallback(
    async (
      targetPage: WebPageContext,
      targetGames: GameRecord[],
      queryText: string,
      media: MediaAttachment | null,
      forceRefresh = false
    ) => {
      const cleanQuery = queryText.trim();
      const cacheKey = `${targetPage.id}|${targetGames.length}|${cleanQuery}|${
        media ? `${media.name}:${media.data.length}` : ""
      }`;

      if (!forceRefresh && matchCacheRef.current.has(cacheKey)) {
        setMatchState(matchCacheRef.current.get(cacheKey)!);
        return;
      }

      setMatchState((prev) => ({ ...prev, status: "loading", error: null }));

      const basePageText = `${targetPage.title}. ${targetPage.excerpt} Keywords: ${targetPage.keywords.join(", ")}.`;
      const combinedQuery = cleanQuery
        ? `${cleanQuery}. Active web page context: ${targetPage.title}. ${targetPage.excerpt}`
        : basePageText;

      const candidates = [
        ...targetGames.map((g) => ({
          id: `game:${g.id}`,
          text: `${g.title} (${g.category}): ${g.description} ${g.semanticProfile}`,
        })),
        ...targetPage.sections.map((s) => ({
          id: `sec:${s.id}`,
          text: `${s.heading}: ${s.body}`,
        })),
        ...targetPage.clues.map((c) => ({
          id: `clue:${c.id}`,
          text: `${c.term}: ${c.clue}`,
        })),
      ].slice(0, 48);

      try {
        const resp = await fetch("/api/embed/rank", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            queryText: combinedQuery,
            media: media
              ? { mimeType: media.mimeType, data: media.data }
              : undefined,
            candidates,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          setMatchState((prev) => ({
            ...prev,
            status: "error",
            error: data.error || "Semantic ranking failed.",
          }));
          return;
        }

        const gameScores: Record<string, number> = {};
        const sectionScores: Record<string, number> = {};
        const clueScores: Record<string, number> = {};

        for (const item of (data.scores || []) as Array<{ id: string; score: number }>) {
          if (item.id.startsWith("game:")) gameScores[item.id.slice(5)] = item.score;
          else if (item.id.startsWith("sec:")) sectionScores[item.id.slice(4)] = item.score;
          else if (item.id.startsWith("clue:")) clueScores[item.id.slice(5)] = item.score;
        }

        const nextState: SemanticMatchState = {
          status: "ready",
          model: data.model || "gemini-embedding-2",
          multimodal: Boolean(data.multimodal),
          error: null,
          lastUpdated: Date.now(),
          gameScores,
          sectionScores,
          clueScores,
        };
        matchCacheRef.current.set(cacheKey, nextState);
        setMatchState(nextState);
      } catch {
        setMatchState((prev) => ({
          ...prev,
          status: "error",
          error: "Could not reach /api/embed/rank. Verify the server is running.",
        }));
      }
    },
    []
  );

  useEffect(() => {
    void runSemanticRank(activePage, games, searchQuery, mediaAttachment);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePage.id]);

  // Split divider drag handling
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const raw = (e.clientX - rect.left) / rect.width;
      const clamped = Math.min(0.7, Math.max(0.3, raw));
      setPrefs((p) => ({ ...p, splitRatio: clamped }));
    };
    const onUp = () => {
      if (draggingRef.current) {
        draggingRef.current = false;
        document.body.classList.remove("is-resizing-split");
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      document.body.classList.remove("is-resizing-split");
    };
  }, []);

  const syncProgressToCloud = useCallback(
    (gameRecord: GameRecord) => {
      if (!user) return;
      void upsertUserProgress(user.uid, gameRecord.id, {
        highScore: gameRecord.highScore,
        plays: gameRecord.plays,
        favorite: gameRecord.favorite,
      }).catch((err) => console.error("Progress sync failed:", err));
    },
    [user]
  );

  const handlePlayGame = (game: GameRecord, daily = false) => {
    setActiveGameId(game.id);
    setIsDailyMode(daily);
    setActiveTerm("");
    setView("play");
    setMobilePane("platform");
    const nextRecord: GameRecord = { ...game, plays: game.plays + 1 };
    setGames((prev) => prev.map((g) => (g.id === game.id ? nextRecord : g)));
    syncProgressToCloud(nextRecord);
    if (user && (game.source === "community" || game.isPublic)) {
      void incrementSharedGamePlays(game.id).catch(() => {});
    }
  };

  const handleStartDailyGame = (game: GameRecord) => {
    setActivePage(dailyLineup.featuredPage);
    handlePlayGame(game, true);
  };

  const handleLaunchBreakGame = () => {
    const scored = [...games].sort(
      (a, b) => (matchState.gameScores[b.id] ?? 0) - (matchState.gameScores[a.id] ?? 0)
    );
    const chosen = scored[0] || games[0];
    if (chosen) handlePlayGame(chosen, false);
  };

  const handleCompleteFocusSession = () => {
    setFocusStats((prev) => {
      const next = {
        completedSessions: prev.completedSessions + 1,
        streak: prev.streak + 1,
      };
      if (user) {
        void updateUserStats(user.uid, {
          focusSessions: next.completedSessions,
          focusStreak: next.streak,
        }).catch(() => {});
      }
      return next;
    });
  };

  const handleToggleFavorite = (gameId: string) => {
    setGames((prev) =>
      prev.map((g) => {
        if (g.id !== gameId) return g;
        const next = { ...g, favorite: !g.favorite };
        syncProgressToCloud(next);
        return next;
      })
    );
  };

  const handleRecordScore = (gameId: string, score: number, completedDaily = false) => {
    const existingGame = games.find((g) => g.id === gameId);
    const nextHighScore = existingGame ? Math.max(existingGame.highScore, score) : score;
    setGames((prev) =>
      prev.map((g) => {
        if (g.id !== gameId) return g;
        const next = { ...g, highScore: Math.max(g.highScore, score) };
        syncProgressToCloud(next);
        return next;
      })
    );

    if (user && existingGame && nextHighScore > 0) {
      void submitLeaderboardScore(
        user,
        {
          id: existingGame.id,
          title: existingGame.title,
          category: existingGame.category,
          plays: Math.max(1, existingGame.plays),
        },
        nextHighScore
      ).catch((err) => console.error("Leaderboard sync failed:", err));
    }

    if (completedDaily) {
      setDailyProgress((prev) => {
        const alreadyDone = prev.gameIds.includes(gameId);
        const nextGameIds = alreadyDone ? prev.gameIds : [...prev.gameIds, gameId].slice(0, 12);
        const nextCompletedCount = alreadyDone ? prev.completedCount : prev.completedCount + 1;
        const nextBest = Math.max(prev.bestScore, score);

        let nextStreak = prev.streak;
        let nextLastDate = prev.lastCompletedDate;
        if (prev.lastCompletedDate !== todayKey) {
          nextStreak =
            prev.lastCompletedDate === getPreviousDateKey(todayKey)
              ? prev.streak + 1
              : 1;
          nextLastDate = todayKey;
        }

        const updated: DailyProgress = {
          dateKey: todayKey,
          gameIds: nextGameIds,
          bestScore: nextBest,
          completedCount: nextCompletedCount,
          streak: nextStreak,
          lastCompletedDate: nextLastDate,
        };

        if (user) {
          void upsertDailyChallenge(user.uid, todayKey, {
            gameIds: nextGameIds,
            bestScore: nextBest,
            completedCount: nextCompletedCount,
          }).catch(() => {});
          void updateUserStats(user.uid, {
            dailyStreak: nextStreak,
            lastDailyDate: nextLastDate ?? todayKey,
          }).catch(() => {});
        }
        return updated;
      });
    }
  };

  const handleRemixGame = (game: GameRecord) => {
    setCreatorDraft({
      ...game,
      id: `user-${Date.now()}`,
      title: `${game.title} Remix`,
      source: "user",
      author: user?.displayName || "You",
      ownerId: undefined,
      isPublic: false,
      remixedFrom: game.id,
      customClues: game.customClues.length ? game.customClues : activePage.clues.slice(0, 6),
    });
    setView("create");
    setMobilePane("platform");
  };

  const handleEditGame = (game: GameRecord) => {
    setCreatorDraft(game);
    setView("create");
    setMobilePane("platform");
  };

  const handleDeleteGame = (gameId: string) => {
    const target = games.find((g) => g.id === gameId);
    setGames((prev) => prev.filter((g) => g.id !== gameId));
    if (activeGameId === gameId) {
      setActiveGameId(null);
      setView("discover");
    }
    if (user && target?.ownerId === user.uid) {
      void deleteSharedGame(gameId).catch(() => {});
    }
  };

  const handleSaveGame = async (
    record: GameRecord,
    launchImmediately: boolean,
    isPublic = false
  ) => {
    let savedRecord = record;
    if (user) {
      try {
        savedRecord = await saveSharedGame(user, record, isPublic);
      } catch (err) {
        console.error("Could not save to cloud library:", err);
        setCloudNotice("Saved locally — cloud sync failed.");
        setTimeout(() => setCloudNotice(null), 4000);
      }
    }

    setGames((prev) => {
      const exists = prev.some((g) => g.id === savedRecord.id);
      if (exists) return prev.map((g) => (g.id === savedRecord.id ? savedRecord : g));
      return [savedRecord, ...prev];
    });
    setCreatorDraft(null);
    if (launchImmediately) {
      setActiveGameId(savedRecord.id);
      setIsDailyMode(false);
      setView("play");
    } else {
      setView("discover");
    }
    void runSemanticRank(
      activePage,
      [savedRecord, ...games.filter((g) => g.id !== savedRecord.id)],
      searchQuery,
      mediaAttachment,
      true
    );
  };

  const handleImportGameJson = (text: string): { ok: boolean; message: string } => {
    try {
      const parsed = JSON.parse(text) as Partial<GameRecord>;
      if (!parsed || typeof parsed.title !== "string" || !parsed.title.trim()) {
        return { ok: false, message: "Invalid game JSON: missing title." };
      }
      const imported: GameRecord = {
        id: `user-${Date.now()}`,
        title: parsed.title.trim().slice(0, 80),
        subtitle: parsed.subtitle || "Imported mini-game",
        description: parsed.description || "Imported SplitPlay mini-game.",
        engine: parsed.engine || "context-quiz",
        category: parsed.category || "Custom",
        author: parsed.author || "Imported",
        source: "user",
        difficulty: parsed.difficulty || "normal",
        semanticProfile: parsed.semanticProfile || parsed.title,
        controlsHint: parsed.controlsHint || "Click or keyboard controls · Esc pause",
        config: parsed.config || {},
        customClues: Array.isArray(parsed.customClues) ? parsed.customClues : [],
        sandboxHtml: typeof parsed.sandboxHtml === "string" ? parsed.sandboxHtml : undefined,
        plays: 0,
        highScore: 0,
        favorite: false,
        createdAt: Date.now(),
      };
      setGames((prev) => [imported, ...prev]);
      return { ok: true, message: `Imported "${imported.title}".` };
    } catch {
      return { ok: false, message: "Could not parse JSON file." };
    }
  };

  const handleFetchUrl = async (url: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      const resp = await fetch("/api/page/fetch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        return { ok: false, error: data.error || "Could not load page." };
      }
      const rawText = (data.sections || [])
        .map((s: { heading: string; body: string }) => `${s.heading}\n\n${s.body}`)
        .join("\n\n");
      const page = buildCustomPageContext(data.title, data.url, rawText, "fetched");
      if (Array.isArray(data.keywords) && data.keywords.length > 0) {
        page.keywords = data.keywords;
      }
      setCustomPages((prev) => [page, ...prev].slice(0, 8));
      setActivePage(page);
      return { ok: true };
    } catch {
      return { ok: false, error: "Network error while reading that URL." };
    }
  };

  const handleCreatePastedPage = (title: string, text: string) => {
    const page = buildCustomPageContext(title, "https://local.splitplay.example/notes", text, "pasted");
    setCustomPages((prev) => [page, ...prev].slice(0, 8));
    setActivePage(page);
  };

  const platformPaneContent = (
    <div className="h-full w-full min-w-0 min-h-0 overflow-hidden bg-white dark:bg-black flex flex-col">
      {cloudNotice && (
        <div className="px-4 py-1.5 bg-[#F5F5F5] dark:bg-[#141414] border-b border-[#E2E2E2] dark:border-[#262626] text-[11px] font-mono-num text-[#D92626] shrink-0">
          {cloudNotice}
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-hidden">
        {view === "play" && activeGame ? (
          <GameShell
            game={activeGame}
            page={activePage}
            clueScores={matchState.clueScores}
            gameMatchScore={matchState.gameScores[activeGame.id]}
            muted={prefs.muted}
            isDark={isDark}
            isDailyMode={isDailyMode}
            onToggleMute={() => setPrefs((p) => ({ ...p, muted: !p.muted }))}
            onBack={() => {
              setActiveTerm("");
              setIsDailyMode(false);
              setView("discover");
            }}
            onToggleFavorite={handleToggleFavorite}
            onRemix={handleRemixGame}
            onRecordScore={handleRecordScore}
            onActiveTermChange={setActiveTerm}
          />
        ) : view === "create" ? (
          <CreatorStudio
            games={games}
            page={activePage}
            initialDraft={creatorDraft}
            isSignedIn={Boolean(user)}
            onSaveGame={(rec, launch, isPublic) => void handleSaveGame(rec, launch, isPublic)}
            onCancel={() => {
              setCreatorDraft(null);
              setView("discover");
            }}
          />
        ) : view === "leaderboard" ? (
          <LeaderboardView
            games={games}
            user={user}
            authBusy={!authReady || authBusy}
            onSignIn={() => void handleSignIn()}
            onPlayGame={(game) => handlePlayGame(game, false)}
          />
        ) : view === "extension" ? (
          <ExtensionExporter games={games} isDark={isDark} />
        ) : (
          <DiscoverHub
            games={games}
            page={activePage}
            matchState={matchState}
            searchQuery={searchQuery}
            mediaAttachment={mediaAttachment}
            isDark={isDark}
            user={user}
            authBusy={!authReady || authBusy}
            dailyLineup={dailyLineup}
            dailyProgress={dailyProgress}
            onSignIn={() => void handleSignIn()}
            onSignOut={() => void handleSignOut()}
            onSearchChange={setSearchQuery}
            onAttachMedia={setMediaAttachment}
            onRunSemanticSearch={(q, m) =>
              void runSemanticRank(
                activePage,
                games,
                q !== undefined ? q : searchQuery,
                m !== undefined ? m : mediaAttachment,
                true
              )
            }
            onPlayGame={handlePlayGame}
            onStartDailyGame={handleStartDailyGame}
            onRemixGame={handleRemixGame}
            onEditGame={handleEditGame}
            onDeleteGame={handleDeleteGame}
            onToggleFavorite={handleToggleFavorite}
            onOpenCreate={() => {
              setCreatorDraft(null);
              setView("create");
            }}
            onImportGameJson={handleImportGameJson}
          />
        )}
      </div>
    </div>
  );

  const toggleBrowser = () => {
    draggingRef.current = false;
    document.body.classList.remove("is-resizing-split");
    setPrefs((p) => {
      const nextShow = !p.showBrowser;
      if (!nextShow) {
        setMobilePane("platform");
      }
      return { ...p, showBrowser: nextShow };
    });
  };

  const webPagePaneContent = (
    <div className="h-full w-full min-w-0 min-h-0 overflow-hidden">
      <WebPagePane
        activePage={activePage}
        allPages={allPages}
        matchState={matchState}
        activeTerm={activeTerm}
        focusStats={focusStats}
        onSelectPage={setActivePage}
        onFetchUrl={handleFetchUrl}
        onCreatePastedPage={handleCreatePastedPage}
        onResyncMatches={() =>
          void runSemanticRank(activePage, games, searchQuery, mediaAttachment, true)
        }
        onCompleteFocusSession={handleCompleteFocusSession}
        onLaunchBreakGame={handleLaunchBreakGame}
        onHideBrowser={toggleBrowser}
      />
    </div>
  );

  const gamesLeft = prefs.orientation === "games-left";
  const leftPercent = Math.round(prefs.splitRatio * 100);

  return (
    <div className="flex flex-col h-full w-full bg-white dark:bg-black text-[#0A0A0A] dark:text-white overflow-hidden">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="relative h-14 px-4 sm:px-5 border-b border-[#0A0A0A] dark:border-[#262626] bg-white dark:bg-black flex items-center justify-between gap-3 sm:gap-6 lg:gap-8 shrink-0">
        <button
          type="button"
          onClick={() => {
            setActiveTerm("");
            setView("discover");
            setMobilePane("platform");
          }}
          className="font-display text-lg font-bold tracking-tight text-[#0A0A0A] dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          SplitPlay
        </button>

        <nav className="flex items-center gap-3 sm:gap-6 text-sm font-medium">
          {(
            [
              { id: "discover", label: "Discover" },
              { id: "leaderboard", label: "Ranks" },
              { id: "create", label: "Create" },
              { id: "extension", label: "Extension" },
            ] as const
          ).map((item) => {
            const active =
              item.id === "discover"
                ? view === "discover" || view === "play"
                : view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === "create") setCreatorDraft(null);
                  setActiveTerm("");
                  setView(item.id);
                  setMobilePane("platform");
                }}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "border-[#0A0A0A] dark:border-white text-[#0A0A0A] dark:text-white font-semibold"
                    : "border-transparent text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <AudioVisualizer
            isDark={isDark}
            muted={prefs.muted}
            className="hidden md:inline-flex"
          />

          <button
            type="button"
            onClick={() =>
              setPrefs((p) => ({
                ...p,
                musicEnabled: !p.musicEnabled,
                muted: !p.musicEnabled && p.muted ? false : p.muted,
              }))
            }
            aria-label={
              prefs.musicEnabled && !prefs.muted
                ? "Pause chill background music"
                : "Play chill background music"
            }
            title={
              prefs.musicEnabled && !prefs.muted
                ? "Pause background music"
                : "Play chill background music"
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              prefs.musicEnabled && !prefs.muted
                ? "border-[#D92626] bg-[#D92626] text-white"
                : "border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-black text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white"
            }`}
          >
            <Music className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">
              {prefs.musicEnabled && !prefs.muted ? "Chill On" : "Music"}
            </span>
          </button>

          <button
            type="button"
            data-audio-trigger
            onClick={() => setAudioOpen((v) => !v)}
            aria-label="Audio and synthesizer settings"
            aria-expanded={audioOpen}
            title="Audio settings (music, volume & synth presets)"
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              audioOpen
                ? "border-[#0A0A0A] dark:border-white bg-[#0A0A0A] dark:bg-white text-white dark:text-black"
                : prefs.muted || prefs.volume === 0
                  ? "border-[#D92626] bg-white dark:bg-black text-[#D92626]"
                  : "border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-black text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white"
            }`}
          >
            {prefs.muted || prefs.volume === 0 ? (
              <VolumeX className="w-3.5 h-3.5" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
            <span className="hidden xl:inline font-mono-num">
              {prefs.muted || prefs.volume === 0 ? "Muted" : `${Math.round(prefs.volume * 100)}%`}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setPrefs((p) => ({
                ...p,
                theme: p.theme === "dark" ? "light" : "dark",
              }))
            }
            aria-label={isDark ? "Switch to light theme" : "Switch to black theme"}
            title={isDark ? "Switch to light theme" : "Switch to black theme"}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-black text-[#0A0A0A] dark:text-white text-xs font-medium hover:border-[#0A0A0A] dark:hover:border-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span className="hidden md:inline">{isDark ? "Light" : "Black"}</span>
          </button>

          <button
            type="button"
            onClick={toggleBrowser}
            aria-pressed={prefs.showBrowser}
            aria-label={prefs.showBrowser ? "Hide web browser pane" : "Show web browser pane"}
            title={prefs.showBrowser ? "Hide web browser pane" : "Show web browser pane"}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              prefs.showBrowser
                ? "border-[#0A0A0A] dark:border-white bg-[#F5F5F5] dark:bg-[#141414] text-[#0A0A0A] dark:text-white"
                : "border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-black text-[#737373] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white hover:border-[#0A0A0A] dark:hover:border-white"
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">
              {prefs.showBrowser ? "Browser" : "Browser Off"}
            </span>
          </button>

          {prefs.showBrowser && (
            <button
              type="button"
              onClick={() =>
                setPrefs((p) => ({
                  ...p,
                  orientation: p.orientation === "games-left" ? "page-left" : "games-left",
                }))
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Swap Panes</span>
            </button>
          )}
        </div>

        <AudioSettingsModal
          open={audioOpen}
          muted={prefs.muted}
          volume={prefs.volume}
          preset={prefs.synthPreset}
          musicEnabled={prefs.musicEnabled}
          musicVolume={prefs.musicVolume}
          musicMood={prefs.musicMood}
          onClose={() => setAudioOpen(false)}
          onToggleMute={() => setPrefs((p) => ({ ...p, muted: !p.muted }))}
          onVolumeChange={(volume) =>
            setPrefs((p) => ({
              ...p,
              volume,
              muted: volume === 0 ? true : false,
            }))
          }
          onPresetChange={(synthPreset: SynthPreset) =>
            setPrefs((p) => ({ ...p, synthPreset }))
          }
          onToggleMusic={() =>
            setPrefs((p) => ({ ...p, musicEnabled: !p.musicEnabled }))
          }
          onMusicVolumeChange={(musicVolume) =>
            setPrefs((p) => ({ ...p, musicVolume }))
          }
          onMusicMoodChange={(musicMood: MusicMood) =>
            setPrefs((p) => ({ ...p, musicMood }))
          }
        />
      </header>

      {/* Mobile pane switch (only below lg when browser is enabled) */}
      {prefs.showBrowser && (
        <div className="lg:hidden flex border-b border-[#E2E2E2] dark:border-[#262626] bg-white dark:bg-black shrink-0">
          <button
            type="button"
            onClick={() => setMobilePane("platform")}
            className={`flex-1 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
              mobilePane === "platform"
                ? "bg-[#0A0A0A] dark:bg-white text-white dark:text-black"
                : "text-[#525252] dark:text-[#A3A3A3]"
            }`}
          >
            Mini-Games
          </button>
          <button
            type="button"
            onClick={() => setMobilePane("page")}
            className={`flex-1 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
              mobilePane === "page"
                ? "bg-[#0A0A0A] dark:bg-white text-white dark:text-black"
                : "text-[#525252] dark:text-[#A3A3A3]"
            }`}
          >
            Web Page
          </button>
        </div>
      )}

      {/* Desktop Split Screen (or Full-Width Mini-Games when Browser is hidden) */}
      <main
        ref={splitContainerRef}
        className="hidden lg:flex flex-1 min-h-0 w-full overflow-hidden"
      >
        {prefs.showBrowser ? (
          <>
            <div
              style={{ width: `${leftPercent}%` }}
              className="h-full min-w-[280px] min-h-0 overflow-hidden shrink-0"
            >
              {gamesLeft ? platformPaneContent : webPagePaneContent}
            </div>

            {/* Crisp Draggable Hairline Split Gutter */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize split screen"
              tabIndex={0}
              onPointerDown={() => {
                draggingRef.current = true;
                document.body.classList.add("is-resizing-split");
              }}
              onDoubleClick={() => setPrefs((p) => ({ ...p, splitRatio: 0.5 }))}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") {
                  setPrefs((p) => ({ ...p, splitRatio: Math.max(0.3, p.splitRatio - 0.05) }));
                } else if (e.key === "ArrowRight") {
                  setPrefs((p) => ({ ...p, splitRatio: Math.min(0.7, p.splitRatio + 0.05) }));
                }
              }}
              title="Drag to resize · Double-click to reset 50/50"
              className="w-2 -mx-[3px] relative z-10 cursor-col-resize group flex items-center justify-center shrink-0"
            >
              <div className="w-[1px] h-full bg-[#0A0A0A] dark:bg-[#262626] group-hover:w-[2px] group-hover:bg-[#D92626] transition-all" />
            </div>

            <div className="flex-1 h-full min-w-[280px] min-h-0 overflow-hidden">
              {gamesLeft ? webPagePaneContent : platformPaneContent}
            </div>
          </>
        ) : (
          <div className="flex-1 h-full min-w-0 min-h-0 overflow-hidden">
            {platformPaneContent}
          </div>
        )}
      </main>

      {/* Mobile Single-Pane View */}
      <main className="lg:hidden flex-1 min-h-0 w-full overflow-hidden">
        {prefs.showBrowser && mobilePane === "page" ? webPagePaneContent : platformPaneContent}
      </main>
    </div>
  );
}
