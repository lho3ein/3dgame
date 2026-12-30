import { getCache } from "@vercel/functions";
import type { PadModePayload } from "@/lib/types";

/**
 * Authoritative Regional KV Store for WebRTC Signaling & Lossless Cloud Relay:
 * - In Vercel Production (`fra1`): uses `@vercel/functions` `getCache` as the single
 *   regional source of truth across all Fluid Compute instances (never returning
 *   stale local `memStore` entries after another instance calls `kvDel`).
 * - In local `next dev` (where Runtime Cache is absent): seamlessly falls back to `memStore`.
 */

interface MemEntry {
  value: unknown;
  expiresAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __PP3D_SIGNAL_MEM__: Map<string, MemEntry> | undefined;
}

const memStore: Map<string, MemEntry> =
  globalThis.__PP3D_SIGNAL_MEM__ ??
  (globalThis.__PP3D_SIGNAL_MEM__ = new Map<string, MemEntry>());

function pruneMem() {
  const now = Date.now();
  if (memStore.size < 256) return;
  for (const [k, v] of memStore) {
    if (v.expiresAt <= now) memStore.delete(k);
  }
}

function runtimeCache() {
  try {
    return getCache({ namespace: "pp3d" });
  } catch {
    return null;
  }
}

export async function kvSet<T>(key: string, value: T, ttlSec = 90): Promise<void> {
  pruneMem();
  const cache = runtimeCache();
  if (cache) {
    try {
      await cache.set(key, value, { ttl: ttlSec, name: "pp3d-signal" });
      memStore.set(key, { value, expiresAt: Date.now() + ttlSec * 1000 });
      return;
    } catch {
      // Fall through to local memory in dev environment
    }
  }
  memStore.set(key, {
    value,
    expiresAt: Date.now() + ttlSec * 1000,
  });
}

export async function kvGet<T>(key: string): Promise<T | null> {
  const now = Date.now();
  const cache = runtimeCache();
  if (cache) {
    try {
      const remote = (await cache.get(key)) as T | null;
      if (remote !== null && remote !== undefined) {
        return remote;
      }
      // Authoritative miss in regional Runtime Cache -> purge any stale local copy!
      memStore.delete(key);
      return null;
    } catch {
      // Runtime Cache unavailable (local dev) -> fall back to memStore
    }
  }
  const local = memStore.get(key);
  if (local && local.expiresAt > now) {
    return local.value as T;
  }
  if (local) memStore.delete(key);
  return null;
}

export async function kvDel(key: string): Promise<void> {
  memStore.delete(key);
  const cache = runtimeCache();
  if (cache) {
    try {
      await cache.delete(key);
    } catch {
      // Ignore in local dev
    }
  }
}

export interface RoomRecord {
  code: string;
  key: string;
  hostSeen: number;
}

export interface OfferRecord {
  slot: number;
  pid: string;
  cid: string;
  sdp: string;
  ts: number;
}

export interface AnswerRecord {
  sdp: string;
  ts: number;
}

/**
 * Lossless idempotent state mailbox for 4G/Symmetric-NAT Cloud Relay Pads.
 * Preserves `join` identity, latest analog stick + monotonic press counters,
 * and a rolling ring buffer of discrete admin commands so heartbeats never overwrite events.
 */
export interface RelayInputFrame {
  seq: number;
  x: number;
  y: number;
  a: number;
  b: number;
  na: number;
  nb: number;
}

export interface RelayPadMailbox {
  slot: number;
  cid: string;
  ts: number;
  join: { name: string } | null;
  inputs: RelayInputFrame[];
  commands: Array<{ seq: number; ev: Record<string, unknown> }>;
}

export interface RelayHostMailbox {
  ts: number;
  welcome: { id: number; admin: boolean; rejected?: "full" } | null;
  mode: PadModePayload | null;
  vibs: Array<{ seq: number; ms: number }>;
}

export const OFFER_SLOTS = 24;
export const RELAY_SLOTS = 20;

export function hashSlot(seed: string, mod: number): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % mod;
}
