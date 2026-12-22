import { BUILT_IN_GAMES } from "../data/builtInGames";
import { SYNTH_PRESETS, type SynthPreset } from "./audio";
import type { MusicMood } from "./ambientMusic";
import type { ClueItem, DailyProgress, FocusStats, GameRecord, PageSection, WebPageContext } from "../types";

const GAMES_STORAGE_KEY = "splitplay.games.v1";
const PREFS_STORAGE_KEY = "splitplay.prefs.v1";
const CUSTOM_PAGES_KEY = "splitplay.customPages.v1";
const DAILY_STORAGE_KEY = "splitplay.daily.v1";
const FOCUS_STORAGE_KEY = "splitplay.focus.v1";

export interface WorkspacePrefs {
  splitRatio: number;
  orientation: "games-left" | "page-left";
  muted: boolean;
  volume: number;
  synthPreset: SynthPreset;
  musicEnabled: boolean;
  musicVolume: number;
  musicMood: MusicMood;
  theme: "light" | "dark";
  showBrowser: boolean;
  browserDefaultV2?: boolean;
}

export const DEFAULT_PREFS: WorkspacePrefs = {
  splitRatio: 0.5,
  orientation: "games-left",
  muted: false,
  volume: 0.85,
  synthPreset: "arcade",
  musicEnabled: true,
  musicVolume: 0.45,
  musicMood: "lofi",
  theme: "dark",
  showBrowser: false,
  browserDefaultV2: true,
};

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getPreviousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) - 1);
  return getLocalDateKey(dt);
}

export function loadDailyProgress(): DailyProgress {
  const today = getLocalDateKey();
  const fallback: DailyProgress = {
    dateKey: today,
    gameIds: [],
    bestScore: 0,
    completedCount: 0,
    streak: 0,
    lastCompletedDate: null,
  };
  try {
    const raw = localStorage.getItem(DAILY_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DailyProgress>;
    const lastDate = typeof parsed.lastCompletedDate === "string" ? parsed.lastCompletedDate : null;
    const streakAlive = lastDate === today || lastDate === getPreviousDateKey(today);
    if (parsed.dateKey === today) {
      return {
        dateKey: today,
        gameIds: Array.isArray(parsed.gameIds) ? parsed.gameIds.map(String).slice(0, 12) : [],
        bestScore: Number(parsed.bestScore) || 0,
        completedCount: Number(parsed.completedCount) || 0,
        streak: streakAlive ? Number(parsed.streak) || 0 : 0,
        lastCompletedDate: lastDate,
      };
    }
    return {
      ...fallback,
      streak: streakAlive ? Number(parsed.streak) || 0 : 0,
      lastCompletedDate: lastDate,
    };
  } catch {
    return fallback;
  }
}

export function saveDailyProgress(progress: DailyProgress): void {
  try {
    localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadFocusStats(): FocusStats {
  try {
    const raw = localStorage.getItem(FOCUS_STORAGE_KEY);
    if (!raw) return { completedSessions: 0, streak: 0 };
    const parsed = JSON.parse(raw) as Partial<FocusStats>;
    return {
      completedSessions: Math.max(0, Number(parsed.completedSessions) || 0),
      streak: Math.max(0, Number(parsed.streak) || 0),
    };
  } catch {
    return { completedSessions: 0, streak: 0 };
  }
}

export function saveFocusStats(stats: FocusStats): void {
  try {
    localStorage.setItem(FOCUS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore
  }
}

export function loadGames(): GameRecord[] {
  try {
    const raw = localStorage.getItem(GAMES_STORAGE_KEY);
    if (!raw) return BUILT_IN_GAMES;
    const saved = JSON.parse(raw) as Partial<GameRecord>[];
    if (!Array.isArray(saved)) return BUILT_IN_GAMES;

    const savedById = new Map<string, Partial<GameRecord>>();
    const userGames: GameRecord[] = [];
    for (const item of saved) {
      if (!item || typeof item.id !== "string") continue;
      savedById.set(item.id, item);
      if (item.source === "user" && typeof item.title === "string") {
        userGames.push({
          id: item.id,
          title: item.title,
          subtitle: item.subtitle || "Custom mini-game",
          description: item.description || "User-created split-screen mini-game.",
          engine: item.engine || "context-quiz",
          category: item.category || "Custom",
          author: item.author || "You",
          ownerId: item.ownerId,
          isPublic: Boolean(item.isPublic),
          source: "user",
          difficulty: item.difficulty || "normal",
          semanticProfile: item.semanticProfile || item.title,
          controlsHint: item.controlsHint || "Click or keyboard controls · Esc pause",
          config: item.config || {},
          customClues: Array.isArray(item.customClues) ? item.customClues : [],
          sandboxHtml: item.sandboxHtml,
          plays: Number(item.plays) || 0,
          highScore: Number(item.highScore) || 0,
          favorite: Boolean(item.favorite),
          createdAt: Number(item.createdAt) || Date.now(),
          remixedFrom: item.remixedFrom,
        });
      }
    }

    const mergedBuiltIns = BUILT_IN_GAMES.map((base) => {
      const override = savedById.get(base.id);
      if (!override) return base;
      return {
        ...base,
        plays: Number(override.plays ?? base.plays),
        highScore: Number(override.highScore ?? base.highScore),
        favorite: Boolean(override.favorite ?? base.favorite),
      };
    });

    return [...userGames, ...mergedBuiltIns];
  } catch {
    return BUILT_IN_GAMES;
  }
}

export function saveGames(games: GameRecord[]): void {
  try {
    localStorage.setItem(
      GAMES_STORAGE_KEY,
      JSON.stringify(games.filter((g) => g.source !== "community"))
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadPrefs(): WorkspacePrefs {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<WorkspacePrefs>;
    const validPresets = new Set<SynthPreset>(SYNTH_PRESETS.map((p) => p.id));
    const validMoods = new Set<MusicMood>(["lofi", "minimal", "synth", "rain"]);
    return {
      splitRatio:
        typeof parsed.splitRatio === "number"
          ? Math.min(0.7, Math.max(0.3, parsed.splitRatio))
          : DEFAULT_PREFS.splitRatio,
      orientation:
        parsed.orientation === "page-left" ? "page-left" : "games-left",
      muted: Boolean(parsed.muted),
      volume:
        typeof parsed.volume === "number" && Number.isFinite(parsed.volume)
          ? Math.min(1, Math.max(0, parsed.volume))
          : DEFAULT_PREFS.volume,
      synthPreset:
        parsed.synthPreset && validPresets.has(parsed.synthPreset)
          ? parsed.synthPreset
          : DEFAULT_PREFS.synthPreset,
      musicEnabled:
        typeof parsed.musicEnabled === "boolean"
          ? parsed.musicEnabled
          : DEFAULT_PREFS.musicEnabled,
      musicVolume:
        typeof parsed.musicVolume === "number" && Number.isFinite(parsed.musicVolume)
          ? Math.min(1, Math.max(0, parsed.musicVolume))
          : DEFAULT_PREFS.musicVolume,
      musicMood:
        parsed.musicMood && validMoods.has(parsed.musicMood)
          ? parsed.musicMood
          : DEFAULT_PREFS.musicMood,
      theme: parsed.theme === "light" ? "light" : "dark",
      showBrowser:
        parsed.browserDefaultV2 && typeof parsed.showBrowser === "boolean"
          ? parsed.showBrowser
          : DEFAULT_PREFS.showBrowser,
      browserDefaultV2: true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(prefs: WorkspacePrefs): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}

export function loadCustomPages(): WebPageContext[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PAGES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WebPageContext[];
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

export function saveCustomPages(pages: WebPageContext[]): void {
  try {
    localStorage.setItem(CUSTOM_PAGES_KEY, JSON.stringify(pages.slice(0, 12)));
  } catch {
    // Ignore
  }
}

const STOP_WORDS = new Set([
  "about", "above", "after", "again", "against", "their", "there", "these",
  "those", "through", "under", "until", "where", "which", "while", "with",
  "within", "without", "would", "could", "should", "being", "between", "because",
  "before", "below", "first", "other", "since", "still", "using", "value",
  "values", "across", "almost", "always", "among", "around", "become", "behind",
  "beyond", "cannot", "common", "during", "every", "found", "given", "great",
  "however", "important", "include", "including", "known", "large", "later",
  "level", "makes", "making", "might", "modern", "often", "people", "place",
  "point", "possible", "rather", "really", "several", "shows", "simple", "small",
  "something", "state", "states", "terms", "thing", "things", "think", "though",
  "three", "today", "together", "toward", "types", "understand", "usually",
  "various", "world", "years", "have", "that", "this", "they", "what", "when",
  "will", "your", "into", "more", "some", "such", "than", "then", "them",
  "been", "also", "only", "over", "each", "many", "very", "just", "from",
]);

export function buildCluesFromText(
  title: string,
  sections: PageSection[],
  keywords: string[]
): ClueItem[] {
  const sentences: string[] = [];
  for (const s of sections) {
    const parts = s.body.split(/(?<=[.!?])\s+/);
    for (const p of parts) {
      const trimmed = p.trim();
      if (trimmed.length >= 42 && trimmed.length <= 180) {
        sentences.push(trimmed);
      }
    }
  }

  const candidateTerms = [...keywords];
  if (candidateTerms.length < 6) {
    const words = `${title} ${sections.map((s) => s.body).join(" ")}`
      .toLowerCase()
      .match(/[a-z][a-z-]{4,20}/g) ?? [];
    for (const w of words) {
      if (STOP_WORDS.has(w)) continue;
      const cap = w.charAt(0).toUpperCase() + w.slice(1);
      if (!candidateTerms.some((t) => t.toLowerCase() === w)) {
        candidateTerms.push(cap);
      }
      if (candidateTerms.length >= 10) break;
    }
  }

  const uniqueTerms = Array.from(new Set(candidateTerms)).slice(0, 8);
  const clues: ClueItem[] = [];

  for (let i = 0; i < uniqueTerms.length && clues.length < 6; i++) {
    const term = uniqueTerms[i];
    const regex = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    const sentence =
      sentences.find((s) => regex.test(s)) ||
      sentences[i % Math.max(1, sentences.length)] ||
      `Key concept highlighted inside "${title}".`;
    const redacted = sentence.replace(regex, "_____");
    const distractors = uniqueTerms
      .filter((t) => t.toLowerCase() !== term.toLowerCase())
      .slice(0, 3);
    clues.push({
      id: `auto-clue-${i}-${term.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      term,
      clue: redacted.length > 140 ? `${redacted.slice(0, 137)}...` : redacted,
      distractors,
      category: "Page",
    });
  }

  return clues;
}

export function getActiveCluesForGame(
  game: GameRecord,
  page: WebPageContext,
  clueScores: Record<string, number>
): ClueItem[] {
  const source = game.customClues.length > 0 ? game.customClues : page.clues;
  if (source.length === 0) return [];
  return [...source]
    .map((c) => ({
      ...c,
      similarity:
        typeof clueScores[c.id] === "number" ? clueScores[c.id] : c.similarity,
    }))
    .sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0));
}

export function buildCustomPageContext(
  title: string,
  url: string,
  rawText: string,
  sourceMode: "fetched" | "pasted" = "pasted"
): WebPageContext {
  const cleanTitle = title.trim() || "Untitled Web Page";
  const cleanUrl = url.trim() || "https://local.splitplay.example/pasted-page";
  let domain = "pasted.local";
  try {
    domain = new URL(cleanUrl).hostname;
  } catch {
    domain = "pasted.local";
  }
  const paragraphs = rawText
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 25)
    .slice(0, 10);

  const sections: PageSection[] = (
    paragraphs.length > 0 ? paragraphs : [rawText.trim()]
  ).map((body, idx) => ({
    id: `custom-sec-${Date.now()}-${idx}`,
    heading: idx === 0 ? "Excerpt" : `Section ${idx + 1}`,
    body: body.slice(0, 900),
  }));

  const freq = new Map<string, number>();
  const words = `${cleanTitle} ${rawText}`.toLowerCase().match(/[a-z][a-z-]{4,20}/g) ?? [];
  for (const w of words) {
    if (STOP_WORDS.has(w)) continue;
    freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  const keywords = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([w]) => w.charAt(0).toUpperCase() + w.slice(1));

  return {
    id: `page-${Date.now()}`,
    title: cleanTitle.slice(0, 120),
    url: cleanUrl,
    domain,
    category: sourceMode === "fetched" ? "Web" : "Notes",
    sourceMode,
    excerpt: sections[0]?.body.slice(0, 220) ?? "",
    sections,
    keywords,
    clues: buildCluesFromText(cleanTitle, sections, keywords),
  };
}
