import { getCache } from "@vercel/functions";

/**
 * Dual-tier ephemeral signaling & relay KV store:
 * - Tier 1: In-process memory inside warm Vercel Fluid Compute instances (<0.1ms)
 * - Tier 2: Vercel Regional Runtime Cache (`getCache`) shared across all instances in `fra1`
 *
 * Uses slot-sharded keys (0..11) for incoming phone offers and relay mailboxes so
 * concurrent QR scans never overwrite each other (zero read-modify-write races).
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
  memStore.set(key, {
    value,
    expiresAt: Date.now() + ttlSec * 1000,
  });
  const cache = runtimeCache();
  if (cache) {
    try {
      await cache.set(key, value, { ttl: ttlSec, name: "pp3d-signal" });
    } catch {
      // No-op in local dev where Vercel Runtime Cache is absent
    }
  }
}

export async function kvGet<T>(key: string): Promise<T | null> {
  const now = Date.now();
  const local = memStore.get(key);
  const cache = runtimeCache();
  if (cache) {
    try {
      const remote = (await cache.get(key)) as T | null;
      if (remote !== null && remote !== undefined) {
        memStore.set(key, { value: remote, expiresAt: now + 60_000 });
        return remote;
      }
    } catch {
      // Fallback to local memory
    }
  }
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

export interface RelayJoinRecord {
  slot: number;
  cid: string;
  name: string;
  ts: number;
}

export interface RelayPadPacket {
  slot: number;
  cid: string;
  seq: number;
  ts: number;
  events: unknown[];
}

export interface RelayHostPacket {
  seq: number;
  ts: number;
  events: unknown[];
}

export const OFFER_SLOTS = 12;
export const RELAY_SLOTS = 10;

export function hashSlot(seed: string, mod: number): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % mod;
}
