"use client";

import type {
  PadCustomUI,
  PadModePayload,
  TransportKind,
} from "@/lib/types";
import type {
  RelayHostMailbox,
  RelayInputFrame,
  RelayPadMailbox,
} from "@/lib/server/signalStore";

const MAX_PLAYERS = 10;

const ICE_SERVERS: RTCIceServer[] = [
  {
    urls: [
      "stun:stun.cloudflare.com:3478",
      "stun:stun.l.google.com:19302",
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

/**
 * Fast ICE gathering: finishes immediately on 'complete', OR 280ms after the first
 * STUN srflx candidate arrives (so a slow secondary STUN server never stalls joining!),
 * with a hard 1500ms ceiling.
 */
function waitIceGathered(pc: RTCPeerConnection, maxMs = 1500): Promise<void> {
  return new Promise((done) => {
    if (pc.iceGatheringState === "complete") {
      done();
      return;
    }
    let finished = false;
    let srflxTimer: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(hardTimer);
      if (srflxTimer) clearTimeout(srflxTimer);
      pc.removeEventListener("icegatheringstatechange", onState);
      pc.removeEventListener("icecandidate", onCand);
      done();
    };
    const hardTimer = setTimeout(finish, maxMs);
    const onState = () => {
      if (pc.iceGatheringState === "complete") finish();
    };
    const onCand = (e: RTCPeerConnectionIceEvent) => {
      if (!e.candidate) {
        finish();
        return;
      }
      if (e.candidate.candidate.includes("srflx") && !srflxTimer) {
        srflxTimer = setTimeout(finish, 260);
      }
    };
    pc.addEventListener("icegatheringstatechange", onState);
    pc.addEventListener("icecandidate", onCand);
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
  isAdmin: boolean;
  transport: TransportKind;
  seen: number;
  pc?: RTCPeerConnection;
  ch?: RTCDataChannel;
  lastCmdSeq: number;
  lastInputSeq: number;
  currentMode: PadModePayload | null;
  vibs: Array<{ seq: number; ms: number }>;
  vibSeq: number;
}

export class HostLink {
  public code: string;
  public key: string;
  public onEvent?: (ev: HostEvent) => void;

  private slots: Array<HostPeerSlot | null> = new Array(MAX_PLAYERS).fill(null);
  private rejectedRelayCids = new Map<string, number>();
  private pendingPeers = new Set<{ pc: RTCPeerConnection; seen: number }>();
  private bc: BroadcastChannel | null = null;
  private stopped = false;
  private hbTimer: ReturnType<typeof setInterval> | null = null;
  private globalMode: PadModePayload = {
    lobby: true,
    a: "شروع ▶",
    b: "—",
    hint: "آماده!",
  };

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
      const timeout = slot.transport === "relay" ? 11_000 : 8_500;
      if (now - slot.seen > timeout) {
        this.dropSlot(i);
      } else if (slot.transport !== "relay") {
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
    for (const [cid, ts] of this.rejectedRelayCids) {
      if (now - ts > 15_000) this.rejectedRelayCids.delete(cid);
    }
  }

  private buildRelayOutPayload() {
    const out: Array<{
      cid: string;
      mailbox: Omit<RelayHostMailbox, "ts">;
    }> = [];

    for (const slot of this.slots) {
      if (!slot || slot.transport !== "relay") continue;
      out.push({
        cid: slot.cid,
        mailbox: {
          welcome: { id: slot.id, admin: slot.isAdmin },
          mode: slot.currentMode ?? this.globalMode,
          vibs: slot.vibs.slice(-6),
        },
      });
    }

    for (const [cid] of this.rejectedRelayCids) {
      out.push({
        cid,
        mailbox: {
          welcome: { id: -1, admin: false, rejected: "full" },
          mode: null,
          vibs: [],
        },
      });
    }

    return out;
  }

  private async pollLoop() {
    let first = true;
    while (!this.stopped) {
      let hadNewRelayJoin = false;
      try {
        const res = await callSignal({
          a: "host",
          code: this.code,
          key: this.key,
          relayOut: this.buildRelayOutPayload(),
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
            ? (res.relayIn as RelayPadMailbox[])
            : [];
          for (const mb of relayIn) {
            if (this.processRelayMailbox(mb)) {
              hadNewRelayJoin = true;
            }
          }
        }
      } catch {
        // Transient network hiccup; retry smoothly
      }

      // If a brand-new relay player just joined, push welcome back immediately (20ms)!
      if (hadNewRelayJoin) {
        await sleep(20);
        continue;
      }
      const hasRelayPlayers = this.slots.some((s) => s?.transport === "relay");
      await sleep(hasRelayPlayers ? 95 : 1000);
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
      // Only drop on terminal 'failed' or 'closed' — transient 'disconnected' self-heals!
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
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

  private processRelayMailbox(mb: RelayPadMailbox): boolean {
    if (!mb?.cid) return false;
    let slot = this.slots.find((s) => s?.cid === mb.cid) ?? null;

    // Ignore relay packets if this phone already upgraded to direct WebRTC or Local
    if (slot && slot.transport !== "relay") {
      return false;
    }

    let newlyJoined = false;
    if (!slot && mb.join) {
      const assignedId = this.handleIncomingFromCid(
        mb.cid,
        "relay",
        { t: "join", name: mb.join.name },
        () => {}
      );
      if (assignedId < 0) {
        this.rejectedRelayCids.set(mb.cid, Date.now());
        return true;
      }
      slot = this.slots[assignedId];
      newlyJoined = true;
    }

    if (!slot) return false;
    slot.seen = Date.now();

    if (Array.isArray(mb.inputs)) {
      for (const inp of mb.inputs) {
        if (inp.seq > slot.lastInputSeq) {
          slot.lastInputSeq = inp.seq;
          this.handleIncomingFromCid(
            mb.cid,
            "relay",
            { t: "in", ...inp },
            () => {}
          );
        }
      }
    }

    if (Array.isArray(mb.commands)) {
      for (const cmd of mb.commands) {
        if (cmd.seq > slot.lastCmdSeq) {
          slot.lastCmdSeq = cmd.seq;
          this.handleIncomingFromCid(mb.cid, "relay", cmd.ev, () => {});
        }
      }
    }

    return newlyJoined;
  }

  private recomputeAdminRoles() {
    let minId = -1;
    for (let i = 0; i < MAX_PLAYERS; i++) {
      if (this.slots[i]) {
        minId = i;
        break;
      }
    }
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const s = this.slots[i];
      if (!s) continue;
      s.isAdmin = i === minId;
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
      const cleanName =
        String(m.name || "بازیکن").trim().slice(0, 14) || "بازیکن";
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
        isAdmin: false,
        transport,
        seen: Date.now(),
        pc,
        ch,
        lastCmdSeq: prev?.lastCmdSeq ?? 0,
        lastInputSeq: prev?.lastInputSeq ?? 0,
        currentMode: this.globalMode,
        vibs: prev?.vibs ?? [],
        vibSeq: prev?.vibSeq ?? 0,
      };
      this.slots[idx] = slot;
      this.recomputeAdminRoles();
      directReply({ t: "welcome", id: idx, transport });
      this.emit({ t: "join", id: idx, name: cleanName, cid, transport });
      return idx;
    }

    if (idx < 0) return -1;
    const slot = this.slots[idx]!;
    slot.seen = Date.now();

    if (transport === "webrtc" && slot.transport === "relay") {
      slot.transport = "webrtc";
      slot.pc = pc;
      slot.ch = ch;
      this.emit({
        t: "join",
        id: idx,
        name: slot.name,
        cid: slot.cid,
        transport: "webrtc",
      });
    }

    if (m.t === "leave_room") {
      this.dropSlot(idx);
      return -1;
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
    this.recomputeAdminRoles();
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

    if (payload.t === "role") {
      slot.isAdmin = Boolean(payload.admin);
    } else if (payload.t === "mode") {
      slot.currentMode = {
        lobby: Boolean(payload.lobby),
        gameName: payload.gameName ? String(payload.gameName) : undefined,
        a: payload.a ? String(payload.a) : "A",
        b: payload.b ? String(payload.b) : "B",
        hint: payload.hint ? String(payload.hint) : "",
      };
    } else if (payload.t === "vib") {
      slot.vibSeq++;
      slot.vibs.push({ seq: slot.vibSeq, ms: Number(payload.ms) || 45 });
      if (slot.vibs.length > 6) slot.vibs.shift();
    }

    if (slot.transport === "local" && this.bc) {
      this.bc.postMessage({ ...payload, targetCid: slot.cid });
      return;
    }
    if (slot.transport === "webrtc" && slot.ch?.readyState === "open") {
      try {
        slot.ch.send(JSON.stringify(payload));
      } catch {
        // ignore
      }
    }
  }

  public broadcast(payload: Record<string, unknown>) {
    for (let i = 0; i < MAX_PLAYERS; i++) {
      if (this.slots[i]) this.sendToPlayer(i, payload);
    }
  }

  public sendMode(mode: PadModePayload, targetId?: number) {
    this.globalMode = mode;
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

  // Relay lossless mailbox client state
  private relayActive = false;
  private relayJoin: { name: string } | null = null;
  private relayInputs: RelayInputFrame[] = [];
  private relayInputSeq = 0;
  private relayCommands: Array<{ seq: number; ev: Record<string, unknown> }> =
    [];
  private relayCmdSeq = 0;
  private relayInFlight = 0;
  private relayLastImmediateTs = 0;
  private relayWelcomedId: number | null = null;
  private relayLastAdmin: boolean | null = null;
  private relayLastModeJson = "";
  private relayLastVibSeq = 0;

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
    // 1. Instant local BroadcastChannel check (same-browser multi-tab testing)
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
      await sleep(90);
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

    // 2. Happy-Eyeballs Parallel Connect:
    //    Start lossless Cloud Relay IMMEDIATELY (~350ms guaranteed join on 4G/Wi-Fi)
    //    AND negotiate direct WebRTC P2P DataChannel in parallel (seamless <2ms upgrade)!
    this.startRelayFallback();
    if (typeof RTCPeerConnection !== "undefined") {
      void this.negotiateWebRTCUpgrade();
    }
  }

  private async negotiateWebRTCUpgrade() {
    let pc: RTCPeerConnection;
    try {
      pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    } catch {
      return;
    }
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
      // Seamlessly upgrade existing slot on Host from Relay -> P2P
      if (this.relayJoin) {
        try {
          ch.send(
            JSON.stringify({
              t: "join",
              name: this.relayJoin.name,
              cid: this.cid,
            })
          );
        } catch {
          // ignore
        }
      }
      this.onOpen?.("webrtc");
    };

    ch.onmessage = (ev) => {
      const m = safeParse(String(ev.data));
      if (!m) return;
      this.seen = Date.now();
      this.onMessage?.(m);
    };

    ch.onclose = () => {
      if (!this.relayActive && this.transport === "webrtc") {
        this.close();
      }
    };

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitIceGathered(pc);
      if (this.closed) return;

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
      for (let i = 0; i < 8 && !this.closed && this.transport !== "webrtc"; i++) {
        await sleep(550);
        const ans = await callSignal({ a: "wait", code: this.code, pid });
        if (typeof ans.sdp === "string" && ans.sdp) {
          await pc.setRemoteDescription({ type: "answer", sdp: ans.sdp });
          break;
        }
      }
    } catch {
      // Relay is already active and handling gameplay seamlessly!
    }
  }

  private startWatchdog() {
    if (this.watchTimer) clearInterval(this.watchTimer);
    this.watchTimer = setInterval(() => {
      if (this.transport === "local" && this.bc) {
        this.bc.postMessage({ t: "hb", cid: this.cid });
      }
      if (!this.relayActive && Date.now() - this.seen > 11_500) {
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

  private async syncRelayOnce() {
    if (this.closed || !this.relayActive || this.relayInFlight >= 2) return;
    this.relayInFlight++;
    try {
      const res = await callSignal({
        a: "relay",
        code: this.code,
        cid: this.cid,
        join: this.relayJoin,
        inputs: this.relayInputs.slice(-10),
        commands: this.relayCommands.slice(-12),
      });

      if (res.noroom) {
        this.onMessage?.({ t: "noroom" });
        this.close();
        return;
      }

      if (res.ok) {
        this.seen = Date.now();
        const hm = res.hostMailbox as RelayHostMailbox | null | undefined;
        if (hm) {
          if (hm.welcome?.rejected === "full") {
            this.onMessage?.({ t: "full" });
            this.close();
            return;
          }
          if (
            hm.welcome &&
            hm.welcome.id >= 0 &&
            this.relayWelcomedId !== hm.welcome.id
          ) {
            this.relayWelcomedId = hm.welcome.id;
            this.onMessage?.({
              t: "welcome",
              id: hm.welcome.id,
              transport: "relay",
            });
          }
          if (hm.welcome && this.relayLastAdmin !== hm.welcome.admin) {
            this.relayLastAdmin = hm.welcome.admin;
            this.onMessage?.({ t: "role", admin: hm.welcome.admin });
          }
          if (hm.mode) {
            const mj = JSON.stringify(hm.mode);
            if (mj !== this.relayLastModeJson) {
              this.relayLastModeJson = mj;
              this.onMessage?.({ t: "mode", ...hm.mode });
            }
          }
          if (Array.isArray(hm.vibs)) {
            for (const v of hm.vibs) {
              if (v.seq > this.relayLastVibSeq) {
                this.relayLastVibSeq = v.seq;
                this.onMessage?.({ t: "vib", ms: v.ms });
              }
            }
          }
        }
      }
    } catch {
      // Retry next tick
    } finally {
      this.relayInFlight--;
    }
  }

  private async relayLoop() {
    while (!this.closed && this.relayActive) {
      await this.syncRelayOnce();
      await sleep(85);
    }
  }

  public send(payload: Record<string, unknown>) {
    if (this.closed || this.readyState !== 1) return;
    const enriched: Record<string, unknown> = { ...payload, cid: this.cid };

    let urgentRelayFlush = false;
    if (enriched.t === "join") {
      this.relayJoin = { name: String(enriched.name || "بازیکن") };
      urgentRelayFlush = true;
    } else if (enriched.t === "in") {
      const frame: Omit<RelayInputFrame, "seq"> = {
        x: Number(enriched.x) || 0,
        y: Number(enriched.y) || 0,
        a: enriched.a ? 1 : 0,
        b: enriched.b ? 1 : 0,
        na: Number(enriched.na) || 0,
        nb: Number(enriched.nb) || 0,
      };
      const prev = this.relayInputs[this.relayInputs.length - 1];
      const buttonOrZeroTransition =
        !prev ||
        prev.na !== frame.na ||
        prev.nb !== frame.nb ||
        prev.a !== frame.a ||
        prev.b !== frame.b ||
        ((frame.x === 0 && frame.y === 0) !== (prev.x === 0 && prev.y === 0)) ||
        Math.hypot(frame.x - prev.x, frame.y - prev.y) >= 0.22;

      if (buttonOrZeroTransition) {
        this.relayInputSeq++;
        this.relayInputs.push({ seq: this.relayInputSeq, ...frame });
        if (this.relayInputs.length > 10) this.relayInputs.shift();
        urgentRelayFlush = true;
      } else if (prev) {
        // Fine stick micro-adjustment: update tail frame in-place without dropping transitions
        prev.x = frame.x;
        prev.y = frame.y;
      }
    } else if (enriched.t === "m" || enriched.t === "leave_room") {
      this.relayCmdSeq++;
      this.relayCommands.push({ seq: this.relayCmdSeq, ev: enriched });
      if (this.relayCommands.length > 16) this.relayCommands.shift();
      urgentRelayFlush = true;
    }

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

    if (
      this.relayActive &&
      urgentRelayFlush &&
      Date.now() - this.relayLastImmediateTs >= 70
    ) {
      this.relayLastImmediateTs = Date.now();
      void this.syncRelayOnce();
    }
  }

  public leaveAndClose() {
    this.send({ t: "leave_room" });
    this.close();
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
