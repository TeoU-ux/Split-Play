import { BUILT_IN_GAMES } from "../data/builtInGames";
import { SAMPLE_PAGES } from "../data/samplePages";
import type { GameRecord, WebPageContext } from "../types";

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

export interface DailyChallengeLineup {
  dateKey: string;
  featuredPage: WebPageContext;
  lineupGameIds: string[];
  targetScore: number;
}

export function getDailyChallengeLineup(dateKey: string, allGames: GameRecord[]): DailyChallengeLineup {
  const seed = hashString(`splitplay-daily-${dateKey}`);
  const featuredPage = SAMPLE_PAGES[seed % SAMPLE_PAGES.length];

  const builtIns = allGames.filter((g) => g.source === "built-in");
  const pool = builtIns.length >= 3 ? builtIns : BUILT_IN_GAMES;

  // Pick 3 distinct games deterministically for the day
  const chosen: string[] = [];
  let cursor = seed;
  for (let attempt = 0; attempt < 20 && chosen.length < 3; attempt++) {
    const candidate = pool[cursor % pool.length];
    if (candidate && !chosen.includes(candidate.id)) {
      chosen.push(candidate.id);
    }
    cursor = hashString(`${cursor}-${attempt}-${dateKey}`);
  }

  return {
    dateKey,
    featuredPage,
    lineupGameIds: chosen,
    targetScore: 300,
  };
}
