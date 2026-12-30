import type { MatchMode, PlayerStats } from "./types";

/**
 * Run 2.15 end-of-match results: placing, accuracy, knockouts, captures and one highlight.
 * Pure helpers so the results card, the README and the tests read the same numbers.
 */

export interface MatchPlacing {
  /** 1 for the winning ticket, 2 for the losing ticket (two tickets per match). */
  place: 1 | 2;
  /** Short label for the stats grid, e.g. "1st of 2". */
  label: string;
}

/** Placing of the player's ticket in the match: 1st of 2 for a win, 2nd of 2 for a loss. */
export function matchPlacing(won: boolean): MatchPlacing {
  return won ? { place: 1, label: "1st of 2" } : { place: 2, label: "2nd of 2" };
}

/**
 * Accuracy percent = shots that hit an enemy / shots actually fired, rounded to a whole number.
 * One trigger pull counts once (a scattergun blast or a launcher hit is one shot and one hit);
 * dry fires, reloads and melee swings are not shots. 0 when nothing was fired.
 */
export function accuracyPercent(stats: Pick<PlayerStats, "shotsHit" | "shotsFired">): number {
  const fired = Math.max(0, stats.shotsFired);
  if (fired === 0) return 0;
  const hit = Math.min(fired, Math.max(0, stats.shotsHit));
  return Math.round((hit / fired) * 100);
}

/** The hit / fired breakdown under the accuracy value, e.g. "13 of 21 shots". */
export function accuracyBreakdown(stats: Pick<PlayerStats, "shotsHit" | "shotsFired">): string {
  const fired = Math.max(0, stats.shotsFired);
  const hit = Math.min(fired, Math.max(0, stats.shotsHit));
  return `${hit} of ${fired} shot${fired === 1 ? "" : "s"}`;
}

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

/**
 * The single highlight of the match, picked in a fixed order so the card is deterministic:
 * captures first, then a long knockout (18 m+), then three or more headshots, then any
 * knockout, then a no-death run; a blank match gets a quiet-ticket line.
 */
export function matchHighlight(
  stats: PlayerStats,
  mode: MatchMode,
  won: boolean,
): string {
  if (stats.captures > 0) {
    const label = mode === "ctf" ? "Flag runner" : "District sweep";
    return `${label} — ${stats.captures} ${plural(stats.captures, mode === "ctf" ? "flag capture" : "district capture", mode === "ctf" ? "flag captures" : "district captures")}`;
  }
  if (stats.longestKo >= 18) {
    return `Long shot — knockout from ${Math.round(stats.longestKo)} m`;
  }
  if (stats.headshots >= 3) {
    return `Deadeye — ${stats.headshots} headshots`;
  }
  if (stats.knockouts > 0) {
    return `Closer — ${stats.knockouts} ${plural(stats.knockouts, "knockout", "knockouts")}`;
  }
  if (stats.deaths === 0) {
    return "Untouchable — no deaths";
  }
  return won ? "Scrappy win — no knockouts, but the ticket took it" : "Quiet ticket — no knockouts";
}

/** Everything the results card prints, from one stats snapshot. */
export interface MatchResultSummary {
  placing: MatchPlacing;
  accuracy: number;
  accuracyDetail: string;
  knockouts: number;
  captures: number;
  highlight: string;
}

export function matchResultSummary(
  stats: PlayerStats,
  mode: MatchMode,
  won: boolean,
): MatchResultSummary {
  return {
    placing: matchPlacing(won),
    accuracy: accuracyPercent(stats),
    accuracyDetail: accuracyBreakdown(stats),
    knockouts: stats.knockouts,
    captures: stats.captures,
    highlight: matchHighlight(stats, mode, won),
  };
}
