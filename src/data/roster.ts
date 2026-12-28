export type Party = "R" | "D";
export type Team = "red" | "blue";
export type ClassId = "hype" | "union" | "attack";

export interface CampaignClass {
  id: ClassId;
  name: string;
  line: string;
  stageNote: string;
}

export interface Politician {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  party: Party;
  team: Team;
  teamName: string;
  slogan: string;
  /** Flavor text only in M0. */
  trait: string;
  stageNote: string;
  defaultClass: ClassId;
  figure: {
    suit: "team" | "dark";
    hair: "sweep" | "crop" | "white" | "neat";
    accessory: "long-tie" | "sash" | "shades" | "mike";
    tieStyle: "long" | "short" | "striped";
  };
}

export const CAMPAIGN_CLASSES: readonly CampaignClass[] = [
  {
    id: "hype",
    name: "Hype Machine",
    line: "Runs on rallies and a playlist nobody can unhear.",
    stageNote: "Crowd-pleaser. Flavor pick only in M0.",
  },
  {
    id: "union",
    name: "Union Boss",
    line: "Knows every back room and every diner booth.",
    stageNote: "Backroom organizer. Flavor pick only in M0.",
  },
  {
    id: "attack",
    name: "Attack Dog",
    line: "Never lets a talking point go unanswered.",
    stageNote: "Relentless closer. Flavor pick only in M0.",
  },
];

export const POLITICIANS: readonly Politician[] = [
  {
    id: "ronald-grump",
    firstName: "Ronald",
    lastName: "Grump",
    name: "Ronald Grump",
    party: "R",
    team: "red",
    teamName: "Republican",
    slogan: "The Rally King",
    trait: "Longest tie on the ballot. Never seen without a rally crowd.",
    stageNote: "Polls well wherever there is a microphone.",
    defaultClass: "hype",
    figure: {
      suit: "team",
      hair: "sweep",
      accessory: "long-tie",
      tieStyle: "long",
    },
  },
  {
    id: "george-shrub",
    firstName: "George",
    lastName: "Shrub",
    name: "George Shrub",
    party: "R",
    team: "red",
    teamName: "Republican",
    slogan: "Mission Accomplished",
    trait: "Brings a banner to every event, including lunch.",
    stageNote: "Keeps a flight suit pressed at all times.",
    defaultClass: "attack",
    figure: {
      suit: "team",
      hair: "crop",
      accessory: "sash",
      tieStyle: "short",
    },
  },
  {
    id: "joel-byden",
    firstName: "Joel",
    lastName: "Byden",
    name: "Joel Byden",
    party: "D",
    team: "blue",
    teamName: "Democrat",
    slogan: "Amtrak Joel",
    trait: "Knows the timetable by heart. Scandalized by a quiet platform.",
    stageNote: "Would like to thank the conductor personally.",
    defaultClass: "union",
    figure: {
      suit: "team",
      hair: "white",
      accessory: "shades",
      tieStyle: "short",
    },
  },
  {
    id: "barry-obama",
    firstName: "Barry",
    lastName: "O'Bama",
    name: "Barry O'Bama",
    party: "D",
    team: "blue",
    teamName: "Democrat",
    slogan: "The Orator",
    trait: "Can turn a grocery list into a standing ovation.",
    stageNote: "Pauses for applause before the question arrives.",
    defaultClass: "hype",
    figure: {
      suit: "team",
      hair: "neat",
      accessory: "mike",
      tieStyle: "short",
    },
  },
];

export const DEFAULT_POLITICIAN_ID = "ronald-grump";

export function getPolitician(id: string): Politician {
  return POLITICIANS.find((p) => p.id === id) ?? POLITICIANS[0];
}

export function getCampaignClass(id: ClassId): CampaignClass {
  return CAMPAIGN_CLASSES.find((c) => c.id === id) ?? CAMPAIGN_CLASSES[0];
}

export function scattergunNameFor(team: Team): string {
  return team === "red" ? "Red Wave Scattergun" : "Blue Wave Scattergun";
}

export function teamColorFor(team: Team): string {
  return team === "red" ? "#b3232a" : "#1d4e9e";
}

/** Run 2.0: the rival candidate each president faces in the 1v1 match (opposing party). */
const RIVALS: Record<string, string> = {
  "ronald-grump": "barry-obama",
  "george-shrub": "joel-byden",
  "joel-byden": "george-shrub",
  "barry-obama": "ronald-grump",
};

export function opponentFor(politician: Politician): Politician {
  const rivalId = RIVALS[politician.id];
  const rival = rivalId ? POLITICIANS.find((p) => p.id === rivalId) : undefined;
  if (rival) return rival;
  return POLITICIANS.find((p) => p.team !== politician.team) ?? POLITICIANS[0];
}
