import { initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import type { ClueItem, GameConfig, GameRecord } from "../types";

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
void testConnection();

// Valid ID helper mirroring firestore.rules `isValidId`
const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 128);
  return cleaned && ID_PATTERN.test(cleaned) ? cleaned : `id-${Date.now()}`;
}

export function sanitizeShortId(raw: string, maxLen: number): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, maxLen);
  return cleaned && ID_PATTERN.test(cleaned) ? cleaned : `id-${Date.now()}`.slice(0, maxLen);
}

export async function signInWithGoogle(): Promise<User> {
  const res = await signInWithPopup(auth, googleProvider);
  return res.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export const CURRENT_TERMS_VERSION = "2026-12-22";

export interface CloudUserProfile {
  ownerId: string;
  email?: string;
  displayName: string;
  photoURL?: string;
  focusSessions: number;
  focusStreak: number;
  dailyStreak: number;
  lastDailyDate?: string;
  termsAccepted: boolean;
  termsVersion: string;
}

export interface CloudProgressItem {
  ownerId: string;
  gameId: string;
  highScore: number;
  plays: number;
  favorite: boolean;
}

export interface CloudDailyChallenge {
  ownerId: string;
  dateKey: string;
  gameIds: string[];
  bestScore: number;
  completedCount: number;
}

export async function fetchUserProfile(uid: string): Promise<CloudUserProfile | null> {
  const path = `users/${uid}`;
  const ref = doc(db, "users", uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      ownerId: uid,
      email: typeof data.email === "string" ? data.email : undefined,
      displayName: String(data.displayName || "Player").slice(0, 80),
      photoURL: typeof data.photoURL === "string" ? data.photoURL : undefined,
      focusSessions: Number(data.focusSessions) || 0,
      focusStreak: Number(data.focusStreak) || 0,
      dailyStreak: Number(data.dailyStreak) || 0,
      lastDailyDate: typeof data.lastDailyDate === "string" ? data.lastDailyDate : undefined,
      termsAccepted: Boolean(data.termsAccepted),
      termsVersion: typeof data.termsVersion === "string" ? data.termsVersion : "",
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function ensureUserProfile(
  user: User,
  seedStats?: { focusSessions: number; focusStreak: number; dailyStreak: number; lastDailyDate?: string },
  termsVersion = CURRENT_TERMS_VERSION
): Promise<CloudUserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, "users", user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const needsTermsUpdate =
        !Boolean(data.termsAccepted) || String(data.termsVersion || "") !== termsVersion;
      if (needsTermsUpdate) {
        await updateDoc(ref, {
          termsAccepted: true,
          termsVersion,
          termsAcceptedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return {
        ownerId: user.uid,
        email: typeof data.email === "string" ? data.email : undefined,
        displayName: String(data.displayName || user.displayName || "Player").slice(0, 80),
        photoURL: typeof data.photoURL === "string" ? data.photoURL : undefined,
        focusSessions: Number(data.focusSessions) || 0,
        focusStreak: Number(data.focusStreak) || 0,
        dailyStreak: Number(data.dailyStreak) || 0,
        lastDailyDate: typeof data.lastDailyDate === "string" ? data.lastDailyDate : undefined,
        termsAccepted: true,
        termsVersion,
      };
    }

    const displayName = (user.displayName || user.email?.split("@")[0] || "Player").slice(0, 80);
    const payload: Record<string, unknown> = {
      ownerId: user.uid,
      displayName,
      focusSessions: Math.max(0, Math.min(1000000, Math.round(seedStats?.focusSessions ?? 0))),
      focusStreak: Math.max(0, Math.min(100000, Math.round(seedStats?.focusStreak ?? 0))),
      dailyStreak: Math.max(0, Math.min(100000, Math.round(seedStats?.dailyStreak ?? 0))),
      termsAccepted: true,
      termsVersion,
      termsAcceptedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (user.email) payload.email = user.email.slice(0, 200);
    if (user.photoURL) payload.photoURL = user.photoURL.slice(0, 500);
    if (seedStats?.lastDailyDate) payload.lastDailyDate = seedStats.lastDailyDate.slice(0, 20);

    await setDoc(ref, payload);
    return {
      ownerId: user.uid,
      email: user.email ?? undefined,
      displayName,
      photoURL: user.photoURL ?? undefined,
      focusSessions: payload.focusSessions as number,
      focusStreak: payload.focusStreak as number,
      dailyStreak: payload.dailyStreak as number,
      lastDailyDate: seedStats?.lastDailyDate,
      termsAccepted: true,
      termsVersion,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserStats(
  uid: string,
  stats: Partial<Pick<CloudUserProfile, "focusSessions" | "focusStreak" | "dailyStreak" | "lastDailyDate">>
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, "users", uid);
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof stats.focusSessions === "number") {
      payload.focusSessions = Math.max(0, Math.min(1000000, Math.round(stats.focusSessions)));
    }
    if (typeof stats.focusStreak === "number") {
      payload.focusStreak = Math.max(0, Math.min(100000, Math.round(stats.focusStreak)));
    }
    if (typeof stats.dailyStreak === "number") {
      payload.dailyStreak = Math.max(0, Math.min(100000, Math.round(stats.dailyStreak)));
    }
    if (typeof stats.lastDailyDate === "string") {
      payload.lastDailyDate = stats.lastDailyDate.slice(0, 20);
    }
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserProgress(uid: string): Promise<Record<string, CloudProgressItem>> {
  const path = `users/${uid}/progress`;
  try {
    const q = query(
      collection(db, path),
      where("ownerId", "==", uid),
      limit(60)
    );
    const snap = await getDocs(q);
    const map: Record<string, CloudProgressItem> = {};
    snap.forEach((d) => {
      const data = d.data();
      map[d.id] = {
        ownerId: String(data.ownerId || uid),
        gameId: String(data.gameId || d.id),
        highScore: Number(data.highScore) || 0,
        plays: Number(data.plays) || 0,
        favorite: Boolean(data.favorite),
      };
    });
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertUserProgress(
  uid: string,
  gameId: string,
  item: { highScore: number; plays: number; favorite: boolean }
): Promise<void> {
  const safeGameId = sanitizeFirestoreId(gameId);
  const path = `users/${uid}/progress/${safeGameId}`;
  const ref = doc(db, "users", uid, "progress", safeGameId);
  try {
    await setDoc(ref, {
      ownerId: uid,
      gameId: safeGameId,
      highScore: Math.max(0, Math.min(10000000, Math.round(item.highScore))),
      plays: Math.max(0, Math.min(1000000, Math.round(item.plays))),
      favorite: Boolean(item.favorite),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserDailyChallenges(
  uid: string
): Promise<Record<string, CloudDailyChallenge>> {
  const path = `users/${uid}/dailyChallenges`;
  try {
    const q = query(
      collection(db, path),
      where("ownerId", "==", uid),
      limit(30)
    );
    const snap = await getDocs(q);
    const map: Record<string, CloudDailyChallenge> = {};
    snap.forEach((d) => {
      const data = d.data();
      map[d.id] = {
        ownerId: String(data.ownerId || uid),
        dateKey: String(data.dateKey || d.id),
        gameIds: Array.isArray(data.gameIds) ? data.gameIds.map(String).slice(0, 12) : [],
        bestScore: Number(data.bestScore) || 0,
        completedCount: Number(data.completedCount) || 0,
      };
    });
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertDailyChallenge(
  uid: string,
  dateKey: string,
  record: { gameIds: string[]; bestScore: number; completedCount: number }
): Promise<void> {
  const path = `users/${uid}/dailyChallenges/${dateKey}`;
  const ref = doc(db, "users", uid, "dailyChallenges", dateKey);
  try {
    const boundedIds = Array.from(new Set(record.gameIds.map(sanitizeFirestoreId))).slice(0, 12);
    await setDoc(ref, {
      ownerId: uid,
      dateKey,
      gameIds: boundedIds,
      bestScore: Math.max(0, Math.min(10000000, Math.round(record.bestScore))),
      completedCount: Math.max(0, Math.min(100, Math.round(record.completedCount))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function docToGameRecord(id: string, data: Record<string, unknown>, currentUid?: string | null): GameRecord {
  const config =
    data.config && typeof data.config === "object" ? (data.config as GameConfig) : {};
  const customClues = Array.isArray(data.customClues)
    ? (data.customClues as ClueItem[]).slice(0, 12)
    : [];
  const createdVal = data.createdAt as { toMillis?: () => number } | number | undefined;
  const createdAt =
    typeof createdVal === "number"
      ? createdVal
      : typeof createdVal?.toMillis === "function"
        ? createdVal.toMillis()
        : Date.now();

  return {
    id,
    title: String(data.title || "Untitled Game").slice(0, 80),
    subtitle: String(data.subtitle || "Community mini-game").slice(0, 100),
    description: String(data.description || "").slice(0, 400),
    engine: (data.engine as GameRecord["engine"]) || "context-quiz",
    category: (data.category as GameRecord["category"]) || "Custom",
    author: String(data.authorName || "Community").slice(0, 80),
    ownerId: typeof data.ownerId === "string" ? data.ownerId : undefined,
    isPublic: Boolean(data.isPublic),
    source: data.ownerId && data.ownerId === currentUid ? "user" : "community",
    difficulty: (data.difficulty as GameRecord["difficulty"]) || "normal",
    semanticProfile: String(data.semanticProfile || data.title || "").slice(0, 500),
    controlsHint: String(data.controlsHint || "Click or keyboard controls · Esc pause").slice(0, 160),
    config,
    customClues,
    sandboxHtml: typeof data.sandboxHtml === "string" ? data.sandboxHtml.slice(0, 20000) : undefined,
    plays: Number(data.plays) || 0,
    highScore: 0,
    favorite: false,
    createdAt,
  };
}

export async function fetchSharedGames(uid?: string | null): Promise<GameRecord[]> {
  const path = "games";
  const byId = new Map<string, GameRecord>();

  try {
    const publicQ = query(
      collection(db, path),
      where("isPublic", "==", true),
      limit(40)
    );
    const pubSnap = await getDocs(publicQ);
    pubSnap.forEach((d) => {
      byId.set(d.id, docToGameRecord(d.id, d.data(), uid));
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }

  if (uid) {
    try {
      const ownQ = query(
        collection(db, path),
        where("ownerId", "==", uid),
        limit(40)
      );
      const ownSnap = await getDocs(ownQ);
      ownSnap.forEach((d) => {
        byId.set(d.id, docToGameRecord(d.id, d.data(), uid));
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }

  return Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveSharedGame(
  user: User,
  record: GameRecord,
  isPublic: boolean
): Promise<GameRecord> {
  const safeId = sanitizeFirestoreId(record.id);
  const path = `games/${safeId}`;
  const ref = doc(db, "games", safeId);

  const boundedConfig: Record<string, number> = {};
  const numericConfigKeys = [
    "speed",
    "density",
    "rounds",
    "targetScore",
    "gravity",
    "lives",
    "choices",
    "streakBonus",
    "powerDuration",
    "gridSize",
    "flipDelayMs",
    "maxChars",
  ] as const;
  for (const key of numericConfigKeys) {
    const val = record.config[key];
    if (typeof val === "number" && Number.isFinite(val) && Object.keys(boundedConfig).length < 8) {
      boundedConfig[key] = val;
    }
  }

  const boundedClues = record.customClues.slice(0, 12).map((c, idx) => ({
    id: sanitizeFirestoreId(c.id || `clue-${idx}`),
    term: String(c.term || "").slice(0, 80),
    clue: String(c.clue || "").slice(0, 220),
    distractors: Array.isArray(c.distractors) ? c.distractors.slice(0, 4).map((d) => String(d).slice(0, 80)) : [],
    category: String(c.category || "Page").slice(0, 40),
  }));

  const authorName = (user.displayName || user.email?.split("@")[0] || "Creator").slice(0, 80);

  const basePayload: Record<string, unknown> = {
    authorName,
    title: record.title.trim().slice(0, 80),
    subtitle: (record.subtitle || "Custom mini-game").slice(0, 100),
    description: (record.description || "").slice(0, 400),
    engine: record.engine,
    category: record.category,
    difficulty: record.difficulty,
    semanticProfile: (record.semanticProfile || record.title).slice(0, 500),
    controlsHint: (record.controlsHint || "Click or keyboard controls · Esc pause").slice(0, 160),
    config: boundedConfig,
    customClues: boundedClues,
    isPublic: Boolean(isPublic),
    updatedAt: serverTimestamp(),
  };

  if (record.engine === "custom-sandbox" && typeof record.sandboxHtml === "string") {
    basePayload.sandboxHtml = record.sandboxHtml.slice(0, 20000);
  }

  try {
    let targetId = safeId;
    let targetRef = ref;
    let shouldUpdate = false;

    try {
      const existingSnap = await getDoc(targetRef);
      if (existingSnap.exists()) {
        if (existingSnap.data()?.ownerId === user.uid) {
          shouldUpdate = true;
        } else {
          targetId = sanitizeFirestoreId(`user-${Date.now()}`);
          targetRef = doc(db, "games", targetId);
        }
      }
    } catch {
      targetId = sanitizeFirestoreId(`user-${Date.now()}`);
      targetRef = doc(db, "games", targetId);
    }

    if (shouldUpdate) {
      await updateDoc(targetRef, basePayload);
    } else {
      await setDoc(targetRef, {
        ...basePayload,
        ownerId: user.uid,
        plays: 0,
        createdAt: serverTimestamp(),
      });
    }
    return {
      ...record,
      id: targetId,
      author: authorName,
      ownerId: user.uid,
      isPublic: Boolean(isPublic),
      source: "user",
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSharedGame(gameId: string): Promise<void> {
  const safeId = sanitizeFirestoreId(gameId);
  const path = `games/${safeId}`;
  const ref = doc(db, "games", safeId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    if (!auth.currentUser || snap.data()?.ownerId !== auth.currentUser.uid) {
      return;
    }
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function incrementSharedGamePlays(gameId: string): Promise<void> {
  const safeId = sanitizeFirestoreId(gameId);
  const path = `games/${safeId}`;
  const ref = doc(db, "games", safeId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await updateDoc(ref, {
      plays: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface LeaderboardEntry {
  id: string;
  ownerId: string;
  playerName: string;
  photoURL?: string;
  gameId: string;
  gameTitle: string;
  category: GameRecord["category"];
  score: number;
  plays: number;
  isPublic: boolean;
  updatedAt: number;
}

const VALID_CATEGORIES = new Set<GameRecord["category"]>([
  "Arcade",
  "Physics",
  "Puzzle",
  "Quiz",
  "Memory",
  "Typing",
  "Custom",
]);

function docToLeaderboardEntry(id: string, data: Record<string, unknown>): LeaderboardEntry {
  const updatedVal = data.updatedAt as { toMillis?: () => number } | number | undefined;
  const updatedAt =
    typeof updatedVal === "number"
      ? updatedVal
      : typeof updatedVal?.toMillis === "function"
        ? updatedVal.toMillis()
        : Date.now();
  const rawCat = String(data.category || "Custom") as GameRecord["category"];
  return {
    id,
    ownerId: String(data.ownerId || ""),
    playerName: String(data.playerName || "Player").slice(0, 40),
    photoURL: typeof data.photoURL === "string" ? data.photoURL.slice(0, 500) : undefined,
    gameId: String(data.gameId || ""),
    gameTitle: String(data.gameTitle || "Mini-Game").slice(0, 80),
    category: VALID_CATEGORIES.has(rawCat) ? rawCat : "Custom",
    score: Math.max(0, Math.min(10000000, Number(data.score) || 0)),
    plays: Math.max(1, Math.min(1000000, Number(data.plays) || 1)),
    isPublic: Boolean(data.isPublic),
    updatedAt,
  };
}

export async function fetchLeaderboardEntries(
  gameId?: string,
  maxRows = 50
): Promise<LeaderboardEntry[]> {
  const path = "leaderboards";
  const safeLimit = Math.max(1, Math.min(150, Math.round(maxRows)));
  const hasGameFilter = Boolean(gameId && gameId !== "all");
  const safeGameId = hasGameFilter ? sanitizeShortId(gameId!, 60) : null;

  try {
    const constraints = safeGameId
      ? [
          where("isPublic", "==", true),
          where("gameId", "==", safeGameId),
          orderBy("score", "desc"),
          limit(safeLimit),
        ]
      : [where("isPublic", "==", true), orderBy("score", "desc"), limit(safeLimit)];
    const snap = await getDocs(query(collection(db, path), ...constraints));
    const items: LeaderboardEntry[] = [];
    snap.forEach((d) => items.push(docToLeaderboardEntry(d.id, d.data())));
    return items.sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt);
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "";
    if (code === "failed-precondition") {
      try {
        const fallbackConstraints = safeGameId
          ? [where("isPublic", "==", true), where("gameId", "==", safeGameId), limit(100)]
          : [where("isPublic", "==", true), limit(150)];
        const snap = await getDocs(query(collection(db, path), ...fallbackConstraints));
        const items: LeaderboardEntry[] = [];
        snap.forEach((d) => items.push(docToLeaderboardEntry(d.id, d.data())));
        return items
          .sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt)
          .slice(0, safeLimit);
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, path);
      }
    }
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function submitLeaderboardScore(
  user: User,
  game: Pick<GameRecord, "id" | "title" | "category" | "plays">,
  score: number
): Promise<"created" | "updated" | "unchanged"> {
  const cleanScore = Math.max(0, Math.min(10000000, Math.round(score)));
  if (cleanScore <= 0) return "unchanged";

  const safeUid = sanitizeShortId(user.uid, 64);
  const safeGameId = sanitizeShortId(game.id, 60);
  const entryId = `${safeGameId}__${safeUid}`;
  const path = `leaderboards/${entryId}`;
  const ref = doc(db, "leaderboards", entryId);

  const playerName = (user.displayName || user.email?.split("@")[0] || "Player")
    .trim()
    .slice(0, 40) || "Player";
  const gameTitle = (game.title || "Mini-Game").trim().slice(0, 80) || "Mini-Game";
  const category = VALID_CATEGORIES.has(game.category) ? game.category : "Custom";
  const cleanPlays = Math.max(1, Math.min(1000000, Math.round(game.plays || 1)));

  let exists = false;
  let existingData: Record<string, unknown> | undefined;
  try {
    const snap = await getDoc(ref);
    exists = snap.exists();
    existingData = exists ? snap.data() : undefined;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!exists || !existingData) {
    const payload: Record<string, unknown> = {
      ownerId: safeUid,
      playerName,
      gameId: safeGameId,
      gameTitle,
      category,
      score: cleanScore,
      plays: cleanPlays,
      isPublic: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (user.photoURL) payload.photoURL = user.photoURL.slice(0, 500);
    try {
      await setDoc(ref, payload);
      return "created";
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  const existingScore = Math.max(0, Number(existingData.score) || 0);
  const existingPlays = Math.max(1, Number(existingData.plays) || 1);
  const existingName = String(existingData.playerName || "");
  const nextScore = Math.max(existingScore, cleanScore);
  const nextPlays = Math.max(existingPlays, cleanPlays);

  if (
    nextScore === existingScore &&
    nextPlays === existingPlays &&
    existingName === playerName
  ) {
    return "unchanged";
  }

  const updatePayload: Record<string, unknown> = {
    playerName,
    gameTitle,
    category,
    score: nextScore,
    plays: nextPlays,
    updatedAt: serverTimestamp(),
  };
  if (user.photoURL) updatePayload.photoURL = user.photoURL.slice(0, 500);
  try {
    await updateDoc(ref, updatePayload);
    return "updated";
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncAllLocalScoresToLeaderboard(
  user: User,
  games: GameRecord[]
): Promise<number> {
  const candidates = games.filter((g) => g.highScore > 0).slice(0, 30);
  let syncedCount = 0;
  for (const game of candidates) {
    const status = await submitLeaderboardScore(user, game, game.highScore);
    if (status === "created" || status === "updated") {
      syncedCount += 1;
    }
  }
  return syncedCount;
}

export async function deleteLeaderboardEntry(entryId: string): Promise<void> {
  const safeId = sanitizeFirestoreId(entryId);
  const path = `leaderboards/${safeId}`;
  const ref = doc(db, "leaderboards", safeId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    if (!auth.currentUser || snap.data()?.ownerId !== auth.currentUser.uid) {
      return;
    }
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
