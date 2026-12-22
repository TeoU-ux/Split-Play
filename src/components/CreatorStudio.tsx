import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Code2,
  Columns2,
  Copy,
  Download,
  FileJson,
  LayoutList,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";
import type {
  ClueItem,
  Difficulty,
  EngineType,
  GameCategory,
  GameConfig,
  GameRecord,
  WebPageContext,
} from "../types";

interface Props {
  games: GameRecord[];
  page: WebPageContext;
  initialDraft: GameRecord | null;
  isSignedIn: boolean;
  onSaveGame: (game: GameRecord, launchImmediately: boolean, isPublic?: boolean) => void;
  onCancel: () => void;
}

type EditorMode = "structured" | "json" | "split";

type ConfigKey = Exclude<keyof GameConfig, "targetScore">;

interface EngineFieldSpec {
  key: ConfigKey;
  label: string;
  control: "range" | "number" | "segmented";
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit?: string;
  decimals?: number;
  options?: number[];
  formatOption?: (val: number) => string;
  hint?: string;
}

interface EngineSettingsSpec {
  sectionTitle: string;
  deckHint: string;
  fields: EngineFieldSpec[];
}

interface RemixDraft {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  engine: EngineType;
  category: GameCategory;
  author: string;
  ownerId?: string;
  difficulty: Difficulty;
  semanticProfile: string;
  controlsHint: string;
  isPublic: boolean;
  config: GameConfig;
  customClues: ClueItem[];
  sandboxHtml: string;
  plays: number;
  highScore: number;
  favorite: boolean;
  remixedFrom?: string;
}

const DEFAULT_SANDBOX_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { margin:0; font-family: ui-monospace, monospace; background:#fff; color:#0a0a0a; display:flex; flex-direction:column; align-items:center; justify-content:center; height:100vh; }
  button { background:#0a0a0a; color:#fff; border:0; padding:14px 28px; font-weight:700; cursor:pointer; font-size:14px; }
  button:active { transform: scale(0.97); }
  .num { font-size:48px; font-weight:700; margin:16px 0; }
  .sub { font-size:12px; color:#525252; }
</style>
</head>
<body>
  <div class="sub">PRECISION TAP SPRINT</div>
  <div class="num" id="score">0</div>
  <button id="tap">TAP</button>
  <script>
    let score = 0;
    const el = document.getElementById("score");
    document.getElementById("tap").addEventListener("click", () => {
      score += 10;
      el.textContent = String(score);
    });
  </script>
</body>
</html>`;

const ENGINES: Array<{ value: EngineType; label: string; category: GameCategory }> = [
  { value: "context-quiz", label: "Context Quiz", category: "Quiz" },
  { value: "term-match", label: "Term Match", category: "Puzzle" },
  { value: "signal-memory", label: "Signal Memory", category: "Memory" },
  { value: "typing-sprint", label: "Typing Sprint", category: "Typing" },
  { value: "word-search", label: "Word Search", category: "Puzzle" },
  { value: "margin-drop", label: "Margin Drop", category: "Physics" },
  { value: "focus-drift", label: "Focus Drift", category: "Arcade" },
  { value: "grid-break", label: "Grid Break", category: "Arcade" },
  { value: "apex-drive", label: "Apex Drive", category: "Arcade" },
  { value: "maze-chase", label: "Pac-Man", category: "Arcade" },
  { value: "vector-snake", label: "Vector Snake", category: "Arcade" },
  { value: "orbital-invaders", label: "Orbital Invaders", category: "Arcade" },
  { value: "custom-sandbox", label: "Custom Code Sandbox", category: "Custom" },
];

const CATEGORIES: GameCategory[] = [
  "Arcade",
  "Physics",
  "Puzzle",
  "Quiz",
  "Memory",
  "Typing",
  "Custom",
];

const DIFFICULTIES: Array<{ value: Difficulty; label: string }> = [
  { value: "easy", label: "Easy" },
  { value: "normal", label: "Normal" },
  { value: "hard", label: "Hard" },
];

const VALID_ENGINE_SET = new Set<EngineType>(ENGINES.map((e) => e.value));
const VALID_CATEGORY_SET = new Set<GameCategory>(CATEGORIES);
const VALID_DIFFICULTY_SET = new Set<Difficulty>(["easy", "normal", "hard"]);

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== "number" || Number.isNaN(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

const ENGINE_SETTINGS: Record<EngineType, EngineSettingsSpec> = {
  "context-quiz": {
    sectionTitle: "02. Quiz Rules & Scoring",
    deckHint: "Powers each multiple-choice prompt, answer term, and distractor options.",
    fields: [
      { key: "rounds", label: "Questions", control: "number", min: 2, max: 12, step: 1, defaultValue: 6 },
      {
        key: "choices",
        label: "Choices per Question",
        control: "segmented",
        min: 2,
        max: 4,
        step: 1,
        defaultValue: 4,
        options: [2, 3, 4],
        formatOption: (v) => `${v} choices`,
      },
      { key: "streakBonus", label: "Streak Bonus", control: "range", min: 0, max: 50, step: 5, defaultValue: 25, unit: " pts" },
    ],
  },
  "term-match": {
    sectionTitle: "02. Term Match Rules",
    deckHint: "Terms appear in the left column and definitions in the right column.",
    fields: [
      { key: "rounds", label: "Pairs per Board", control: "number", min: 3, max: 10, step: 1, defaultValue: 6 },
    ],
  },
  "signal-memory": {
    sectionTitle: "02. Memory Board Tuning",
    deckHint: "Each term pairs with its matching clue card on the grid.",
    fields: [
      { key: "rounds", label: "Card Pairs", control: "number", min: 3, max: 8, step: 1, defaultValue: 6 },
      { key: "flipDelayMs", label: "Mismatch Reveal", control: "range", min: 350, max: 1400, step: 50, defaultValue: 620, unit: " ms" },
    ],
  },
  "typing-sprint": {
    sectionTitle: "02. Typing Sprint Rules",
    deckHint: "Clues become timed typing passages highlighting each key term.",
    fields: [
      { key: "rounds", label: "Passages", control: "number", min: 2, max: 8, step: 1, defaultValue: 4 },
      { key: "maxChars", label: "Max Passage Length", control: "range", min: 70, max: 180, step: 5, defaultValue: 135, unit: " chars" },
    ],
  },
  "word-search": {
    sectionTitle: "02. Word Search Matrix",
    deckHint: "Terms (4 letters up to grid width) are hidden horizontally, vertically, and diagonally.",
    fields: [
      { key: "rounds", label: "Hidden Words", control: "number", min: 3, max: 8, step: 1, defaultValue: 6 },
      {
        key: "gridSize",
        label: "Grid Dimensions",
        control: "segmented",
        min: 8,
        max: 12,
        step: 2,
        defaultValue: 10,
        options: [8, 10, 12],
        formatOption: (v) => `${v}×${v}`,
      },
    ],
  },
  "margin-drop": {
    sectionTitle: "02. Plinko Physics & Board",
    deckHint: "Clue terms label high-value matched red pegs on the Plinko board.",
    fields: [
      { key: "rounds", label: "Spheres", control: "number", min: 5, max: 20, step: 1, defaultValue: 12 },
      { key: "gravity", label: "Drop Gravity", control: "range", min: 0.5, max: 1.6, step: 0.1, defaultValue: 1, unit: "×", decimals: 1 },
      { key: "density", label: "Peg Density", control: "range", min: 0.7, max: 1.4, step: 0.1, defaultValue: 1, unit: "×", decimals: 1 },
    ],
  },
  "maze-chase": {
    sectionTitle: "02. Pac-Man Maze Tuning",
    deckHint: "Terms label power pellets and bonus pickups inside the maze.",
    fields: [
      {
        key: "lives",
        label: "Starting Lives",
        control: "segmented",
        min: 1,
        max: 5,
        step: 1,
        defaultValue: 3,
        options: [1, 2, 3, 4, 5],
      },
      { key: "rounds", label: "Levels to Clear", control: "number", min: 1, max: 5, step: 1, defaultValue: 3 },
      { key: "speed", label: "Maze Speed", control: "range", min: 0.6, max: 1.6, step: 0.1, defaultValue: 1, unit: "×", decimals: 1 },
      { key: "powerDuration", label: "Power Pellet Time", control: "range", min: 3, max: 12, step: 1, defaultValue: 8, unit: "s" },
      { key: "density", label: "Ghost Aggression", control: "range", min: 0.6, max: 1.5, step: 0.1, defaultValue: 1, unit: "×", decimals: 1 },
    ],
  },
  "grid-break": {
    sectionTitle: "02. Brick Breaker Tuning",
    deckHint: "Terms label high-value concept bricks across the wall.",
    fields: [
      {
        key: "lives",
        label: "Starting Lives",
        control: "segmented",
        min: 1,
        max: 5,
        step: 1,
        defaultValue: 3,
        options: [1, 2, 3, 4, 5],
      },
      { key: "speed", label: "Ball Speed", control: "range", min: 0.6, max: 1.6, step: 0.1, defaultValue: 1, unit: "×", decimals: 1 },
      { key: "density", label: "Brick Rows", control: "range", min: 0.8, max: 1.3, step: 0.1, defaultValue: 1, unit: "×", decimals: 1 },
    ],
  },
  "orbital-invaders": {
    sectionTitle: "02. Orbital Fleet Tuning",
    deckHint: "Terms label incoming priority targets in the invader formation.",
    fields: [
      {
        key: "lives",
        label: "Hull Integrity",
        control: "segmented",
        min: 1,
        max: 5,
        step: 1,
        defaultValue: 3,
        options: [1, 2, 3, 4, 5],
      },
      { key: "speed", label: "Fleet Speed", control: "range", min: 0.6, max: 1.6, step: 0.1, defaultValue: 1, unit: "×", decimals: 1 },
      { key: "density", label: "Enemy Fire Rate", control: "range", min: 0.7, max: 1.4, step: 0.1, defaultValue: 1, unit: "×", decimals: 1 },
    ],
  },
  "focus-drift": {
    sectionTitle: "02. Lane Drift Tuning",
    deckHint: "Terms label collectible red signal nodes on the track.",
    fields: [
      { key: "speed", label: "Scroll Speed", control: "range", min: 0.6, max: 1.6, step: 0.1, defaultValue: 1, unit: "×", decimals: 1 },
      { key: "density", label: "Obstacle Rate", control: "range", min: 0.6, max: 1.5, step: 0.1, defaultValue: 1, unit: "×", decimals: 1 },
    ],
  },
  "apex-drive": {
    sectionTitle: "02. Highway Traffic Tuning",
    deckHint: "Terms label red turbo boost gates placed between traffic lanes.",
    fields: [
      { key: "speed", label: "Cruise Speed", control: "range", min: 0.6, max: 1.6, step: 0.1, defaultValue: 1, unit: "×", decimals: 1 },
      { key: "density", label: "Traffic Density", control: "range", min: 0.6, max: 1.5, step: 0.1, defaultValue: 1, unit: "×", decimals: 1 },
    ],
  },
  "vector-snake": {
    sectionTitle: "02. Snake Pacing",
    deckHint: "Terms label each vector food node spawned on the grid.",
    fields: [
      { key: "speed", label: "Snake Speed", control: "range", min: 0.6, max: 1.6, step: 0.1, defaultValue: 1, unit: "×", decimals: 1 },
    ],
  },
  "custom-sandbox": {
    sectionTitle: "02. Self-Contained HTML / CSS / JS Sandbox",
    deckHint: "Custom sandboxes run directly in an isolated iframe.",
    fields: [],
  },
};

function getEngineMeta(engine: EngineType) {
  return ENGINES.find((e) => e.value === engine) || ENGINES[0];
}

function normalizeEngineConfig(
  engine: EngineType,
  raw?: Partial<Record<string, unknown>> | GameConfig,
  useDefaultsWhenMissing = true
): GameConfig {
  const spec = ENGINE_SETTINGS[engine];
  const out: GameConfig = {};
  const src = (raw || {}) as Record<string, unknown>;

  for (const field of spec.fields) {
    const incoming = src[field.key];
    let val =
      typeof incoming === "number" && !Number.isNaN(incoming)
        ? incoming
        : useDefaultsWhenMissing
          ? field.defaultValue
          : field.defaultValue;
    val = Math.min(field.max, Math.max(field.min, val));
    if (field.options && field.options.length > 0) {
      val = field.options.reduce((best, opt) =>
        Math.abs(opt - val) < Math.abs(best - val) ? opt : best
      );
    } else if (field.step >= 1) {
      val = Math.round(val / field.step) * field.step;
    } else {
      val = Number(val.toFixed(field.decimals ?? 2));
    }
    out[field.key] = val;
  }

  if (typeof src.targetScore === "number" && !Number.isNaN(src.targetScore) && src.targetScore > 0) {
    out.targetScore = Math.max(50, Math.round(src.targetScore));
  }
  return out;
}

function formatConfigSummary(engine: EngineType, difficulty: Difficulty, config: GameConfig): string {
  const spec = ENGINE_SETTINGS[engine];
  const parts: string[] = [difficulty];
  for (const f of spec.fields.slice(0, 3)) {
    const raw = config[f.key] ?? f.defaultValue;
    const valStr = f.formatOption
      ? f.formatOption(raw)
      : `${f.decimals ? raw.toFixed(f.decimals) : raw}${f.unit || ""}`;
    parts.push(`${f.label}: ${valStr}`);
  }
  return parts.join(" · ");
}

function createDraftFromRecord(
  record: GameRecord | null,
  page: WebPageContext,
  asRemix = false
): RemixDraft {
  const engine: EngineType = record?.engine || "context-quiz";
  const engineMeta = getEngineMeta(engine);
  const clues = record?.customClues?.length
    ? record.customClues.map((c, idx) => ({
        id: c.id || `clue-${Date.now()}-${idx}`,
        term: c.term || "",
        clue: c.clue || "",
        distractors: Array.isArray(c.distractors) ? c.distractors : [],
        category: c.category || "Page",
      }))
    : page.clues.slice(0, 4).map((c, idx) => ({ ...c, id: c.id || `page-${idx}` }));

  return {
    id: record && !asRemix ? record.id : `user-${Date.now()}`,
    title: record
      ? asRemix
        ? record.title.endsWith("Remix")
          ? record.title
          : `${record.title} Remix`
        : record.title
      : "",
    subtitle:
      record?.subtitle ||
      (engine === "custom-sandbox" ? "Custom HTML5 mini-game" : `Custom ${engineMeta.label}`),
    description: record?.description || "",
    engine,
    category: record?.category || engineMeta.category,
    author: record && !asRemix ? record.author || "You" : "You",
    ownerId: asRemix ? undefined : record?.ownerId,
    difficulty: record?.difficulty || "normal",
    semanticProfile: record?.semanticProfile || "",
    controlsHint:
      record?.controlsHint ||
      (engine === "custom-sandbox"
        ? "Interactive sandbox · Esc pause"
        : "Click or keyboard controls · Esc pause"),
    isPublic: asRemix ? false : Boolean(record?.isPublic),
    config: normalizeEngineConfig(engine, record?.config),
    customClues: clues,
    sandboxHtml: record?.sandboxHtml || DEFAULT_SANDBOX_HTML,
    plays: asRemix ? 0 : record?.plays ?? 0,
    highScore: asRemix ? 0 : record?.highScore ?? 0,
    favorite: asRemix ? false : record?.favorite ?? false,
    remixedFrom: asRemix ? record?.id : record?.remixedFrom,
  };
}

function draftToRecord(
  draft: RemixDraft,
  isEditing: boolean,
  isSignedIn: boolean,
  keepEmptyClues = false
): GameRecord {
  const engineMeta = getEngineMeta(draft.engine);
  const cleanTitle = draft.title.trim();
  const cleanClues =
    draft.engine === "custom-sandbox"
      ? []
      : keepEmptyClues
        ? draft.customClues
        : draft.customClues.filter((c) => c.term.trim() && c.clue.trim());

  const semanticProfile =
    draft.semanticProfile.trim() ||
    `${cleanTitle || "Untitled"} ${draft.description.trim()} ${engineMeta.label} ${cleanClues
      .map((c) => c.term)
      .join(" ")}`.trim();

  const record: GameRecord = {
    id: isEditing ? draft.id : draft.id || `user-${Date.now()}`,
    title: cleanTitle,
    subtitle:
      draft.subtitle.trim() ||
      (draft.engine === "custom-sandbox"
        ? "Custom HTML5 mini-game"
        : `Custom ${engineMeta.label}`),
    description:
      draft.description.trim() ||
      `Custom split-screen ${engineMeta.label.toLowerCase()} tailored for reading.`,
    engine: draft.engine,
    category: draft.category || engineMeta.category,
    author: draft.author.trim() || "You",
    source: "user",
    difficulty: draft.difficulty,
    semanticProfile,
    controlsHint:
      draft.controlsHint.trim() ||
      (draft.engine === "custom-sandbox"
        ? "Interactive sandbox · Esc pause"
        : "Click or keyboard controls · Esc pause"),
    config: normalizeEngineConfig(draft.engine, draft.config),
    customClues: cleanClues,
    ...(draft.engine === "custom-sandbox" ? { sandboxHtml: draft.sandboxHtml } : {}),
    isPublic: isSignedIn ? draft.isPublic : false,
    plays: draft.plays,
    highScore: draft.highScore,
    favorite: draft.favorite,
    createdAt: Date.now(),
    ...(draft.ownerId ? { ownerId: draft.ownerId } : {}),
    ...(draft.remixedFrom ? { remixedFrom: draft.remixedFrom } : {}),
  };
  return record;
}

function serializeDraftForEditor(draft: RemixDraft, isEditing: boolean, isSignedIn: boolean): string {
  const rec = draftToRecord(draft, isEditing, isSignedIn, true);
  return JSON.stringify(rec, null, 2);
}

function parseAndValidateGameJson(
  rawText: string,
  fallbackDraft: RemixDraft
): { ok: true; draft: RemixDraft; warning?: string } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid JSON syntax";
    return { ok: false, error: `JSON syntax error: ${msg}` };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Root value must be a JSON object describing a game." };
  }

  const obj = parsed as Record<string, unknown>;

  if (obj.title !== undefined && typeof obj.title !== "string") {
    return { ok: false, error: '"title" must be a string.' };
  }

  let engine = fallbackDraft.engine;
  if (obj.engine !== undefined) {
    if (typeof obj.engine !== "string" || !VALID_ENGINE_SET.has(obj.engine as EngineType)) {
      return {
        ok: false,
        error: `"engine" must be one of: ${ENGINES.map((e) => e.value).join(", ")}.`,
      };
    }
    engine = obj.engine as EngineType;
  }

  let category = fallbackDraft.category;
  if (obj.category !== undefined) {
    if (typeof obj.category !== "string" || !VALID_CATEGORY_SET.has(obj.category as GameCategory)) {
      return {
        ok: false,
        error: `"category" must be one of: ${CATEGORIES.join(", ")}.`,
      };
    }
    category = obj.category as GameCategory;
  }

  let difficulty = fallbackDraft.difficulty;
  if (obj.difficulty !== undefined) {
    if (
      typeof obj.difficulty !== "string" ||
      !VALID_DIFFICULTY_SET.has(obj.difficulty as Difficulty)
    ) {
      return { ok: false, error: '"difficulty" must be "easy", "normal", or "hard".' };
    }
    difficulty = obj.difficulty as Difficulty;
  }

  let configObj: Record<string, unknown> = {};
  if (obj.config !== undefined) {
    if (!obj.config || typeof obj.config !== "object" || Array.isArray(obj.config)) {
      return { ok: false, error: '"config" must be an object.' };
    }
    configObj = obj.config as Record<string, unknown>;
  }

  let customClues = fallbackDraft.customClues;
  if (obj.customClues !== undefined) {
    if (!Array.isArray(obj.customClues)) {
      return { ok: false, error: '"customClues" must be an array.' };
    }
    const normalizedClues: ClueItem[] = [];
    for (let i = 0; i < obj.customClues.length; i++) {
      const item = obj.customClues[i];
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return { ok: false, error: `customClues[${i}] must be an object.` };
      }
      const c = item as Record<string, unknown>;
      if (c.term !== undefined && typeof c.term !== "string") {
        return { ok: false, error: `customClues[${i}].term must be a string.` };
      }
      if (c.clue !== undefined && typeof c.clue !== "string") {
        return { ok: false, error: `customClues[${i}].clue must be a string.` };
      }
      if (
        c.distractors !== undefined &&
        (!Array.isArray(c.distractors) || c.distractors.some((d) => typeof d !== "string"))
      ) {
        return { ok: false, error: `customClues[${i}].distractors must be an array of strings.` };
      }
      normalizedClues.push({
        id: typeof c.id === "string" && c.id ? c.id : `json-clue-${i}`,
        term: typeof c.term === "string" ? c.term : "",
        clue: typeof c.clue === "string" ? c.clue : "",
        distractors: Array.isArray(c.distractors) ? (c.distractors as string[]) : [],
        category: typeof c.category === "string" && c.category ? c.category : "Concept",
      });
    }
    customClues = normalizedClues;
  }

  if (obj.sandboxHtml !== undefined && typeof obj.sandboxHtml !== "string") {
    return { ok: false, error: '"sandboxHtml" must be a string.' };
  }

  const titleStr = typeof obj.title === "string" ? obj.title : "";
  const normalizedConfig = normalizeEngineConfig(engine, {
    ...(engine === fallbackDraft.engine ? fallbackDraft.config : {}),
    ...configObj,
  });

  const nextDraft: RemixDraft = {
    id: typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : fallbackDraft.id,
    title: titleStr.slice(0, 100),
    subtitle: typeof obj.subtitle === "string" ? obj.subtitle : fallbackDraft.subtitle,
    description: typeof obj.description === "string" ? obj.description : fallbackDraft.description,
    engine,
    category,
    author: typeof obj.author === "string" ? obj.author : fallbackDraft.author,
    difficulty,
    semanticProfile:
      typeof obj.semanticProfile === "string" ? obj.semanticProfile : fallbackDraft.semanticProfile,
    controlsHint:
      typeof obj.controlsHint === "string" ? obj.controlsHint : fallbackDraft.controlsHint,
    isPublic: typeof obj.isPublic === "boolean" ? obj.isPublic : fallbackDraft.isPublic,
    config: normalizedConfig,
    customClues,
    sandboxHtml: typeof obj.sandboxHtml === "string" ? obj.sandboxHtml : fallbackDraft.sandboxHtml,
    plays: typeof obj.plays === "number" ? obj.plays : fallbackDraft.plays,
    highScore: typeof obj.highScore === "number" ? obj.highScore : fallbackDraft.highScore,
    favorite: typeof obj.favorite === "boolean" ? obj.favorite : fallbackDraft.favorite,
    ownerId: fallbackDraft.ownerId,
    remixedFrom:
      typeof obj.remixedFrom === "string" ? obj.remixedFrom : fallbackDraft.remixedFrom,
  };

  return {
    ok: true,
    draft: nextDraft,
    warning: !titleStr.trim() ? 'Valid JSON, but "title" is empty.' : undefined,
  };
}

export function CreatorStudio({
  games,
  page,
  initialDraft,
  isSignedIn,
  onSaveGame,
  onCancel,
}: Props) {
  const [mode, setMode] = useState<EditorMode>("structured");
  const [draft, setDraft] = useState<RemixDraft>(() =>
    createDraftFromRecord(initialDraft, page, false)
  );
  const isEditing = Boolean(initialDraft && games.some((g) => g.id === draft.id));
  const [rawJson, setRawJson] = useState<string>(() => {
    const startDraft = createDraftFromRecord(initialDraft, page, false);
    const startEditing = Boolean(initialDraft && games.some((g) => g.id === startDraft.id));
    return serializeDraftForEditor(startDraft, startEditing, isSignedIn);
  });
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [jsonWarning, setJsonWarning] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [distractorInputs, setDistractorInputs] = useState<Record<string, string>>({});

  const [generating, setGenerating] = useState(false);
  const [checkingSimilar, setCheckingSimilar] = useState(false);
  const [similarResults, setSimilarResults] = useState<Array<{ title: string; score: number }>>([]);
  const [feedback, setFeedback] = useState<{ kind: "error" | "ok"; text: string } | null>(null);

  const jsonFileInputRef = useRef<HTMLInputElement>(null);
  const selectedEngineMeta = getEngineMeta(draft.engine);

  const updateDraft = (updater: (prev: RemixDraft) => RemixDraft) => {
    setDraft((prev) => {
      const next = updater(prev);
      setRawJson(serializeDraftForEditor(next, isEditing, isSignedIn));
      setJsonError(null);
      setJsonWarning(null);
      return next;
    });
  };

  const handleRawJsonChange = (nextText: string) => {
    setRawJson(nextText);
    const result = parseAndValidateGameJson(nextText, draft);
    if (!result.ok) {
      setJsonError(result.error);
      setJsonWarning(null);
      return;
    }
    setJsonError(null);
    setJsonWarning(result.warning || null);
    setDraft(result.draft);
    setDistractorInputs({});
  };

  const handleFormatJson = () => {
    const result = parseAndValidateGameJson(rawJson, draft);
    if (!result.ok) {
      setFeedback({ kind: "error", text: result.error });
      return;
    }
    const formatted = serializeDraftForEditor(result.draft, isEditing, isSignedIn);
    setRawJson(formatted);
    setDraft(result.draft);
    setJsonError(null);
    setJsonWarning(result.warning || null);
    setFeedback({ kind: "ok", text: "Formatted JSON and synced structured controls." });
  };

  const handleRevertJson = () => {
    setRawJson(serializeDraftForEditor(draft, isEditing, isSignedIn));
    setJsonError(null);
    setJsonWarning(null);
    setFeedback({ kind: "ok", text: "Reverted raw JSON to current structured state." });
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(rawJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setFeedback({ kind: "error", text: "Could not copy JSON to clipboard." });
    }
  };

  const loadJsonTextIntoEditor = (text: string, sourceLabel: string) => {
    setRawJson(text);
    const result = parseAndValidateGameJson(text, draft);
    if (!result.ok) {
      setJsonError(result.error);
      setJsonWarning(null);
      setMode("json");
      setFeedback({
        kind: "error",
        text: `Loaded ${sourceLabel} into Raw JSON with validation issues to fix.`,
      });
      return;
    }
    setJsonError(null);
    setJsonWarning(result.warning || null);
    setDraft(result.draft);
    setDistractorInputs({});
    setFeedback({
      kind: "ok",
      text: `Loaded "${result.draft.title || sourceLabel}" into Remixer.`,
    });
  };

  const handleImportJsonFile = (file: File) => {
    if (file.size > 2_000_000) {
      setFeedback({ kind: "error", text: "JSON file must be under 2 MB." });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      loadJsonTextIntoEditor(text, file.name);
    };
    reader.readAsText(file);
  };

  const handleLoadTemplateGame = (gameId: string) => {
    const sourceGame = games.find((g) => g.id === gameId);
    if (!sourceGame) return;
    const remixed = createDraftFromRecord(sourceGame, page, true);
    setDraft(remixed);
    setRawJson(serializeDraftForEditor(remixed, false, isSignedIn));
    setJsonError(null);
    setJsonWarning(null);
    setDistractorInputs({});
    setSimilarResults([]);
    setFeedback({
      kind: "ok",
      text: `Loaded "${sourceGame.title}" as remix template.`,
    });
  };

  const handleAutoFill = async () => {
    setGenerating(true);
    setFeedback(null);
    try {
      const pageText = page.sections.map((s) => `${s.heading}: ${s.body}`).join("\n\n");
      const resp = await fetch("/api/game/generate-kit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pageTitle: page.title,
          pageText,
          gameTitle: draft.title || "Custom Mini-Game",
          count: 6,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setFeedback({ kind: "error", text: data.error || "Failed to generate clues." });
        return;
      }
      const nextClues: ClueItem[] = (data.clues || []).map(
        (c: Omit<ClueItem, "id">, idx: number) => ({
          id: `gen-${Date.now()}-${idx}`,
          term: c.term,
          clue: c.clue,
          distractors: c.distractors || [],
          category: c.category || "Page",
        })
      );
      setDistractorInputs({});
      updateDraft((prev) => {
        const clueScaledEngines: EngineType[] = [
          "context-quiz",
          "term-match",
          "signal-memory",
          "word-search",
          "typing-sprint",
        ];
        const roundsSpec = ENGINE_SETTINGS[prev.engine].fields.find((f) => f.key === "rounds");
        const nextConfig =
          roundsSpec && clueScaledEngines.includes(prev.engine)
            ? {
                ...prev.config,
                rounds: Math.round(
                  clampNum(nextClues.length, roundsSpec.min, roundsSpec.max, roundsSpec.defaultValue)
                ),
              }
            : prev.config;
        return {
          ...prev,
          customClues: nextClues,
          config: nextConfig,
        };
      });
      setFeedback({
        kind: "ok",
        text: `Generated ${nextClues.length} clues directly from "${page.title}".`,
      });
    } catch {
      setFeedback({ kind: "error", text: "Network error while generating clues." });
    } finally {
      setGenerating(false);
    }
  };

  const handleCheckSimilar = async () => {
    const queryText = `${draft.title} ${draft.description} ${selectedEngineMeta.label}`.trim();
    if (!queryText) {
      setFeedback({ kind: "error", text: "Add a title or description first." });
      return;
    }
    setCheckingSimilar(true);
    setFeedback(null);
    try {
      const candidates = games
        .filter((g) => g.id !== initialDraft?.id)
        .map((g) => ({
          id: g.id,
          text: `${g.title} — ${g.description} ${g.semanticProfile}`,
        }));
      const resp = await fetch("/api/embed/rank", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ queryText, candidates }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setFeedback({ kind: "error", text: data.error || "Similarity check failed." });
        return;
      }
      const top = (data.scores || []).slice(0, 3).map((s: { id: string; score: number }) => ({
        title: games.find((g) => g.id === s.id)?.title || s.id,
        score: s.score,
      }));
      setSimilarResults(top);
    } catch {
      setFeedback({ kind: "error", text: "Could not reach embedding service." });
    } finally {
      setCheckingSimilar(false);
    }
  };

  const buildValidRecord = (): GameRecord | null => {
    if (jsonError) {
      setFeedback({
        kind: "error",
        text: `Fix raw JSON before saving: ${jsonError}`,
      });
      return null;
    }
    if (!draft.title.trim()) {
      setFeedback({ kind: "error", text: "Give your mini-game a title before saving." });
      return null;
    }
    return draftToRecord(draft, isEditing, isSignedIn, false);
  };

  const handleExportJson = () => {
    const rec = buildValidRecord();
    if (!rec) return;
    const blob = new Blob([JSON.stringify(rec, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${rec.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "game"}.splitplay.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const jsonMetrics = useMemo(() => {
    const lines = rawJson.split("\n").length;
    const bytes = new TextEncoder().encode(rawJson).length;
    return { lines, bytes };
  }, [rawJson]);

  const structuredPane = (
    <div className="space-y-6">
      {/* Section 1: Identity & Metadata */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[#E2E2E2] dark:border-[#262626]">
          <h2 className="text-xs font-semibold text-[#0A0A0A] dark:text-white">
            01. Identity &amp; Engine
          </h2>
          <span className="text-[11px] font-mono-num text-[#737373] dark:text-[#A3A3A3]">
            {selectedEngineMeta.label} · {draft.category}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-semibold text-[#0A0A0A] dark:text-white block mb-1.5">
              Title
            </span>
            <input
              type="text"
              value={draft.title}
              onChange={(e) => updateDraft((p) => ({ ...p, title: e.target.value }))}
              placeholder="e.g. Orbital Recall Remix"
              className="w-full h-10 px-3 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-[#0D0D0D] text-sm text-[#0A0A0A] dark:text-white placeholder:text-[#737373] focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-[#0A0A0A] dark:text-white block mb-1.5">
              Subtitle
            </span>
            <input
              type="text"
              value={draft.subtitle}
              onChange={(e) => updateDraft((p) => ({ ...p, subtitle: e.target.value }))}
              placeholder="Short card subtitle"
              className="w-full h-10 px-3 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-[#0D0D0D] text-sm text-[#0A0A0A] dark:text-white placeholder:text-[#737373] focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-[#0A0A0A] dark:text-white block mb-1.5">
              Engine
            </span>
            <select
              value={draft.engine}
              onChange={(e) => {
                const nextEngine = e.target.value as EngineType;
                const nextMeta = getEngineMeta(nextEngine);
                updateDraft((p) => ({
                  ...p,
                  engine: nextEngine,
                  category: nextMeta.category,
                  config: normalizeEngineConfig(nextEngine, {
                    ...(p.config.targetScore ? { targetScore: p.config.targetScore } : {}),
                  }),
                }));
              }}
              className="w-full h-10 px-3 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-[#0D0D0D] text-sm text-[#0A0A0A] dark:text-white focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none"
            >
              {ENGINES.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} ({opt.category})
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-[#0A0A0A] dark:text-white block mb-1.5">
              Category
            </span>
            <select
              value={draft.category}
              onChange={(e) =>
                updateDraft((p) => ({ ...p, category: e.target.value as GameCategory }))
              }
              className="w-full h-10 px-3 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-[#0D0D0D] text-sm text-[#0A0A0A] dark:text-white focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>

          <label className="block sm:col-span-2">
            <span className="text-xs font-semibold text-[#0A0A0A] dark:text-white block mb-1.5">
              Description
            </span>
            <textarea
              rows={2}
              value={draft.description}
              onChange={(e) => updateDraft((p) => ({ ...p, description: e.target.value }))}
              placeholder="Short pitch describing how this game plays beside a web page."
              className="w-full px-3 py-2 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-[#0D0D0D] text-sm text-[#0A0A0A] dark:text-white placeholder:text-[#737373] focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none resize-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-[#0A0A0A] dark:text-white block mb-1.5">
              Controls Hint
            </span>
            <input
              type="text"
              value={draft.controlsHint}
              onChange={(e) => updateDraft((p) => ({ ...p, controlsHint: e.target.value }))}
              placeholder="Click or keyboard controls · Esc pause"
              className="w-full h-9 px-3 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-[#0D0D0D] text-xs text-[#0A0A0A] dark:text-white placeholder:text-[#737373] focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-[#0A0A0A] dark:text-white block mb-1.5">
              Semantic Match Keywords
            </span>
            <input
              type="text"
              value={draft.semanticProfile}
              onChange={(e) => updateDraft((p) => ({ ...p, semanticProfile: e.target.value }))}
              placeholder="Auto-derived from title & clues if blank"
              className="w-full h-9 px-3 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-[#0D0D0D] text-xs text-[#0A0A0A] dark:text-white placeholder:text-[#737373] focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none"
            />
          </label>
        </div>

        <label className="flex items-center justify-between gap-3 py-2.5 px-3 border border-[#E2E2E2] dark:border-[#262626] bg-[#F5F5F5] dark:bg-[#0D0D0D] cursor-pointer">
          <span className="text-xs text-[#0A0A0A] dark:text-white">
            <strong>Publish to shared community library</strong>
            <span className="block text-[11px] text-[#525252] dark:text-[#A3A3A3]">
              {isSignedIn
                ? "Allow other SplitPlay players to discover, play, and remix this game."
                : "Sign in on the Arcade Hub first to sync and publish to the cloud library."}
            </span>
          </span>
          <input
            type="checkbox"
            checked={isSignedIn && draft.isPublic}
            disabled={!isSignedIn}
            onChange={(e) => updateDraft((p) => ({ ...p, isPublic: e.target.checked }))}
            className="w-4 h-4 accent-[#0A0A0A] dark:accent-white disabled:opacity-40"
          />
        </label>

        <div className="flex items-center gap-3 flex-wrap">
          <button
            type="button"
            onClick={handleCheckSimilar}
            disabled={checkingSimilar}
            className="px-3 py-1.5 border border-[#D4D4D4] dark:border-[#333333] text-xs font-medium text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {checkingSimilar ? "Checking…" : "Check Similar Games"}
          </button>
          {similarResults.length > 0 && (
            <span className="text-xs font-mono-num text-[#525252] dark:text-[#A3A3A3]">
              Closest:{" "}
              {similarResults.map((r) => `${r.title} (${r.score.toFixed(2)})`).join(" · ")}
            </span>
          )}
        </div>
      </section>

      {/* Section 2: Engine-Specific Tuning & Rules */}
      {draft.engine !== "custom-sandbox" && (() => {
        const engineSpec = ENGINE_SETTINGS[draft.engine];
        const resetEngineDefaults = () =>
          updateDraft((p) => ({
            ...p,
            difficulty: "normal",
            config: normalizeEngineConfig(p.engine, undefined),
          }));

        return (
          <section className="space-y-4">
            <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[#E2E2E2] dark:border-[#262626] flex-wrap">
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <h2 className="text-xs font-semibold text-[#0A0A0A] dark:text-white">
                  {engineSpec.sectionTitle}
                </h2>
                <button
                  type="button"
                  onClick={resetEngineDefaults}
                  className="text-[11px] font-medium text-[#737373] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white underline underline-offset-2 cursor-pointer"
                >
                  Reset defaults
                </button>
              </div>
              <span className="text-[11px] font-mono-num text-[#737373] dark:text-[#A3A3A3]">
                {formatConfigSummary(draft.engine, draft.difficulty, draft.config)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <span className="text-xs font-semibold text-[#0A0A0A] dark:text-white block mb-1.5">
                  Difficulty
                </span>
                <div className="grid grid-cols-3 border border-[#D4D4D4] dark:border-[#333333] bg-[#F5F5F5] dark:bg-[#0D0D0D] p-0.5">
                  {DIFFICULTIES.map((opt) => {
                    const active = draft.difficulty === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => updateDraft((p) => ({ ...p, difficulty: opt.value }))}
                        className={`py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? "bg-[#0A0A0A] dark:bg-white text-white dark:text-black font-semibold"
                            : "text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block">
                <span className="text-xs font-semibold text-[#0A0A0A] dark:text-white block mb-1.5">
                  Target Score
                </span>
                <input
                  type="number"
                  min={0}
                  step={50}
                  placeholder="Optional goal (e.g. 500)"
                  value={draft.config.targetScore ?? ""}
                  onChange={(e) => {
                    const val = e.target.value.trim();
                    updateDraft((p) => ({
                      ...p,
                      config: {
                        ...p.config,
                        targetScore: val ? Math.max(50, Math.round(Number(val))) : undefined,
                      },
                    }));
                  }}
                  className="w-full h-9 px-2.5 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-[#0D0D0D] font-mono-num text-xs text-[#0A0A0A] dark:text-white placeholder:text-[#737373] focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
              {engineSpec.fields.map((field) => {
                const value = draft.config[field.key] ?? field.defaultValue;

                if (field.control === "segmented" && field.options) {
                  return (
                    <div key={field.key} className="block">
                      <span className="text-xs font-semibold text-[#0A0A0A] dark:text-white block mb-1.5">
                        {field.label}
                      </span>
                      <div
                        className="grid border border-[#D4D4D4] dark:border-[#333333] bg-[#F5F5F5] dark:bg-[#0D0D0D] p-0.5"
                        style={{ gridTemplateColumns: `repeat(${field.options.length}, minmax(0, 1fr))` }}
                      >
                        {field.options.map((opt) => {
                          const active = value === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                updateDraft((p) => ({
                                  ...p,
                                  config: { ...p.config, [field.key]: opt },
                                }))
                              }
                              className={`py-1.5 text-xs font-mono-num transition-colors cursor-pointer whitespace-nowrap ${
                                active
                                  ? "bg-[#0A0A0A] dark:bg-white text-white dark:text-black font-semibold"
                                  : "text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white"
                              }`}
                            >
                              {field.formatOption ? field.formatOption(opt) : opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                }

                if (field.control === "number") {
                  return (
                    <label key={field.key} className="block">
                      <div className="flex justify-between text-xs mb-1.5">
                        <span className="font-semibold text-[#0A0A0A] dark:text-white">
                          {field.label}
                        </span>
                        <span className="font-mono-num text-[#737373] dark:text-[#A3A3A3]">
                          {field.min}–{field.max}
                        </span>
                      </div>
                      <input
                        type="number"
                        min={field.min}
                        max={field.max}
                        step={field.step}
                        value={value}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            config: {
                              ...p.config,
                              [field.key]: Math.round(
                                clampNum(Number(e.target.value), field.min, field.max, field.defaultValue)
                              ),
                            },
                          }))
                        }
                        className="w-full h-9 px-2.5 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-[#0D0D0D] font-mono-num text-xs text-[#0A0A0A] dark:text-white focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none"
                      />
                    </label>
                  );
                }

                const displayVal = field.decimals
                  ? `${value.toFixed(field.decimals)}${field.unit || ""}`
                  : `${value}${field.unit || ""}`;

                return (
                  <label key={field.key} className="block">
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="font-semibold text-[#0A0A0A] dark:text-white">
                        {field.label}
                      </span>
                      <span className="font-mono-num text-[#737373] dark:text-[#A3A3A3]">
                        {displayVal}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={field.min}
                      max={field.max}
                      step={field.step}
                      value={value}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          config: { ...p.config, [field.key]: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#0A0A0A] dark:accent-white"
                    />
                  </label>
                );
              })}
            </div>
          </section>
        );
      })()}

      {/* Section 3: Content Deck or Custom Sandbox */}
      {draft.engine === "custom-sandbox" ? (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-[#E2E2E2] dark:border-[#262626]">
            <h2 className="text-xs font-semibold text-[#0A0A0A] dark:text-white">
              02. Self-Contained HTML / CSS / JS Sandbox
            </h2>
            <span className="text-[11px] font-mono-num text-[#737373] dark:text-[#A3A3A3]">
              Isolated sandbox iframe
            </span>
          </div>
          <textarea
            value={draft.sandboxHtml}
            onChange={(e) => updateDraft((p) => ({ ...p, sandboxHtml: e.target.value }))}
            rows={10}
            spellCheck={false}
            className="w-full p-3 border border-[#0A0A0A] dark:border-white bg-[#F5F5F5] dark:bg-[#0D0D0D] font-mono-num text-xs text-[#0A0A0A] dark:text-white focus:bg-white dark:focus:bg-black focus:outline-none"
          />
          <div>
            <div className="text-[11px] font-mono-num text-[#737373] dark:text-[#A3A3A3] mb-1.5">
              Live Sandbox Preview
            </div>
            <div className="h-56 border border-[#0A0A0A] dark:border-white bg-white overflow-hidden">
              <iframe
                title="Sandbox preview"
                sandbox="allow-scripts"
                srcDoc={draft.sandboxHtml}
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </section>
      ) : (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap pb-2 border-b border-[#E2E2E2] dark:border-[#262626]">
            <div>
              <h2 className="text-xs font-semibold text-[#0A0A0A] dark:text-white">
                03. Matched Clue &amp; Term Deck ({draft.customClues.length})
              </h2>
              <p className="text-[11px] text-[#737373] dark:text-[#A3A3A3] mt-0.5">
                {ENGINE_SETTINGS[draft.engine].deckHint}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleAutoFill}
                disabled={generating}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Wand2 className="w-3.5 h-3.5" />
                {generating ? "Generating…" : "Auto-Fill from Page"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const pageClues = page.clues.slice(0, 6).map((c, idx) => ({
                    ...c,
                    id: c.id || `page-${Date.now()}-${idx}`,
                  }));
                  setDistractorInputs({});
                  updateDraft((p) => ({ ...p, customClues: pageClues }));
                  setFeedback({
                    kind: "ok",
                    text: `Loaded ${pageClues.length} clues from "${page.title}".`,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-[#D4D4D4] dark:border-[#333333] text-xs font-medium text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white cursor-pointer whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5" />
                Use Page Clues
              </button>
              <button
                type="button"
                onClick={() =>
                  updateDraft((p) => ({
                    ...p,
                    customClues: [
                      ...p.customClues,
                      {
                        id: `manual-${Date.now()}`,
                        term: "",
                        clue: "",
                        distractors: [],
                        category: "Concept",
                      },
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#D4D4D4] dark:border-[#333333] text-xs font-medium text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Row
              </button>
            </div>
          </div>

          {draft.customClues.length === 0 ? (
            <div className="py-6 px-4 border border-dashed border-[#D4D4D4] dark:border-[#333333] text-center text-xs text-[#525252] dark:text-[#A3A3A3]">
              No custom clues yet. Click <strong>Auto-Fill from Page</strong>,{" "}
              <strong>Use Page Clues</strong>, or <strong>Add Row</strong>.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E2E2] dark:divide-[#262626] border border-[#E2E2E2] dark:border-[#262626]">
              {draft.customClues.map((clue, idx) => (
                <div
                  key={clue.id}
                  className="p-3 bg-white dark:bg-[#080808] space-y-2"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-[150px_110px_1fr_auto] gap-2 items-center">
                    <input
                      type="text"
                      value={clue.term}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          customClues: p.customClues.map((c, i) =>
                            i === idx ? { ...c, term: e.target.value } : c
                          ),
                        }))
                      }
                      placeholder="Term"
                      aria-label={`Clue ${idx + 1} term`}
                      className="h-9 px-2.5 border border-[#D4D4D4] dark:border-[#333333] bg-[#F5F5F5] dark:bg-[#0D0D0D] text-xs font-semibold text-[#0A0A0A] dark:text-white focus:bg-white dark:focus:bg-black focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none"
                    />
                    <input
                      type="text"
                      value={clue.category}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          customClues: p.customClues.map((c, i) =>
                            i === idx ? { ...c, category: e.target.value } : c
                          ),
                        }))
                      }
                      placeholder="Category"
                      aria-label={`Clue ${idx + 1} category`}
                      className="h-9 px-2.5 border border-[#D4D4D4] dark:border-[#333333] bg-[#F5F5F5] dark:bg-[#0D0D0D] text-xs text-[#0A0A0A] dark:text-white focus:bg-white dark:focus:bg-black focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none"
                    />
                    <input
                      type="text"
                      value={clue.clue}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          customClues: p.customClues.map((c, i) =>
                            i === idx ? { ...c, clue: e.target.value } : c
                          ),
                        }))
                      }
                      placeholder="Clue or definition from the page"
                      aria-label={`Clue ${idx + 1} text`}
                      className="h-9 px-2.5 border border-[#D4D4D4] dark:border-[#333333] bg-[#F5F5F5] dark:bg-[#0D0D0D] text-xs text-[#0A0A0A] dark:text-white focus:bg-white dark:focus:bg-black focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((p) => ({
                          ...p,
                          customClues: p.customClues.filter((_, i) => i !== idx),
                        }))
                      }
                      aria-label={`Remove clue ${idx + 1}`}
                      className="p-2 text-[#737373] dark:text-[#A3A3A3] hover:text-[#D92626] cursor-pointer justify-self-end sm:justify-self-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono-num text-[#737373] dark:text-[#A3A3A3] shrink-0">
                      Distractors:
                    </span>
                    <input
                      type="text"
                      value={distractorInputs[clue.id] ?? clue.distractors.join(", ")}
                      onChange={(e) => {
                        const rawVal = e.target.value;
                        setDistractorInputs((prev) => ({ ...prev, [clue.id]: rawVal }));
                        const parsedList = rawVal
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean);
                        updateDraft((p) => ({
                          ...p,
                          customClues: p.customClues.map((c, i) =>
                            i === idx ? { ...c, distractors: parsedList } : c
                          ),
                        }));
                      }}
                      placeholder="Comma-separated wrong choices (used in Context Quiz)"
                      aria-label={`Clue ${idx + 1} distractors`}
                      className="flex-1 h-8 px-2.5 border border-[#E2E2E2] dark:border-[#262626] bg-white dark:bg-black text-[11px] text-[#525252] dark:text-[#A3A3A3] focus:text-[#0A0A0A] dark:focus:text-white focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );

  const rawJsonPane = (
    <div
      className={`flex flex-col h-full min-h-[420px] border transition-colors ${
        isDraggingFile
          ? "border-[#D92626] bg-[#FFF5F5] dark:bg-[#1F0A0A]"
          : "border-[#0A0A0A] dark:border-white bg-[#F5F5F5] dark:bg-[#0D0D0D]"
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handleImportJsonFile(file);
      }}
    >
      {/* Raw JSON Editor Toolbar */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[#E2E2E2] dark:border-[#262626] bg-white dark:bg-black flex-wrap">
        <div className="flex items-center gap-2 text-xs font-mono-num text-[#0A0A0A] dark:text-white">
          <FileJson className="w-3.5 h-3.5 shrink-0" />
          <span className="font-semibold">game.splitplay.json</span>
          <span className="text-[#737373] dark:text-[#A3A3A3]">
            · {jsonMetrics.lines} lines · {jsonMetrics.bytes} B
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => jsonFileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2 py-1 border border-[#D4D4D4] dark:border-[#333333] text-[11px] font-medium text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-3 h-3" />
            Open .json
          </button>
          <button
            type="button"
            onClick={handleFormatJson}
            disabled={Boolean(jsonError)}
            className="px-2 py-1 border border-[#D4D4D4] dark:border-[#333333] text-[11px] font-medium text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            Format
          </button>
          <button
            type="button"
            onClick={() => void handleCopyJson()}
            className="inline-flex items-center gap-1 px-2 py-1 border border-[#D4D4D4] dark:border-[#333333] text-[11px] font-medium text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white cursor-pointer whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={Boolean(jsonError)}
            className="inline-flex items-center gap-1 px-2 py-1 border border-[#D4D4D4] dark:border-[#333333] text-[11px] font-medium text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3 h-3" />
            Download
          </button>
          {jsonError && (
            <button
              type="button"
              onClick={handleRevertJson}
              className="inline-flex items-center gap-1 px-2 py-1 border border-[#D92626] text-[11px] font-medium text-[#D92626] hover:bg-[#D92626] hover:text-white cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              Revert
            </button>
          )}
        </div>
      </div>

      {/* Live Validation Bar */}
      <div
        className={`flex items-center gap-2 px-3 py-1.5 border-b text-[11px] font-mono-num ${
          jsonError
            ? "border-[#D92626] bg-[#FFF5F5] dark:bg-[#1F0A0A] text-[#D92626]"
            : jsonWarning
              ? "border-[#D97706] bg-[#FFFBEB] dark:bg-[#1F1605] text-[#B45309] dark:text-[#FBBF24]"
              : "border-[#E2E2E2] dark:border-[#262626] bg-white dark:bg-black text-[#16A34A] dark:text-[#4ADE80]"
        }`}
      >
        {jsonError ? (
          <>
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{jsonError}</span>
          </>
        ) : jsonWarning ? (
          <>
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{jsonWarning}</span>
          </>
        ) : (
          <>
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Valid JSON · Synced with Structured UI (drop a .json file here anytime)</span>
          </>
        )}
      </div>

      {/* Monospace JSON Textarea */}
      <textarea
        value={rawJson}
        onChange={(e) => handleRawJsonChange(e.target.value)}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        aria-label="Raw game JSON editor"
        className="flex-1 w-full min-h-[360px] p-3.5 bg-transparent font-mono-num text-xs leading-relaxed text-[#0A0A0A] dark:text-white focus:bg-white dark:focus:bg-black focus:outline-none resize-none swiss-scroll"
      />
    </div>
  );

  return (
    <div className="flex flex-col h-full bg-white dark:bg-black overflow-hidden">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-3 sm:gap-4 px-4 sm:px-5 py-3 sm:py-3.5 border-b border-[#E2E2E2] dark:border-[#262626] shrink-0 flex-wrap">
        <div className="min-w-0">
          <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#0A0A0A] dark:text-white">
            {isEditing
              ? "Edit Mini-Game"
              : initialDraft
                ? `Remix: ${initialDraft.title}`
                : "Game Remixer & Studio"}
          </h1>
          <p className="text-xs text-[#525252] dark:text-[#A3A3A3] mt-0.5 truncate">
            Edit with the structured builder, raw JSON files, or both side-by-side.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] sm:min-h-0 px-3 py-2 text-xs font-medium text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white cursor-pointer whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              const rec = buildValidRecord();
              if (rec) onSaveGame(rec, false, isSignedIn && draft.isPublic);
            }}
            className="min-h-[40px] sm:min-h-0 px-3.5 py-2 border border-[#0A0A0A] dark:border-white text-xs font-semibold text-[#0A0A0A] dark:text-white hover:bg-[#F5F5F5] dark:hover:bg-[#141414] cursor-pointer whitespace-nowrap shrink-0"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => {
              const rec = buildValidRecord();
              if (rec) onSaveGame(rec, true, isSignedIn && draft.isPublic);
            }}
            className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-4 py-2 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Save &amp; Play
          </button>
        </div>
      </div>

      {/* Studio Mode & Template Toolbar */}
      <div className="flex items-center justify-between gap-2.5 sm:gap-3 px-4 sm:px-5 py-2.5 border-b border-[#E2E2E2] dark:border-[#262626] bg-[#F5F5F5] dark:bg-[#0D0D0D] shrink-0 flex-wrap">
        {/* Segmented Mode Switcher */}
        <div className="inline-flex items-center border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-black p-0.5">
          <button
            type="button"
            onClick={() => setMode("structured")}
            className={`inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-0 px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              mode === "structured"
                ? "bg-[#0A0A0A] dark:bg-white text-white dark:text-black font-semibold"
                : "text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white"
            }`}
          >
            <LayoutList className="w-3.5 h-3.5" />
            Structured UI
          </button>
          <button
            type="button"
            onClick={() => setMode("json")}
            className={`inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-0 px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              mode === "json"
                ? "bg-[#0A0A0A] dark:bg-white text-white dark:text-black font-semibold"
                : "text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white"
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            Raw JSON
            {jsonError && <span className="text-[#D92626] font-bold">!</span>}
          </button>
          <button
            type="button"
            onClick={() => setMode("split")}
            className={`hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              mode === "split"
                ? "bg-[#0A0A0A] dark:bg-white text-white dark:text-black font-semibold"
                : "text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white"
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            Split View
          </button>
        </div>

        {/* Remix Template Picker + Import/Export */}
        <div className="flex items-center gap-2 flex-wrap">
          <select
            aria-label="Load game template to remix"
            value=""
            onChange={(e) => {
              if (e.target.value) handleLoadTemplateGame(e.target.value);
            }}
            className="h-9 sm:h-8 px-2.5 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-black text-xs text-[#0A0A0A] dark:text-white focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none max-w-[180px] sm:max-w-[200px]"
          >
            <option value="">Load base game to remix…</option>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title} ({g.category})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => jsonFileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 h-9 sm:h-8 px-2.5 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-black text-xs font-medium text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            Import .json
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 h-9 sm:h-8 px-2.5 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-black text-xs font-medium text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export .json
          </button>

          <input
            ref={jsonFileInputRef}
            type="file"
            accept=".json,.splitplay.json,application/json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleImportJsonFile(file);
              e.target.value = "";
            }}
            className="hidden"
          />
        </div>
      </div>

      {/* Main Editor Body */}
      <div className="flex-1 overflow-y-auto swiss-scroll p-4 sm:p-5 space-y-4">
        {feedback && (
          <div
            className={`px-3.5 py-2.5 border text-xs flex items-center gap-2 ${
              feedback.kind === "error"
                ? "border-[#D92626] text-[#D92626] bg-[#FFF5F5] dark:bg-[#1F0A0A]"
                : "border-[#0A0A0A] dark:border-white text-[#0A0A0A] dark:text-white bg-[#F5F5F5] dark:bg-[#0D0D0D]"
            }`}
          >
            {feedback.kind === "error" ? (
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {mode === "structured" && structuredPane}
        {mode === "json" && <div className="h-full min-h-[460px] flex flex-col">{rawJsonPane}</div>}
        {mode === "split" && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch">
            <div className="min-w-0">{structuredPane}</div>
            <div className="min-w-0 flex flex-col">{rawJsonPane}</div>
          </div>
        )}
      </div>
    </div>
  );
}
