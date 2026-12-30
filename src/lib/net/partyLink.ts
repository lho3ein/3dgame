"use client";

import type {
  PadCustomUI,
  PadModePayload,
  TransportKind,
} from "@/lib/types";

const MAX_PLAYERS = 10;

const ICE_SERVERS: RTCIceServer[] = [
  {
    urls: [
      "stun:stun.l.google.com:19302",
      "stun:stun1.l.google.com:19302",
      "stun:stun.cloudflare.com:3478",
    ],
  },
];

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function safeParse(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function callSignal(body: Record<string, unknown>) {
  const res = await fetch("/api/signal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  return (await res.json()) as Record<string, unknown>;
}

function waitIceGathered(pc: RTCPeerConnection, timeoutMs = 2200): Promise<void> {
  return new Promise((done) => {
    if (pc.iceGatheringState === "complete") {
      done();
      return;
    }
    const timer = setTimeout(done, timeoutMs);
    const check = () => {
      if (pc.iceGatheringState === "complete") {
        clearTimeout(timer);
        pc.removeEventListener("icegatheringstatechange", check);
        done();
      }
    };
    pc.addEventListener("icegatheringstatechange", check);
  });
}

export type HostEvent =
  | { t: "room"; code: string; key: string }
  | { t: "join"; id: number; name: string; cid: string; transport: TransportKind }
  | { t: "leave"; id: number }
  | {
      t: "in";
      id: number;
      x: number;
      y: number;
      a: number;
      b: number;
      na: number;
      nb: number;
    }
  | { t: "m"; id: number; k: string; x: number; y: number; v: string };

interface HostPeerSlot {
  id: number;
  cid: string;
  name: string;
  transport: TransportKind;
  seen: number;
  pc?: RTCPeerConnection;
  ch?: RTCDataChannel;
  lastRelaySeq?: number;
  relayOutQueue: unknown[];
  relayOutSeq: number;
}

export class HostLink {
  public code: string;
  public key: string;
  public onEvent?: (ev: HostEvent) => void;

  private slots: Array<HostPeerSlot | null> = new Array(MAX_PLAYERS).fill(null);
  private pendingPeers = new Set<{ pc: RTCPeerConnection; seen: number }>();
  private bc: BroadcastChannel | null = null;
  private stopped = false;
  private hbTimer: ReturnType<typeof setInterval> | null = null;

  constructor(initialCode = "", initialKey = "") {
    this.code = initialCode;
    this.key = initialKey;
    if (this.code.length === 6) {
      this.attachBroadcast(this.code);
    }

    this.hbTimer = setInterval(() => this.checkHeartbeats(), 2000);
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", () => this.destroy(), { once: true });
    }
    void this.pollLoop();
  }

  private emit(ev: HostEvent) {
    this.onEvent?.(ev);
  }

  private attachBroadcast(code: string) {
    if (typeof BroadcastChannel === "undefined") return;
    if (this.bc) {
      try {
        this.bc.close();
      } catch {
        // ignore
      }
    }
    const bc = new BroadcastChannel(`pp3d-room-${code}`);
    bc.onmessage = (ev) => {
      const m =
        typeof ev.data === "string"
          ? safeParse(ev.data)
          : (ev.data as Record<string, unknown>);
      if (!m || !m.cid) return;
      const cid = String(m.cid).slice(0, 24);
      if (m.t === "bc_ping") {
        bc.postMessage({ t: "bc_pong", code: this.code });
        return;
      }
      this.handleIncomingFromCid(cid, "local", m, (reply) => {
        bc.postMessage({ ...reply, targetCid: cid });
      });
    };
    this.bc = bc;
  }

  private checkHeartbeats() {
    const now = Date.now();
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const slot = this.slots[i];
      if (!slot) continue;
      const timeout = slot.transport === "relay" ? 12_000 : 8_500;
      if (now - slot.seen > timeout) {
        this.dropSlot(i);
      } else {
        this.sendToPlayer(i, { t: "hb" });
      }
    }
    for (const p of this.pendingPeers) {
      if (now - p.seen > 18_000) {
        try {
          p.pc.close();
        } catch {
          // ignore
        }
        this.pendingPeers.delete(p);
      }
    }
  }

  private async pollLoop() {
    let first = true;
    while (!this.stopped) {
      try {
        const relayOut = this.slots
          .filter((s): s is HostPeerSlot => !!s && s.transport === "relay")
          .map((s) => ({
            cid: s.cid,
            seq: s.relayOutSeq,
            events: s.relayOutQueue.slice(-16),
          }));

        const res = await callSignal({
          a: "host",
          code: this.code,
          key: this.key,
          relayOut,
        });

        const nextCode = String(res.code || "");
        const nextKey = String(res.key || "");
        if (nextCode.length === 6) {
          const changed = nextCode !== this.code;
          this.code = nextCode;
          this.key = nextKey;
          if (first || changed) {
            first = false;
            this.attachBroadcast(nextCode);
            this.emit({ t: "room", code: nextCode, key: nextKey });
          }

          const offers = Array.isArray(res.offers)
            ? (res.offers as Array<{ pid: string; cid: string; sdp: string }>)
            : [];
          for (const offer of offers) {
            void this.acceptWebRTCOffer(offer);
          }

          const relayIn = Array.isArray(res.relayIn)
            ? (res.relayIn as Array<{
                cid: string;
                seq: number;
                events: Array<Record<string, unknown>>;
              }>)
            : [];
          for (const pkt of relayIn) {
            this.processRelayPacket(pkt);
          }
        }
      } catch {
        // Transient network hiccup; retry smoothly
      }
      const hasRelayPlayers = this.slots.some((s) => s?.transport === "relay");
      await sleep(hasRelayPlayers ? 220 : 1200);
    }
  }

  private async acceptWebRTCOffer(offer: {
    pid: string;
    cid: string;
    sdp: string;
  }) {
    if (!offer.pid || !offer.sdp) return;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const pending = { pc, seen: Date.now() };
    this.pendingPeers.add(pending);

    let boundSlotId = -1;

    pc.onconnectionstatechange = () => {
      if (
        pc.connectionState === "failed" ||
        pc.connectionState === "closed" ||
        pc.connectionState === "disconnected"
      ) {
        this.pendingPeers.delete(pending);
        if (boundSlotId >= 0 && this.slots[boundSlotId]?.pc === pc) {
          this.dropSlot(boundSlotId);
        }
      }
    };

    pc.ondatachannel = (ev) => {
      const ch = ev.channel;
      this.pendingPeers.delete(pending);
      ch.onmessage = (msgEv) => {
        const m = safeParse(String(msgEv.data));
        if (!m) return;
        const cid = String(m.cid || offer.cid || "").slice(0, 24);
        boundSlotId = this.handleIncomingFromCid(
          cid,
          "webrtc",
          m,
          (reply) => {
            if (ch.readyState === "open") {
              try {
                ch.send(JSON.stringify(reply));
              } catch {
                // ignore
              }
            }
          },
          pc,
          ch
        );
      };
      ch.onclose = () => {
        if (boundSlotId >= 0 && this.slots[boundSlotId]?.ch === ch) {
          this.dropSlot(boundSlotId);
        }
      };
    };

    try {
      await pc.setRemoteDescription({ type: "offer", sdp: offer.sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitIceGathered(pc);
      if (pc.localDescription?.sdp) {
        await callSignal({
          a: "answer",
          code: this.code,
          key: this.key,
          pid: offer.pid,
          sdp: pc.localDescription.sdp,
        });
      }
    } catch {
      this.pendingPeers.delete(pending);
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
  }

  private processRelayPacket(pkt: {
    cid: string;
    seq: number;
    events: Array<Record<string, unknown>>;
  }) {
    if (!pkt.cid || !Array.isArray(pkt.events)) return;
    const existing = this.slots.find((s) => s?.cid === pkt.cid);
    if (existing && existing.transport !== "relay") {
      // Already upgraded to direct WebRTC or local BroadcastChannel
      return;
    }
    if (existing && typeof existing.lastRelaySeq === "number" && pkt.seq <= existing.lastRelaySeq) {
      existing.seen = Date.now();
      return;
    }
    for (const ev of pkt.events) {
      this.handleIncomingFromCid(pkt.cid, "relay", ev, (reply) => {
        const slot = this.slots.find((s) => s?.cid === pkt.cid);
        if (slot) {
          slot.relayOutSeq++;
          slot.relayOutQueue.push({ seq: slot.relayOutSeq, payload: reply });
          if (slot.relayOutQueue.length > 20) {
            slot.relayOutQueue.splice(0, slot.relayOutQueue.length - 20);
          }
        }
      });
    }
    const updated = this.slots.find((s) => s?.cid === pkt.cid);
    if (updated) {
      updated.lastRelaySeq = pkt.seq;
      updated.seen = Date.now();
    }
  }

  private handleIncomingFromCid(
    cid: string,
    transport: TransportKind,
    m: Record<string, unknown>,
    directReply: (reply: Record<string, unknown>) => void,
    pc?: RTCPeerConnection,
    ch?: RTCDataChannel
  ): number {
    let idx = this.slots.findIndex((s) => s?.cid === cid);

    if (m.t === "join") {
      const cleanName = String(m.name || "بازیکن").trim().slice(0, 14) || "بازیکن";
      if (idx < 0) {
        idx = this.slots.findIndex((s) => s === null);
      }
      if (idx < 0) {
        directReply({ t: "full" });
        return -1;
      }

      const prev = this.slots[idx];
      if (prev?.pc && prev.pc !== pc) {
        try {
          prev.pc.close();
        } catch {
          // ignore
        }
      }

      const slot: HostPeerSlot = {
        id: idx,
        cid,
        name: cleanName,
        transport,
        seen: Date.now(),
        pc,
        ch,
        relayOutQueue: prev?.relayOutQueue ?? [],
        relayOutSeq: prev?.relayOutSeq ?? 0,
      };
      this.slots[idx] = slot;
      directReply({ t: "welcome", id: idx, transport });
      this.emit({ t: "join", id: idx, name: cleanName, cid, transport });
      return idx;
    }

    if (idx < 0) return -1;
    const slot = this.slots[idx]!;
    slot.seen = Date.now();

    // Upgrade transport if WebRTC opens after relay
    if (transport === "webrtc" && slot.transport === "relay") {
      slot.transport = "webrtc";
      slot.pc = pc;
      slot.ch = ch;
    }

    if (m.t === "hb") {
      return idx;
    }

    if (m.t === "in") {
      this.emit({
        t: "in",
        id: idx,
        x: Math.max(-1, Math.min(1, Number(m.x) || 0)),
        y: Math.max(-1, Math.min(1, Number(m.y) || 0)),
        a: m.a ? 1 : 0,
        b: m.b ? 1 : 0,
        na: Number(m.na) || 0,
        nb: Number(m.nb) || 0,
      });
    } else if (m.t === "m") {
      this.emit({
        t: "m",
        id: idx,
        k: String(m.k || ""),
        x: Number(m.x) || 0,
        y: Number(m.y) || 0,
        v: String(m.v || "").slice(0, 1000),
      });
    }

    return idx;
  }

  private dropSlot(id: number) {
    const slot = this.slots[id];
    if (!slot) return;
    this.slots[id] = null;
    if (slot.pc) {
      try {
        slot.pc.close();
      } catch {
        // ignore
      }
    }
    this.emit({ t: "leave", id });
  }

  public sendToPlayer(id: number, payload: Record<string, unknown>) {
    const slot = this.slots[id];
    if (!slot) return;

    if (slot.transport === "local" && this.bc) {
      this.bc.postMessage({ ...payload, targetCid: slot.cid });
      return;
    }
    if (slot.transport === "webrtc" && slot.ch?.readyState === "open") {
      try {
        slot.ch.send(JSON.stringify(payload));
        return;
      } catch {
        // ignore
      }
    }
    if (slot.transport === "relay") {
      if (payload.t === "hb") return;
      slot.relayOutSeq++;
      slot.relayOutQueue.push({ seq: slot.relayOutSeq, payload });
      if (slot.relayOutQueue.length > 20) {
        slot.relayOutQueue.splice(0, slot.relayOutQueue.length - 20);
      }
    }
  }

  public broadcast(payload: Record<string, unknown>) {
    for (let i = 0; i < MAX_PLAYERS; i++) {
      if (this.slots[i]) this.sendToPlayer(i, payload);
    }
  }

  public sendMode(mode: PadModePayload, targetId?: number) {
    const msg = { t: "mode", ...mode };
    if (typeof targetId === "number") this.sendToPlayer(targetId, msg);
    else this.broadcast(msg);
  }

  public sendUI(ui: PadCustomUI | null, targetId?: number) {
    const msg = { t: "ui", ui };
    if (typeof targetId === "number") this.sendToPlayer(targetId, msg);
    else this.broadcast(msg);
  }

  public vibrate(id: number, ms = 45) {
    this.sendToPlayer(id, { t: "vib", ms });
  }

  public destroy() {
    this.stopped = true;
    if (this.hbTimer) clearInterval(this.hbTimer);
    for (let i = 0; i < MAX_PLAYERS; i++) {
      if (this.slots[i]?.pc) {
        try {
          this.slots[i]!.pc!.close();
        } catch {
          // ignore
        }
      }
    }
    for (const p of this.pendingPeers) {
      try {
        p.pc.close();
      } catch {
        // ignore
      }
    }
    if (this.bc) {
      try {
        this.bc.close();
      } catch {
        // ignore
      }
    }
  }
}

export class PadLink {
  public code: string;
  public cid: string;
  public transport: TransportKind = "webrtc";
  public readyState = 0;
  public onOpen?: (transport: TransportKind) => void;
  public onMessage?: (msg: Record<string, unknown>) => void;
  public onClose?: () => void;

  private pc: RTCPeerConnection | null = null;
  private ch: RTCDataChannel | null = null;
  private bc: BroadcastChannel | null = null;
  private closed = false;
  private seen = Date.now();
  private watchTimer: ReturnType<typeof setInterval> | null = null;
  private relayActive = false;
  private relayQueue: Record<string, unknown>[] = [];
  private relaySeq = 0;
  private lastHostRelaySeq = 0;

  constructor(code: string) {
    this.code = code.replace(/\D/g, "");
    this.cid = this.resolveCid();
    setTimeout(() => void this.connect(), 0);
  }

  private resolveCid(): string {
    try {
      const saved = sessionStorage.getItem("pp3d_cid");
      if (saved) return saved;
      const fresh =
        Math.random().toString(36).slice(2, 10) +
        Math.random().toString(36).slice(2, 10);
      sessionStorage.setItem("pp3d_cid", fresh);
      return fresh;
    } catch {
      return Math.random().toString(36).slice(2, 14);
    }
  }

  private async connect() {
    // 1. Try instant local BroadcastChannel first (same-browser multi-tab test!)
    if (typeof BroadcastChannel !== "undefined") {
      const bc = new BroadcastChannel(`pp3d-room-${this.code}`);
      let localFound = false;
      bc.onmessage = (ev) => {
        const m = ev.data as Record<string, unknown>;
        if (!m) return;
        if (m.t === "bc_pong" && m.code === this.code && !localFound) {
          localFound = true;
          this.transport = "local";
          this.readyState = 1;
          this.seen = Date.now();
          this.onOpen?.("local");
          return;
        }
        if (m.targetCid === this.cid) {
          this.seen = Date.now();
          this.onMessage?.(m);
        }
      };
      this.bc = bc;
      bc.postMessage({ t: "bc_ping", cid: this.cid });
      await sleep(110);
      if (localFound) {
        this.startWatchdog();
        return;
      }
      try {
        bc.close();
      } catch {
        // ignore
      }
      this.bc = null;
    }

    // 2. Primary P2P WebRTC DataChannel negotiation
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.pc = pc;
    const ch = pc.createDataChannel("pad", { ordered: true });
    this.ch = ch;

    ch.onopen = () => {
      if (this.closed) return;
      this.relayActive = false;
      this.transport = "webrtc";
      this.readyState = 1;
      this.seen = Date.now();
      this.startWatchdog();
      this.onOpen?.("webrtc");
    };

    ch.onmessage = (ev) => {
      const m = safeParse(String(ev.data));
      if (!m) return;
      this.seen = Date.now();
      this.onMessage?.(m);
    };

    ch.onclose = () => {
      if (!this.relayActive) this.close();
    };

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitIceGathered(pc);

      const res = await callSignal({
        a: "offer",
        code: this.code,
        cid: this.cid,
        sdp: pc.localDescription?.sdp || "",
      });

      if (res.noroom) {
        this.onMessage?.({ t: "noroom" });
        this.close();
        return;
      }

      const pid = String(res.pid || "");
      // Wait up to 4.5s for answer + P2P ICE open; if strict NAT blocks P2P, seamlessly start Cloud Relay!
      let answered = false;
      for (let i = 0; i < 6 && !this.closed && this.readyState !== 1; i++) {
        await sleep(750);
        if (!answered) {
          const ans = await callSignal({ a: "wait", code: this.code, pid });
          if (typeof ans.sdp === "string" && ans.sdp) {
            answered = true;
            await pc.setRemoteDescription({ type: "answer", sdp: ans.sdp });
          }
        }
      }

      if (!this.closed && this.readyState !== 1) {
        // Wait an extra 1.5s if answer arrived right at the end
        if (answered) await sleep(1500);
      }

      if (!this.closed && this.readyState !== 1) {
        // Seamless Symmetric-NAT Fallback (4G/5G <-> Home Wi-Fi)
        this.startRelayFallback();
      }
    } catch {
      if (!this.closed && this.readyState !== 1) {
        this.startRelayFallback();
      }
    }
  }

  private startWatchdog() {
    if (this.watchTimer) clearInterval(this.watchTimer);
    this.watchTimer = setInterval(() => {
      if (this.transport === "local" && this.bc) {
        this.bc.postMessage({ t: "hb", cid: this.cid });
      }
      if (Date.now() - this.seen > 11_000) {
        this.close();
      }
    }, 2500);
  }

  private startRelayFallback() {
    if (this.closed || this.relayActive || this.readyState === 1) return;
    this.relayActive = true;
    this.transport = "relay";
    this.readyState = 1;
    this.seen = Date.now();
    this.onOpen?.("relay");
    void this.relayLoop();
  }

  private async relayLoop() {
    while (!this.closed && this.relayActive) {
      try {
        const batch = this.relayQueue.splice(0, 16);
        if (batch.length === 0) {
          batch.push({ t: "hb", cid: this.cid });
        }
        this.relaySeq++;
        const res = await callSignal({
          a: "relay",
          code: this.code,
          cid: this.cid,
          seq: this.relaySeq,
          events: batch,
        });

        if (res.noroom) {
          this.onMessage?.({ t: "noroom" });
          this.close();
          return;
        }

        if (res.ok) {
          this.seen = Date.now();
          const hp = res.hostPacket as
            | {
                seq: number;
                events: Array<{ seq: number; payload: Record<string, unknown> }>;
              }
            | null
            | undefined;
          if (hp && Array.isArray(hp.events)) {
            for (const item of hp.events) {
              if (item.seq > this.lastHostRelaySeq) {
                this.lastHostRelaySeq = item.seq;
                this.onMessage?.(item.payload);
              }
            }
          }
        }
      } catch {
        // retry next tick
      }
      await sleep(110);
    }
  }

  public send(payload: Record<string, unknown>) {
    if (this.closed || this.readyState !== 1) return;
    const enriched: Record<string, unknown> = { ...payload, cid: this.cid };

    if (this.transport === "local" && this.bc) {
      this.bc.postMessage(enriched);
      return;
    }

    if (this.transport === "webrtc" && this.ch?.readyState === "open") {
      try {
        this.ch.send(JSON.stringify(enriched));
      } catch {
        // ignore
      }
      return;
    }

    if (this.transport === "relay") {
      // Coalesce continuous stick input frames so relay queue stays tiny and crisp
      if (
        enriched.t === "in" &&
        this.relayQueue.length > 0 &&
        this.relayQueue[this.relayQueue.length - 1].t === "in" &&
        this.relayQueue[this.relayQueue.length - 1].na === enriched.na &&
        this.relayQueue[this.relayQueue.length - 1].nb === enriched.nb
      ) {
        this.relayQueue[this.relayQueue.length - 1] = enriched;
      } else {
        this.relayQueue.push(enriched);
      }
    }
  }

  public close() {
    if (this.closed) return;
    this.closed = true;
    this.relayActive = false;
    this.readyState = 3;
    if (this.watchTimer) clearInterval(this.watchTimer);
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // ignore
      }
    }
    if (this.bc) {
      try {
        this.bc.close();
      } catch {
        // ignore
      }
    }
    this.onClose?.();
  }
}
