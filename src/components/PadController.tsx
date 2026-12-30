"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import jsQR from "jsqr";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Gamepad2,
  Maximize2,
  MousePointer,
  Power,
  X,
} from "lucide-react";
import { PadLink } from "@/lib/net/partyLink";
import { PLAYER_COLORS, type TransportKind } from "@/lib/types";

function normalizeRoomDigits(raw: string): string {
  return raw
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/\D/g, "")
    .slice(0, 6);
}

export function PadController() {
  const searchParams = useSearchParams();
  const queryRoom = normalizeRoomDigits(searchParams.get("room") || "");

  const [joined, setJoined] = useState(false);
  const [roomInput, setRoomInput] = useState(queryRoom);
  const [nameInput, setNameInput] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanError, setScanError] = useState("");

  const [connected, setConnected] = useState(false);
  const [transport, setTransport] = useState<TransportKind>("webrtc");
  const [playerColor, setPlayerColor] = useState<string>("#3b82f6");
  const [isAdmin, setIsAdmin] = useState(false);
  const [inLobby, setInLobby] = useState(true);
  const [hint, setHint] = useState("در حال اتصال به کنسول...");
  const [labelA, setLabelA] = useState("A");
  const [labelB, setLabelB] = useState("B");
  const [mouseMode, setMouseMode] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const [pressedA, setPressedA] = useState(false);
  const [pressedB, setPressedB] = useState(false);

  const linkRef = useRef<PadLink | null>(null);
  const stopReconnectRef = useRef(false);
  const stateRef = useRef({ x: 0, y: 0, a: 0, b: 0, na: 0, nb: 0 });
  const lastSentRef = useRef({ json: "", ts: 0 });

  const zoneRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (queryRoom.length === 6) {
      setRoomInput(queryRoom);
    }
  }, [queryRoom]);

  useEffect(() => {
    try {
      const savedName = localStorage.getItem("pp3d_name") || "";
      if (savedName) setNameInput(savedName);
    } catch {
      // ignore
    }
  }, []);

  const flushInput = useCallback((force: boolean) => {
    const link = linkRef.current;
    if (!link || link.readyState !== 1) return;
    const st = stateRef.current;
    const json = JSON.stringify(st);
    const now = Date.now();
    if (
      force ||
      (json !== lastSentRef.current.json && now - lastSentRef.current.ts >= 16) ||
      now - lastSentRef.current.ts > 250
    ) {
      link.send({ t: "in", ...st });
      lastSentRef.current = { json, ts: now };
    }
  }, []);

  useEffect(() => {
    if (!joined) return;
    const timer = setInterval(() => flushInput(false), 33);
    return () => clearInterval(timer);
  }, [joined, flushInput]);

  const leaveRoomToJoinScreen = useCallback((errorMessage = "") => {
    stopReconnectRef.current = true;
    if (linkRef.current) {
      linkRef.current.onClose = undefined;
      linkRef.current.leaveAndClose();
      linkRef.current = null;
    }
    stateRef.current = { x: 0, y: 0, a: 0, b: 0, na: 0, nb: 0 };
    setConnected(false);
    setMouseMode(false);
    setJoined(false);
    if (errorMessage) setScanError(errorMessage);
  }, []);

  const connectToRoom = useCallback(
    (room: string, playerName: string) => {
      if (linkRef.current) {
        linkRef.current.onClose = undefined;
        linkRef.current.close();
      }
      stopReconnectRef.current = false;
      setHint("در حال اتصال به کنسول...");

      const link = new PadLink(room);
      linkRef.current = link;

      link.onOpen = (tr) => {
        setConnected(true);
        setTransport(tr);
        link.send({ t: "join", name: playerName });
      };

      link.onMessage = (m) => {
        if (m.t === "welcome") {
          const id = Number(m.id) || 0;
          setPlayerColor(PLAYER_COLORS[id % PLAYER_COLORS.length]);
          if (m.transport) setTransport(m.transport as TransportKind);
          setHint("دسته متصل و آماده است!");
        } else if (m.t === "role") {
          const adm = Boolean(m.admin);
          setIsAdmin(adm);
          if (!adm) setMouseMode(false);
        } else if (m.t === "mode") {
          const lb = Boolean(m.lobby);
          setInLobby(lb);
          if (!lb) setMouseMode(false);
          setLabelA(String(m.a || "A"));
          setLabelB(String(m.b || "B"));
          setHint(String(m.hint || ""));
        } else if (m.t === "vib") {
          try {
            navigator.vibrate?.(Number(m.ms) || 45);
          } catch {
            // ignore
          }
        } else if (m.t === "noroom") {
          leaveRoomToJoinScreen(
            `اتاقی با کد ${room} پیدا نشد؛ کد ۶ رقمی صفحه بازی را بررسی کن.`
          );
        } else if (m.t === "full") {
          leaveRoomToJoinScreen("ظرفیت این اتاق تکمیل است (حداکثر ۱۰ بازیکن).");
        }
      };

      link.onClose = () => {
        setConnected(false);
        if (!stopReconnectRef.current) {
          setHint("ارتباط قطع شد؛ اتصال مجدد...");
          setTimeout(() => {
            if (!stopReconnectRef.current) connectToRoom(room, playerName);
          }, 1200);
        }
      };
    },
    [leaveRoomToJoinScreen]
  );

  useEffect(() => {
    return () => {
      stopReconnectRef.current = true;
      linkRef.current?.close();
    };
  }, []);

  const handleJoin = () => {
    const cleanRoom = normalizeRoomDigits(roomInput);
    if (cleanRoom.length !== 6) {
      setScanError("کد ۶ رقمی اتاق را کامل وارد کن");
      return;
    }
    const cleanName = nameInput.trim().slice(0, 12) || "بازیکن";
    try {
      localStorage.setItem("pp3d_name", cleanName);
    } catch {
      // ignore
    }
    setScanError("");
    setNameInput(cleanName);
    setRoomInput(cleanRoom);
    setJoined(true);
    connectToRoom(cleanRoom, cleanName);

    try {
      navigator.wakeLock?.request("screen").catch(() => {});
    } catch {
      // ignore
    }
  };

  // Built-in Camera QR Scanner using jsQR
  useEffect(() => {
    if (!scannerOpen) return;
    let active = true;
    let stream: MediaStream | null = null;
    let raf = 0;

    const startCamera = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (!active || !videoRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        const cv = document.createElement("canvas");
        const cx = cv.getContext("2d", { willReadFrequently: true });

        const scanTick = () => {
          if (!active || !videoRef.current || !cx) return;
          const v = videoRef.current;
          if (v.videoWidth > 0) {
            cv.width = v.videoWidth;
            cv.height = v.videoHeight;
            cx.drawImage(v, 0, 0);
            const img = cx.getImageData(0, 0, cv.width, cv.height);
            const qr = jsQR(img.data, cv.width, cv.height);
            if (qr?.data) {
              const match = qr.data.match(/[?&]room=(\d{6})/);
              if (match) {
                setRoomInput(match[1]);
                setScanError("");
                setScannerOpen(false);
                return;
              }
            }
          }
          raf = requestAnimationFrame(scanTick);
        };
        raf = requestAnimationFrame(scanTick);
      } catch {
        setScanError("اجازه دوربین داده نشد؛ کد ۶ رقمی را دستی وارد کن.");
        setScannerOpen(false);
      }
    };

    void startCamera();
    return () => {
      active = false;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [scannerOpen]);

  // Floating Left Analog Joystick Pointer Handling
  useEffect(() => {
    if (!joined || mouseMode) return;
    const zone = zoneRef.current;
    const ring = ringRef.current;
    const knob = knobRef.current;
    if (!zone || !ring || !knob) return;

    const R = 68;
    let activePid: number | null = null;
    let ox = 0;
    let oy = 0;

    const centerStick = () => {
      const rect = zone.getBoundingClientRect();
      ring.style.left = `${rect.width / 2}px`;
      ring.style.top = `${rect.height * 0.54}px`;
      knob.style.left = `${rect.width / 2}px`;
      knob.style.top = `${rect.height * 0.54}px`;
      knob.style.opacity = "0.55";
    };
    centerStick();

    const updateStick = (e: PointerEvent) => {
      const rect = zone.getBoundingClientRect();
      let dx = e.clientX - ox;
      let dy = e.clientY - oy;
      const d = Math.hypot(dx, dy);
      if (d > 0) {
        const k = Math.min(1, d / R);
        stateRef.current.x = Number(((dx / d) * k).toFixed(2));
        stateRef.current.y = Number(((dy / d) * k).toFixed(2));
      }
      if (d > R) {
        dx *= R / d;
        dy *= R / d;
      }
      knob.style.left = `${ox - rect.left + dx}px`;
      knob.style.top = `${oy - rect.top + dy}px`;
      flushInput(false);
    };

    const onDown = (e: PointerEvent) => {
      if (activePid !== null) return;
      e.preventDefault();
      activePid = e.pointerId;
      try {
        zone.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      const rect = zone.getBoundingClientRect();
      ox = e.clientX;
      oy = e.clientY;
      ring.style.left = `${ox - rect.left}px`;
      ring.style.top = `${oy - rect.top}px`;
      knob.style.opacity = "1";
      updateStick(e);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerId === activePid) {
        e.preventDefault();
        updateStick(e);
      }
    };

    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== activePid) return;
      activePid = null;
      stateRef.current.x = 0;
      stateRef.current.y = 0;
      centerStick();
      flushInput(true);
    };

    zone.addEventListener("pointerdown", onDown);
    zone.addEventListener("pointermove", onMove);
    zone.addEventListener("pointerup", onUp);
    zone.addEventListener("pointercancel", onUp);
    window.addEventListener("resize", centerStick);

    return () => {
      zone.removeEventListener("pointerdown", onDown);
      zone.removeEventListener("pointermove", onMove);
      zone.removeEventListener("pointerup", onUp);
      zone.removeEventListener("pointercancel", onUp);
      window.removeEventListener("resize", centerStick);
    };
  }, [joined, mouseMode, flushInput]);

  const toggleFullscreen = () => {
    const de = document.documentElement;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      de.requestFullscreen?.()
        .then(() => {
          try {
            const scr = screen as unknown as {
              orientation?: { lock?: (o: string) => Promise<void> };
            };
            void scr.orientation?.lock?.("landscape")?.catch(() => {});
          } catch {
            // ignore
          }
        })
        .catch(() => {});
    }
  };

  const toggleMouseMode = () => {
    const next = !mouseMode;
    setMouseMode(next);
    stateRef.current.x = 0;
    stateRef.current.y = 0;
    linkRef.current?.send({ t: "m", k: next ? "on" : "off" });
  };

  const handleEndGameTap = () => {
    if (!confirmEnd) {
      setConfirmEnd(true);
      setTimeout(() => setConfirmEnd(false), 3000);
      return;
    }
    setConfirmEnd(false);
    linkRef.current?.send({ t: "m", k: "endgame" });
  };

  // ==================== JOIN VIEW ====================
  if (!joined) {
    const qrDetected = queryRoom.length === 6 && roomInput === queryRoom;
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#080b12] px-5 pt-14 text-center text-white">
        <header className="fixed inset-x-0 top-0 z-20 flex h-14 items-center justify-between border-b border-[#1b2438] bg-[#080b12]/90 px-5 text-xs">
          <Link href="/" className="flex items-center gap-2 font-black text-white">
            <Gamepad2 className="h-5 w-5 text-[#22c55e]" />
            <span>3DGame</span>
          </Link>
          <Link
            href="/host"
            className="rounded-lg bg-[#22c55e] px-3 py-1.5 font-extrabold text-[#041b0c]"
          >
            صفحه میزبان (کامپیوتر/TV)
          </Link>
        </header>

        <div className="w-full max-w-sm rounded-3xl border border-[#1f2940] bg-[#0f1522] p-6 shadow-2xl">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#22c55e]/15 text-[#22c55e]">
            <Gamepad2 className="h-8 w-8" />
          </div>
          <h1 className="text-2xl font-black">دسته بی‌سیم ۳بعدی</h1>
          <p className="mt-1 mb-5 text-xs text-[#9aa6c1]">
            {qrDetected
              ? "کد اتاق از روی QR شناسایی شد؛ اسمت را بنویس و وارد شو"
              : "کد ۶ رقمی صفحه بازی را وارد کن یا QR را اسکن کن"}
          </p>

          <div className="space-y-3">
            {qrDetected && (
              <div className="flex items-center justify-between rounded-2xl border border-[#22c55e]/40 bg-[#22c55e]/10 px-4 py-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#86efac]">
                  <CheckCircle2 className="h-4 w-4" />
                  اتاق {roomInput}
                </span>
                <button
                  type="button"
                  onClick={() => setRoomInput("")}
                  className="text-[11px] font-semibold text-[#9aa6c1] underline"
                >
                  تغییر کد
                </button>
              </div>
            )}

            {!qrDetected && (
              <div className="flex gap-2">
                <input
                  dir="ltr"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={roomInput}
                  onChange={(e) => {
                    setScanError("");
                    setRoomInput(normalizeRoomDigits(e.target.value));
                  }}
                  placeholder="کد اتاق (مثلاً 482910)"
                  className="tabular-nums flex-1 rounded-2xl border-2 border-[#25324e] bg-[#090d16] px-4 py-3.5 text-center text-lg font-black tracking-widest text-white outline-none focus:border-[#22c55e]"
                />
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-[#22c55e]/50 bg-[#22c55e]/15 px-3.5 text-xs font-extrabold text-[#86efac]"
                >
                  <Camera className="h-4 w-4" />
                  <span>اسکن</span>
                </button>
              </div>
            )}

            <input
              type="text"
              maxLength={12}
              value={nameInput}
              autoFocus={qrDetected}
              onChange={(e) => setNameInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleJoin();
              }}
              placeholder="اسمت رو بنویس"
              className="w-full rounded-2xl border-2 border-[#25324e] bg-[#090d16] px-4 py-3.5 text-center text-base font-bold text-white outline-none focus:border-[#22c55e]"
            />

            {scanError && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-300">
                {scanError}
              </p>
            )}

            <button
              type="button"
              onClick={handleJoin}
              className="w-full rounded-2xl bg-[#22c55e] py-4 text-lg font-black text-[#041b0c] shadow-[0_6px_0_#14793a] transition active:translate-y-1 active:shadow-[0_2px_0_#14793a]"
            >
              ورود به بازی
            </button>
          </div>

          <p className="mt-4 text-[11px] leading-relaxed text-[#7c87a3]">
            برای کنترل بهتر، بعد از ورود گوشی را افقی (Landscape) بگیر.
          </p>
        </div>

        {/* QR Camera Scanner Overlay */}
        {scannerOpen && (
          <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#05070d] p-5">
            <p className="text-sm font-bold text-white">
              دوربین را روی QR صفحه بازی بگیر
            </p>
            <video
              ref={videoRef}
              playsInline
              muted
              className="max-h-[60vh] w-full max-w-sm rounded-3xl border-2 border-[#22c55e] object-cover"
            />
            <button
              type="button"
              onClick={() => setScannerOpen(false)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-6 py-2.5 text-sm font-bold text-white"
            >
              <X className="h-4 w-4" />
              <span>بستن دوربین</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  // ==================== ACTIVE GAMEPAD VIEW ====================
  const hideB = !labelB || labelB === "—" || labelB === "-";

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 flex flex-col overflow-hidden bg-[#080b14] text-white select-none"
      style={{
        touchAction: "none",
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
        paddingLeft: "env(safe-area-inset-left)",
        paddingRight: "env(safe-area-inset-right)",
        background: `radial-gradient(100% 80% at 50% 115%, ${playerColor}3d, #080b14 68%)`,
      }}
    >
      {/* Top Gamepad Status Bar */}
      <div className="mx-2.5 mt-2 flex items-center gap-2 rounded-full border border-white/12 bg-white/6 px-2.5 py-1.5">
        <button
          type="button"
          onClick={() => leaveRoomToJoinScreen()}
          title="خروج یا تغییر اتاق"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/8 text-[#cbd5e1]"
        >
          <ArrowRight className="h-4 w-4" />
        </button>

        <div className="flex max-w-[34%] items-center gap-2 rounded-full border border-white/15 bg-white/10 py-0.5 pr-1 pl-3">
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black text-white shadow"
            style={{ backgroundColor: playerColor }}
          >
            {[...nameInput][0]?.toUpperCase() || "P"}
          </span>
          <span className="truncate text-xs font-extrabold">{nameInput}</span>
        </div>

        <span className="flex-1 truncate text-center text-xs font-semibold text-[#cbd5e1]">
          {mouseMode ? "حالت ماوس لمسی فعال" : hint}
        </span>

        <span className="rounded bg-white/8 px-1.5 py-0.5 text-[10px] font-bold text-[#9aa6c1]">
          {transport === "webrtc"
            ? "P2P"
            : transport === "local"
              ? "Local"
              : "Relay"}
        </span>

        <span
          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
            connected
              ? "bg-[#22c55e] shadow-[0_0_8px_#22c55e]"
              : "bg-red-500 shadow-[0_0_8px_#ef4444]"
          }`}
        />

        {isAdmin && !inLobby && (
          <button
            type="button"
            onClick={handleEndGameTap}
            className={`inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-xs font-extrabold ${
              confirmEnd
                ? "border-red-400 bg-red-600 text-white"
                : "border-red-400/50 bg-red-500/20 text-red-200"
            }`}
          >
            <Power className="h-3.5 w-3.5" />
            {confirmEnd && <span>پایان بازی؟</span>}
          </button>
        )}

        {isAdmin && (
          <button
            type="button"
            onClick={toggleMouseMode}
            className={`flex h-8 w-8 items-center justify-center rounded-xl border ${
              mouseMode
                ? "border-white/40 bg-[#22c55e] text-[#041b0c]"
                : "border-white/15 bg-white/10 text-white"
            }`}
            title="حالت ماوس"
          >
            <MousePointer className="h-4 w-4" />
          </button>
        )}

        <button
          type="button"
          onClick={toggleFullscreen}
          className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white"
          title="تمام‌صفحه"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>

      {/* Portrait rotation tip */}
      <div className="py-0.5 text-center text-[11px] text-[#9aa6c1] landscape:hidden">
        📱↻ برای تسلط کامل، گوشی را افقی بگیر
      </div>

      {/* Admin Touchpad Mode */}
      {mouseMode ? (
        <AdminTouchpad
          send={(k, x, y) => linkRef.current?.send({ t: "m", k, x, y })}
        />
      ) : (
        /* Split Left Analog Joystick + Right Tactile 3D Arcade Buttons (LTR layout so Stick=Left, A/B=Right!) */
        <div
          dir="ltr"
          className="relative flex min-h-0 flex-1 flex-col landscape:flex-row"
          style={{ touchAction: "none" }}
        >
          {/* Left Thumbstick Zone */}
          <div
            ref={zoneRef}
            data-testid="pad-joystick"
            className="relative flex-[1.15]"
            style={{ touchAction: "none", WebkitTouchCallout: "none" }}
          >
            <div
              ref={ringRef}
              className="pointer-events-none absolute h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/20 bg-[#0d1326]/70"
              style={{
                boxShadow: `0 0 36px ${playerColor}44, inset 0 0 28px rgba(0,0,0,0.7)`,
              }}
            >
              <span className="absolute top-2 left-1/2 -translate-x-1/2 text-xs opacity-35">
                ▲
              </span>
              <span className="absolute bottom-2 left-1/2 -translate-x-1/2 text-xs opacity-35">
                ▼
              </span>
              <span className="absolute top-1/2 left-2.5 -translate-y-1/2 text-xs opacity-35">
                ◀
              </span>
              <span className="absolute top-1/2 right-2.5 -translate-y-1/2 text-xs opacity-35">
                ▶
              </span>
            </div>

            <div
              ref={knobRef}
              className="pointer-events-none absolute h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] bg-[#1e2746]"
              style={{
                borderColor: playerColor,
                boxShadow: `0 10px 22px rgba(0,0,0,0.75), 0 0 22px ${playerColor}`,
              }}
            />
          </div>

          {/* Right Arcade A / B Action Buttons */}
          <div
            className="relative flex flex-1 items-center justify-center gap-6 px-6 pb-6"
            style={{ touchAction: "none" }}
          >
            {!hideB && (
              <button
                type="button"
                data-testid="pad-btn-b"
                onPointerDown={(e) => {
                  e.preventDefault();
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  try {
                    navigator.vibrate?.(10);
                  } catch {
                    // ignore
                  }
                  stateRef.current.b = 1;
                  stateRef.current.nb++;
                  setPressedB(true);
                  flushInput(true);
                }}
                onPointerUp={() => {
                  stateRef.current.b = 0;
                  setPressedB(false);
                  flushInput(true);
                }}
                onPointerCancel={() => {
                  stateRef.current.b = 0;
                  setPressedB(false);
                  flushInput(true);
                }}
                className={`mt-14 flex h-24 w-24 items-center justify-center rounded-full border-[3px] border-[#94a3b8] bg-[#1b233d] p-2 text-center text-sm font-black text-white transition-transform sm:h-28 sm:w-28 sm:text-base ${
                  pressedB ? "translate-y-1.5 brightness-125" : ""
                }`}
                style={{
                  touchAction: "none",
                  WebkitTouchCallout: "none",
                  boxShadow: pressedB
                    ? "0 2px 0 #070a14, 0 0 28px #94a3b8"
                    : "0 8px 0 #070a14, 0 14px 24px rgba(0,0,0,0.65)",
                }}
              >
                {labelB}
              </button>
            )}

            <button
              type="button"
              data-testid="pad-btn-a"
              onPointerDown={(e) => {
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
                try {
                  navigator.vibrate?.(12);
                } catch {
                  // ignore
                }
                stateRef.current.a = 1;
                stateRef.current.na++;
                setPressedA(true);
                flushInput(true);
              }}
              onPointerUp={() => {
                stateRef.current.a = 0;
                setPressedA(false);
                flushInput(true);
              }}
              onPointerCancel={() => {
                stateRef.current.a = 0;
                setPressedA(false);
                flushInput(true);
              }}
              className={`-mt-6 flex h-28 w-28 items-center justify-center rounded-full border-[3px] p-2 text-center text-base font-black text-white transition-transform sm:h-36 sm:w-36 sm:text-xl ${
                pressedA ? "translate-y-1.5 brightness-125" : ""
              }`}
              style={{
                touchAction: "none",
                WebkitTouchCallout: "none",
                borderColor: playerColor,
                background: `radial-gradient(circle at 40% 30%, ${playerColor}aa, #141a30 82%)`,
                boxShadow: pressedA
                  ? `0 2px 0 #05070f, 0 0 38px ${playerColor}`
                  : `0 9px 0 #05070f, 0 0 26px ${playerColor}66`,
              }}
            >
              {labelA}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminTouchpad({
  send,
}: {
  send: (k: string, x?: number, y?: number) => void;
}) {
  const padRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = padRef.current;
    if (!el) return;
    let pid: number | null = null;
    let lx = 0;
    let ly = 0;
    let moved = 0;
    let t0 = 0;

    const down = (e: PointerEvent) => {
      if (pid !== null) return;
      e.preventDefault();
      pid = e.pointerId;
      try {
        el.setPointerCapture(pid);
      } catch {
        // ignore
      }
      lx = e.clientX;
      ly = e.clientY;
      moved = 0;
      t0 = Date.now();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pid) return;
      const dx = e.clientX - lx;
      const dy = e.clientY - ly;
      lx = e.clientX;
      ly = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      send("move", Math.round(dx), Math.round(dy));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pid) return;
      pid = null;
      if (moved < 9 && Date.now() - t0 < 280) {
        send("click");
      }
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, [send]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
      <div
        ref={padRef}
        style={{ touchAction: "none" }}
        className="flex flex-1 items-center justify-center rounded-2xl border border-white/20 bg-white/6 text-xs text-[#9aa6c1]"
      >
        انگشتت را برای حرکت نشانگر بکش • برای کلیک ضربه بزن
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs font-extrabold">
        <button
          type="button"
          onClick={() => send("click")}
          className="rounded-xl bg-[#22c55e] py-3 text-[#041b0c]"
        >
          کلیک
        </button>
        <button
          type="button"
          onClick={() => send("enter")}
          className="rounded-xl bg-[#1e293b] py-3 text-white"
        >
          شروع (Enter)
        </button>
        <button
          type="button"
          onClick={() => send("back")}
          className="rounded-xl bg-[#1e293b] py-3 text-white"
        >
          برگشت به لابی
        </button>
      </div>
    </div>
  );
}
