export type EngineType =
  | "margin-drop"
  | "focus-drift"
  | "grid-break"
  | "term-match"
  | "context-quiz"
  | "signal-memory"
  | "typing-sprint"
  | "word-search"
  | "apex-drive"
  | "maze-chase"
  | "vector-snake"
  | "orbital-invaders"
  | "custom-sandbox";

export type Difficulty = "easy" | "normal" | "hard";

export type PlatformView = "discover" | "play" | "create" | "leaderboard" | "extension";

export type GameState =
  | "TITLE_MENU"
  | "PLAYING"
  | "PAUSED"
  | "ROUND_SUMMARY"
  | "GAME_OVER";

export interface ClueItem {
  id: string;
  term: string;
  clue: string;
  distractors: string[];
  category: string;
  similarity?: number;
}

export interface GameConfig {
  speed?: number; // 0.7 - 1.5
  density?: number; // 0.7 - 1.5
  rounds?: number; // 4 - 8
  targetScore?: number;
  gravity?: number;
}

export type GameCategory =
  | "Arcade"
  | "Physics"
  | "Puzzle"
  | "Quiz"
  | "Memory"
  | "Typing"
  | "Custom";

export interface GameRecord {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  engine: EngineType;
  category: GameCategory;
  author: string;
  ownerId?: string;
  isPublic?: boolean;
  source: "built-in" | "user" | "community";
  difficulty: Difficulty;
  semanticProfile: string;
  controlsHint: string;
  config: GameConfig;
  customClues: ClueItem[];
  sandboxHtml?: string;
  plays: number;
  highScore: number;
  favorite: boolean;
  createdAt: number;
  remixedFrom?: string;
}

export interface PageSection {
  id: string;
  heading: string;
  body: string;
  similarity?: number;
}

export interface WebPageContext {
  id: string;
  title: string;
  url: string;
  domain: string;
  category: string;
  sourceMode: "sample" | "fetched" | "pasted";
  excerpt: string;
  sections: PageSection[];
  keywords: string[];
  clues: ClueItem[];
}

export interface MediaAttachment {
  name: string;
  mimeType: string;
  data: string; // base64 without data URL prefix
  previewUrl: string;
}

export interface ScoreRankResult {
  id: string;
  score: number;
}

export interface SemanticMatchState {
  status: "idle" | "loading" | "ready" | "error";
  model: string | null;
  multimodal: boolean;
  error: string | null;
  lastUpdated: number | null;
  gameScores: Record<string, number>;
  sectionScores: Record<string, number>;
  clueScores: Record<string, number>;
}

export interface DailyProgress {
  dateKey: string;
  gameIds: string[];
  bestScore: number;
  completedCount: number;
  streak: number;
  lastCompletedDate: string | null;
}

export interface FocusStats {
  completedSessions: number;
  streak: number;
}
