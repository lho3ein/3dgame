export type TransportKind = "local" | "webrtc" | "relay";

export type GameCategoryKey =
  | "car"
  | "action"
  | "sport"
  | "survival"
  | "skill"
  | "team";

export interface GameCategory {
  key: GameCategoryKey;
  emoji: string;
  label: string;
}

export interface GameControlSpec {
  stick: string;
  aLabel: string;
  bLabel: string;
  aDesc: string;
  bDesc: string;
}

export interface Game3DMeta {
  id: number;
  slug: string;
  name: string;
  enName: string;
  emoji: string;
  tagline: string;
  desc: string;
  story: string;
  cats: GameCategoryKey[];
  minPlayers: number;
  maxPlayers: number;
  supportsBots: boolean;
  durationSec: number;
  accent: string;
  accentSecondary: string;
  controls: GameControlSpec;
  featured?: boolean;
}

export interface PadExtraButton {
  id: string;
  label: string;
  color?: string;
  disabled?: boolean;
}

export interface PadCustomUI {
  text?: string;
  big?: string;
  wide?: boolean;
  offA?: boolean;
  offB?: boolean;
  buttons?: PadExtraButton[];
}

export interface PadModePayload {
  lobby: boolean;
  gameName?: string;
  a?: string;
  b?: string;
  hint?: string;
}

export interface PlayerInputState {
  x: number; // -1..1 (left..right)
  y: number; // -1..1 (up..down in screen space; -1 = forward/up, +1 = backward/down)
  a: boolean;
  b: boolean;
  na: number; // press counter for rising-edge triggers
  nb: number;
  extra: Record<string, boolean>;
}

export interface ConnectedPlayer {
  id: number; // 0..9
  cid: string;
  name: string;
  color: string;
  isAdmin: boolean;
  isBot?: boolean;
  transport: TransportKind;
  connectedAt: number;
  score: number;
}

export const PLAYER_COLORS = [
  "#ef4444", // P1 Coral Red
  "#3b82f6", // P2 Cobalt Blue
  "#10b981", // P3 Emerald
  "#f59e0b", // P4 Amber Gold
  "#06b6d4", // P5 Cyan
  "#ec4899", // P6 Rose
  "#84cc16", // P7 Lime
  "#f97316", // P8 Orange
  "#38bdf8", // P9 Sky
  "#e2e8f0", // P10 Titanium
] as const;

export const BOT_NAMES = [
  "ربات نیترو",
  "ربات توربو",
  "ربات سایبر",
  "ربات تایتان",
  "ربات شهاب",
  "ربات ولت",
  "ربات کولاک",
  "ربات آذرخش",
] as const;
