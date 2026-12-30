import { metric } from "@vercel/functions";
import {
  type AnswerRecord,
  hashSlot,
  kvDel,
  kvGet,
  kvSet,
  OFFER_SLOTS,
  type OfferRecord,
  RELAY_SLOTS,
  type RelayHostPacket,
  type RelayPadPacket,
  type RoomRecord,
} from "@/lib/server/signalStore";

function randomDigits(len: number): string {
  let out = "";
  for (let i = 0; i < len; i++) {
    out += Math.floor(i === 0 ? 1 + Math.random() * 9 : Math.random() * 10);
  }
  return out;
}

function randomToken(): string {
  return (
    Math.random().toString(36).slice(2, 12) +
    Math.random().toString(36).slice(2, 12)
  );
}

export async function POST(request: Request) {
  const startedAt = performance.now();
  let actionTag = "unknown";

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const action = String(body.a || "");
    actionTag = action || "empty";
    const now = Date.now();

    // 1) Host heartbeat + fetch pending WebRTC SDP offers + fetch Relay packets
    if (action === "host") {
      let code = String(body.code || "").replace(/\D/g, "");
      let key = String(body.key || "");

      let room = code.length === 6 ? await kvGet<RoomRecord>(`room:${code}`) : null;
      if (!room || (room.key !== key && now - room.hostSeen < 25_000)) {
        // Allocate a fresh 6-digit room code
        for (let attempt = 0; attempt < 6; attempt++) {
          const candidate =
            attempt === 0 && code.length === 6 && !room ? code : randomDigits(6);
          const existing = await kvGet<RoomRecord>(`room:${candidate}`);
          if (!existing || now - existing.hostSeen >= 25_000) {
            code = candidate;
            key = key && key.length >= 8 ? key : randomToken();
            break;
          }
        }
      } else {
        key = room.key;
      }

      const updatedRoom: RoomRecord = { code, key, hostSeen: now };
      await kvSet(`room:${code}`, updatedRoom, 90);

      // Push outbound relay messages from host to relay pads if provided
      const hostOut = Array.isArray(body.relayOut)
        ? (body.relayOut as Array<{ cid: string; seq: number; events: unknown[] }>)
        : [];
      if (hostOut.length > 0) {
        await Promise.all(
          hostOut.slice(0, 10).map((pkt) =>
            kvSet<RelayHostPacket>(
              `rh:${code}:${String(pkt.cid).slice(0, 24)}`,
              { seq: Number(pkt.seq) || 0, ts: now, events: pkt.events.slice(0, 24) },
              45
            )
          )
        );
      }

      // Read all offer slots & relay pad slots in parallel (atomic per-slot keys)
      const [offerResults, relayResults] = await Promise.all([
        Promise.all(
          Array.from({ length: OFFER_SLOTS }, (_, s) =>
            kvGet<OfferRecord>(`offer:${code}:${s}`)
          )
        ),
        Promise.all(
          Array.from({ length: RELAY_SLOTS }, (_, s) =>
            kvGet<RelayPadPacket>(`rp:${code}:${s}`)
          )
        ),
      ]);

      const offers: OfferRecord[] = [];
      const clearPromises: Promise<void>[] = [];
      for (let s = 0; s < OFFER_SLOTS; s++) {
        const off = offerResults[s];
        if (off && now - off.ts < 25_000) {
          offers.push(off);
          clearPromises.push(kvDel(`offer:${code}:${s}`));
        }
      }

      const relayIn: RelayPadPacket[] = [];
      for (let s = 0; s < RELAY_SLOTS; s++) {
        const rp = relayResults[s];
        if (rp && now - rp.ts < 12_000) {
          relayIn.push(rp);
        }
      }

      if (clearPromises.length > 0) {
        await Promise.all(clearPromises);
      }

      metric("signal.requests", 1, { action: "host", outcome: "ok" });
      return Response.json(
        { code, key, offers, relayIn },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // 2) Host posts WebRTC SDP Answer for a specific phone offer pid
    if (action === "answer") {
      const code = String(body.code || "").replace(/\D/g, "");
      const key = String(body.key || "");
      const pid = String(body.pid || "").slice(0, 32);
      const sdp = String(body.sdp || "");

      const room = code.length === 6 ? await kvGet<RoomRecord>(`room:${code}`) : null;
      if (!room || room.key !== key || !pid || !sdp) {
        metric("signal.requests", 1, { action: "answer", outcome: "denied" });
        return Response.json({ ok: false }, { status: 403 });
      }

      await kvSet<AnswerRecord>(`ans:${code}:${pid}`, { sdp, ts: now }, 45);
      metric("signal.requests", 1, { action: "answer", outcome: "ok" });
      return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
    }

    // 3) Phone posts WebRTC SDP Offer
    if (action === "offer") {
      const code = String(body.code || "").replace(/\D/g, "");
      const sdp = String(body.sdp || "");
      const cid = String(body.cid || randomToken()).slice(0, 24);

      const room = code.length === 6 ? await kvGet<RoomRecord>(`room:${code}`) : null;
      if (!room || now - room.hostSeen > 30_000) {
        metric("signal.requests", 1, { action: "offer", outcome: "noroom" });
        return Response.json(
          { noroom: true },
          { headers: { "Cache-Control": "no-store" } }
        );
      }

      const pid = randomToken().slice(0, 16);
      const baseSlot = hashSlot(cid, OFFER_SLOTS);
      let chosenSlot = baseSlot;

      for (let probe = 0; probe < OFFER_SLOTS; probe++) {
        const slot = (baseSlot + probe) % OFFER_SLOTS;
        const existing = await kvGet<OfferRecord>(`offer:${code}:${slot}`);
        if (!existing || existing.cid === cid || now - existing.ts > 15_000) {
          chosenSlot = slot;
          break;
        }
      }

      await kvSet<OfferRecord>(
        `offer:${code}:${chosenSlot}`,
        { slot: chosenSlot, pid, cid, sdp, ts: now },
        35
      );

      metric("signal.requests", 1, { action: "offer", outcome: "ok" });
      return Response.json(
        { pid, slot: chosenSlot },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // 4) Phone polls for Host's WebRTC SDP Answer
    if (action === "wait") {
      const code = String(body.code || "").replace(/\D/g, "");
      const pid = String(body.pid || "").slice(0, 32);
      const ans =
        code.length === 6 && pid
          ? await kvGet<AnswerRecord>(`ans:${code}:${pid}`)
          : null;

      if (ans?.sdp) {
        await kvDel(`ans:${code}:${pid}`);
        metric("signal.requests", 1, { action: "wait", outcome: "answered" });
        return Response.json(
          { sdp: ans.sdp },
          { headers: { "Cache-Control": "no-store" } }
        );
      }

      return Response.json({}, { headers: { "Cache-Control": "no-store" } });
    }

    // 5) Symmetric-NAT Cloud Relay Fallback (4G/5G phone <-> Home Wi-Fi PC)
    if (action === "relay") {
      const code = String(body.code || "").replace(/\D/g, "");
      const cid = String(body.cid || "").slice(0, 24);
      const seq = Number(body.seq) || 0;
      const events = Array.isArray(body.events) ? body.events.slice(0, 24) : [];

      const room = code.length === 6 ? await kvGet<RoomRecord>(`room:${code}`) : null;
      if (!room || now - room.hostSeen > 30_000 || !cid) {
        metric("signal.requests", 1, { action: "relay", outcome: "noroom" });
        return Response.json(
          { noroom: true },
          { headers: { "Cache-Control": "no-store" } }
        );
      }

      const baseSlot = hashSlot(cid, RELAY_SLOTS);
      let slot = baseSlot;
      for (let probe = 0; probe < RELAY_SLOTS; probe++) {
        const candidate = (baseSlot + probe) % RELAY_SLOTS;
        const cur = await kvGet<RelayPadPacket>(`rp:${code}:${candidate}`);
        if (!cur || cur.cid === cid || now - cur.ts > 12_000) {
          slot = candidate;
          break;
        }
      }

      await kvSet<RelayPadPacket>(
        `rp:${code}:${slot}`,
        { slot, cid, seq, ts: now, events },
        20
      );

      const fromHost = await kvGet<RelayHostPacket>(`rh:${code}:${cid}`);
      return Response.json(
        { ok: true, slot, hostPacket: fromHost },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    return Response.json({ error: "invalid_action" }, { status: 400 });
  } catch (error) {
    console.error("[signal-api] error:", error);
    metric("signal.requests", 1, { action: actionTag, outcome: "error" });
    return Response.json({ error: "server_error" }, { status: 500 });
  } finally {
    metric("signal.duration_ms", Math.round(performance.now() - startedAt), {
      action: actionTag,
    });
  }
}
