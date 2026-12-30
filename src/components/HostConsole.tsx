"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import * as THREE from "three";
import QRCode from "qrcode";
import {
  Bot,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Gamepad2,
  HelpCircle,
  LogOut,
  Maximize2,
  Music,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Wifi,
} from "lucide-react";
import { GAMES_3D } from "@/lib/gamesCatalog";
import { HostLink, type HostEvent } from "@/lib/net/partyLink";
import { synthAudio } from "@/lib/audio/synthAudio";
import { createGame3DBySlug } from "@/lib/games/loaderBridge";
import type {
  Game3DInstance,
  GameHudState,
  GameMatchResult,
} from "@/lib/engine/threeEngine";
import {
  BOT_NAMES,
  type ConnectedPlayer,
  type Game3DMeta,
  PLAYER_COLORS,
  type PlayerInputState,
} from "@/lib/types";

function blankInput(): PlayerInputState {
  return { x: 0, y: 0, a: false, b: false, na: 0, nb: 0, extra: {} };
}

function toPersianDigits(val: string | number): string {
  return String(val).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

export function HostConsole() {
  const searchParams = useSearchParams();
  const initialSlug = searchParams.get("game");

  const [roomCode, setRoomCode] = useState<string>("------");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [padBaseUrl, setPadBaseUrl] = useState<string>("https://3dgame.lho3ein.ir/pad");
  const [copied, setCopied] = useState(false);

  const [humanPlayers, setHumanPlayers] = useState<ConnectedPlayer[]>([]);
  const [fillBots, setFillBots] = useState(true);
  const [selectedIdx, setSelectedIdx] = useState<number>(() => {
    if (!initialSlug) return 0;
    const found = GAMES_3D.findIndex((g) => g.slug === initialSlug);
    return found >= 0 ? found : 0;
  });

  const [phase, setPhase] = useState<"lobby" | "countdown" | "playing" | "ended">(
    "lobby"
  );
  const [countdownNum, setCountdownNum] = useState<number>(3);
  const [hud, setHud] = useState<GameHudState | null>(null);
  const [matchResult, setMatchResult] = useState<GameMatchResult | null>(null);

  const [musicOn, setMusicOn] = useState(true);
  const [sfxOn, setSfxOn] = useState(true);
  const [soundBanner, setSoundBanner] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [joinToast, setJoinToast] = useState<string>("");
  const activeRosterIdsRef = useRef<Set<number>>(new Set());

  // Virtual cursor controlled by Admin phone touchpad mode
  const [vCursor, setVCursor] = useState<{
    visible: boolean;
    x: number;
    y: number;
  }>({ visible: false, x: 500, y: 360 });

  const hostLinkRef = useRef<HostLink | null>(null);
  const inputsRef = useRef<Map<number, PlayerInputState>>(new Map());
  const kbInputRef = useRef<PlayerInputState>(blankInput());
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const activeGameRef = useRef<Game3DInstance | null>(null);
  const rafRef = useRef<number>(0);

  // Refs mirroring state inside event callbacks
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const selectedIdxRef = useRef(selectedIdx);
  selectedIdxRef.current = selectedIdx;
  const humansRef = useRef(humanPlayers);
  humansRef.current = humanPlayers;
  const fillBotsRef = useRef(fillBots);
  fillBotsRef.current = fillBots;
  const navCooldownRef = useRef<number>(0);
  const lastAdminNaRef = useRef<number>(0);
  const lastAdminNbRef = useRef<number>(0);

  const selectedGame: Game3DMeta = GAMES_3D[selectedIdx] ?? GAMES_3D[0];

  const adminId = useMemo(() => {
    if (humanPlayers.length === 0) return -1;
    return Math.min(...humanPlayers.map((p) => p.id));
  }, [humanPlayers]);
  const adminIdRef = useRef(adminId);
  adminIdRef.current = adminId;

  // Unlock WebAudio on first user gesture
  useEffect(() => {
    const unlock = () => {
      synthAudio.unlock();
      if (synthAudio.musicOn) synthAudio.startMusic();
      setSoundBanner(false);
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // Build QR image whenever roomCode updates
  useEffect(() => {
    if (typeof window === "undefined") return;
    const origin = window.location.origin;
    setPadBaseUrl(`${origin.replace(/^https?:\/\//, "")}/pad`);
    if (roomCode.length !== 6 || roomCode === "------") return;

    const joinUrl = `${origin}/pad?room=${roomCode}`;
    QRCode.toDataURL(joinUrl, {
      width: 240,
      margin: 1,
      color: { dark: "#080b12", light: "#ffffff" },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [roomCode]);

  // Sync roles & current screen mode to all connected phones
  const syncPadsMode = useCallback(() => {
    const link = hostLinkRef.current;
    if (!link) return;
    const curPhase = phaseRef.current;
    const game = GAMES_3D[selectedIdxRef.current] ?? GAMES_3D[0];

    for (const p of humansRef.current) {
      link.sendToPlayer(p.id, { t: "role", admin: p.id === adminIdRef.current });
    }

    if (curPhase === "lobby") {
      link.sendMode({
        lobby: true,
        a: "شروع ▶",
        b: "—",
        hint: `انتخاب‌شده: ${game.name}`,
      });
    } else if (curPhase === "ended") {
      link.sendMode({
        lobby: false,
        gameName: game.name,
        a: "دوباره 🔁",
        b: "لابی 🏠",
        hint: "A = بازی دوباره • B = برگشت به لابی",
      });
    } else {
      for (const p of humansRef.current) {
        const inMatch = activeRosterIdsRef.current.has(p.id);
        link.sendMode(
          {
            lobby: false,
            gameName: game.name,
            a: inMatch ? game.controls.aLabel : "—",
            b: inMatch ? game.controls.bLabel : "—",
            hint: inMatch
              ? game.name
              : "متصل شدی! از دست بعدی وارد زمین می‌شوی ⏳",
          },
          p.id
        );
      }
    }
  }, []);

  useEffect(() => {
    syncPadsMode();
  }, [phase, selectedIdx, adminId, syncPadsMode]);

  const stopActive3DGame = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (activeGameRef.current) {
      try {
        activeGameRef.current.dispose();
      } catch {
        // ignore
      }
      activeGameRef.current = null;
    }
    if (canvasWrapRef.current) {
      canvasWrapRef.current.innerHTML = "";
    }
  }, []);

  const returnToLobby = useCallback(() => {
    stopActive3DGame();
    setHud(null);
    setMatchResult(null);
    setPhase("lobby");
    synthAudio.play("nav");
  }, [stopActive3DGame]);

  const launchSelectedGame = useCallback(
    async (gameOverride?: Game3DMeta) => {
      const game = gameOverride ?? GAMES_3D[selectedIdxRef.current] ?? GAMES_3D[0];
      stopActive3DGame();
      synthAudio.unlock();
      if (synthAudio.musicOn) synthAudio.startMusic();
      setSoundBanner(false);
      synthAudio.play("select");

      setMatchResult(null);
      setHud(null);
      setCountdownNum(3);
      setPhase("countdown");

      // Assemble match roster: connected phones + keyboard solo player if 0 phones + optional AI bots
      const roster: ConnectedPlayer[] = [...humansRef.current].sort(
        (a, b) => a.id - b.id
      );

      if (roster.length === 0) {
        roster.push({
          id: 0,
          cid: "local-keyboard",
          name: "شما (کیبورد)",
          color: PLAYER_COLORS[0],
          isAdmin: true,
          isBot: false,
          transport: "local",
          connectedAt: Date.now(),
          score: 0,
        });
      }

      const desiredMin = fillBotsRef.current ? 4 : roster.length;
      let botCursor = 0;
      const usedIds = new Set(roster.map((r) => r.id));
      while (roster.length < desiredMin && roster.length < 10) {
        let freeId = 0;
        while (usedIds.has(freeId) && freeId < 10) freeId++;
        usedIds.add(freeId);
        roster.push({
          id: freeId,
          cid: `bot-${freeId}`,
          name: BOT_NAMES[botCursor % BOT_NAMES.length],
          color: PLAYER_COLORS[freeId % PLAYER_COLORS.length],
          isAdmin: false,
          isBot: true,
          transport: "local",
          connectedAt: Date.now(),
          score: 0,
        });
        botCursor++;
      }

      activeRosterIdsRef.current = new Set(
        roster.filter((r) => !r.isBot).map((r) => r.id)
      );
      syncPadsMode();

      // Mount Three.js WebGLRenderer & Scene
      const container = canvasWrapRef.current;
      if (!container) return;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(
        46,
        window.innerWidth / Math.max(1, window.innerHeight),
        0.5,
        180
      );
      camera.position.set(0, 26, 22);
      camera.lookAt(0, 0, 0);

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      container.innerHTML = "";
      container.appendChild(renderer.domElement);

      const instance = await createGame3DBySlug(game.slug);
      activeGameRef.current = instance;

      let gameEnded = false;
      instance.init(scene, camera, {
        players: roster,
        getInput: (playerId: number) => {
          const padIn = inputsRef.current.get(playerId);
          // Merge keyboard input onto Player 0 (or lone human) so PC keyboard always works seamlessly!
          const firstHumanId = humansRef.current[0]?.id ?? 0;
          if (playerId === firstHumanId) {
            const kb = kbInputRef.current;
            const kbActive =
              Math.abs(kb.x) > 0.05 ||
              Math.abs(kb.y) > 0.05 ||
              kb.a ||
              kb.b ||
              kb.na > 0 ||
              kb.nb > 0;
            if (!padIn) return kb;
            if (kbActive) {
              return {
                x: Math.abs(kb.x) > Math.abs(padIn.x) ? kb.x : padIn.x,
                y: Math.abs(kb.y) > Math.abs(padIn.y) ? kb.y : padIn.y,
                a: padIn.a || kb.a,
                b: padIn.b || kb.b,
                na: padIn.na + kb.na,
                nb: padIn.nb + kb.nb,
                extra: padIn.extra,
              };
            }
          }
          return padIn ?? blankInput();
        },
        vibrate: (playerId: number, ms = 45) => {
          hostLinkRef.current?.vibrate(playerId, ms);
        },
        playSfx: (kind) => synthAudio.play(kind),
        onHudUpdate: (nextHud) => setHud(nextHud),
        onFinish: (res) => {
          if (gameEnded) return;
          gameEnded = true;
          setMatchResult(res);
          setPhase("ended");
        },
      });

      // Render initial frame right away behind countdown!
      renderer.render(scene, camera);

      const onResize = () => {
        camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
      };
      window.addEventListener("resize", onResize);

      // 3 - 2 - 1 Countdown -> Playing
      let count = 3;
      synthAudio.play("tick");
      const cdInterval = setInterval(() => {
        count--;
        if (phaseRef.current !== "countdown") {
          clearInterval(cdInterval);
          return;
        }
        if (count > 0) {
          setCountdownNum(count);
          synthAudio.play("tick");
        } else {
          clearInterval(cdInterval);
          setCountdownNum(0);
          setPhase("playing");
          synthAudio.play("go");
        }
      }, 720);

      let lastTs = performance.now();
      let simElapsed = 0;

      const loop = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) * 0.001));
        lastTs = now;

        if (phaseRef.current === "playing" && !gameEnded) {
          simElapsed += dt;
          instance.update(dt, simElapsed);
        }

        renderer.render(scene, camera);
        if (activeGameRef.current === instance) {
          rafRef.current = requestAnimationFrame(loop);
        } else {
          window.removeEventListener("resize", onResize);
          clearInterval(cdInterval);
          renderer.dispose();
        }
      };

      rafRef.current = requestAnimationFrame(loop);
    },
    [stopActive3DGame]
  );

  const launchRef = useRef(launchSelectedGame);
  launchRef.current = launchSelectedGame;
  const returnLobbyRef = useRef(returnToLobby);
  returnLobbyRef.current = returnToLobby;

  // Boot HostLink network session once on mount
  useEffect(() => {
    let savedCode = "";
    let savedKey = "";
    try {
      savedCode = sessionStorage.getItem("pp3d_room_code") || "";
      savedKey = sessionStorage.getItem("pp3d_room_key") || "";
    } catch {
      // ignore
    }

    const link = new HostLink(savedCode, savedKey);
    hostLinkRef.current = link;

    link.onEvent = (ev: HostEvent) => {
      if (ev.t === "room") {
        setRoomCode(ev.code);
        try {
          sessionStorage.setItem("pp3d_room_code", ev.code);
          sessionStorage.setItem("pp3d_room_key", ev.key);
        } catch {
          // ignore
        }
      } else if (ev.t === "join") {
        const alreadyPresent = humansRef.current.some((p) => p.id === ev.id && p.cid === ev.cid);
        if (!inputsRef.current.has(ev.id)) {
          inputsRef.current.set(ev.id, blankInput());
        }
        if (!alreadyPresent) {
          synthAudio.play("join");
          setJoinToast(`📱 ${ev.name} متصل شد (${ev.transport.toUpperCase()})`);
          setTimeout(() => setJoinToast(""), 3200);
        }
        setHumanPlayers((prev) => {
          const filtered = prev.filter((p) => p.id !== ev.id);
          const next = [
            ...filtered,
            {
              id: ev.id,
              cid: ev.cid,
              name: ev.name,
              color: PLAYER_COLORS[ev.id % PLAYER_COLORS.length],
              isAdmin: false,
              transport: ev.transport,
              connectedAt: Date.now(),
              score: 0,
            },
          ].sort((a, b) => a.id - b.id);
          const minId = next[0]?.id ?? -1;
          return next.map((p) => ({ ...p, isAdmin: p.id === minId }));
        });
        setTimeout(() => syncPadsMode(), 60);
      } else if (ev.t === "leave") {
        inputsRef.current.delete(ev.id);
        synthAudio.play("leave");
        setHumanPlayers((prev) => {
          const next = prev.filter((p) => p.id !== ev.id);
          const minId = next[0]?.id ?? -1;
          return next.map((p) => ({ ...p, isAdmin: p.id === minId }));
        });
      } else if (ev.t === "in") {
        const cur = inputsRef.current.get(ev.id) ?? blankInput();
        const updated: PlayerInputState = {
          x: ev.x,
          y: ev.y,
          a: ev.a === 1,
          b: ev.b === 1,
          na: ev.na,
          nb: ev.nb,
          extra: cur.extra,
        };
        inputsRef.current.set(ev.id, updated);

        // Admin phone navigation inside Lobby & Podium screens!
        if (ev.id === adminIdRef.current) {
          const now = Date.now();
          if (phaseRef.current === "lobby") {
            if (now - navCooldownRef.current > 210) {
              const cols = window.innerWidth >= 1024 ? 4 : 2;
              if (ev.x > 0.58) {
                navCooldownRef.current = now;
                synthAudio.play("nav");
                setSelectedIdx((i) => (i > 0 ? i - 1 : GAMES_3D.length - 1)); // RTL: right moves earlier
              } else if (ev.x < -0.58) {
                navCooldownRef.current = now;
                synthAudio.play("nav");
                setSelectedIdx((i) => (i + 1) % GAMES_3D.length); // RTL: left moves next
              } else if (ev.y > 0.58) {
                navCooldownRef.current = now;
                synthAudio.play("nav");
                setSelectedIdx((i) => (i + cols) % GAMES_3D.length);
              } else if (ev.y < -0.58) {
                navCooldownRef.current = now;
                synthAudio.play("nav");
                setSelectedIdx(
                  (i) => (i - cols + GAMES_3D.length) % GAMES_3D.length
                );
              }
            }
            if (ev.na !== lastAdminNaRef.current) {
              lastAdminNaRef.current = ev.na;
              if (ev.a === 1) {
                void launchRef.current();
              }
            }
          } else if (phaseRef.current === "ended") {
            if (ev.na !== lastAdminNaRef.current) {
              lastAdminNaRef.current = ev.na;
              if (ev.a === 1) void launchRef.current();
            }
            if (ev.nb !== lastAdminNbRef.current) {
              lastAdminNbRef.current = ev.nb;
              if (ev.b === 1) returnLobbyRef.current();
            }
          } else {
            lastAdminNaRef.current = ev.na;
            lastAdminNbRef.current = ev.nb;
          }
        }
      } else if (ev.t === "m") {
        // Admin remote actions & virtual touchpad mouse
        if (ev.id !== adminIdRef.current) return;
        if (ev.k === "endgame" || ev.k === "close") {
          returnLobbyRef.current();
        } else if (ev.k === "on") {
          setVCursor({
            visible: true,
            x: window.innerWidth / 2,
            y: window.innerHeight / 2,
          });
        } else if (ev.k === "off") {
          setVCursor((c) => ({ ...c, visible: false }));
        } else if (ev.k === "move") {
          setVCursor((c) => ({
            visible: true,
            x: Math.max(8, Math.min(window.innerWidth - 8, c.x + ev.x * 1.6)),
            y: Math.max(8, Math.min(window.innerHeight - 8, c.y + ev.y * 1.6)),
          }));
        } else if (ev.k === "scroll") {
          window.scrollBy({ top: ev.y, behavior: "auto" });
        } else if (ev.k === "click") {
          setVCursor((c) => {
            const target = document.elementFromPoint(c.x, c.y) as HTMLElement | null;
            target?.click();
            return c;
          });
        } else if (ev.k === "enter") {
          if (phaseRef.current === "lobby" || phaseRef.current === "ended") {
            void launchRef.current();
          }
        } else if (ev.k === "back") {
          if (phaseRef.current !== "lobby") returnLobbyRef.current();
        }
      }
    };

    return () => {
      stopActive3DGame();
      synthAudio.stopMusic();
      link.destroy();
    };
  }, [stopActive3DGame, syncPadsMode]);

  // Local PC Keyboard Controls (both for Lobby Menu and In-Game 3D Driving!)
  useEffect(() => {
    const down = new Set<string>();
    const recomputeAxis = () => {
      let x = 0;
      let y = 0;
      if (down.has("ArrowLeft") || down.has("KeyA")) x -= 1;
      if (down.has("ArrowRight") || down.has("KeyD")) x += 1;
      if (down.has("ArrowUp") || down.has("KeyW")) y -= 1;
      if (down.has("ArrowDown") || down.has("KeyS")) y += 1;
      kbInputRef.current.x = x;
      kbInputRef.current.y = y;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;

      if (phaseRef.current === "lobby") {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          synthAudio.play("nav");
          setSelectedIdx((i) => (i + 1) % GAMES_3D.length);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          synthAudio.play("nav");
          setSelectedIdx((i) => (i > 0 ? i - 1 : GAMES_3D.length - 1));
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          synthAudio.play("nav");
          setSelectedIdx((i) => (i + 4) % GAMES_3D.length);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          synthAudio.play("nav");
          setSelectedIdx((i) => (i - 4 + GAMES_3D.length) % GAMES_3D.length);
        } else if (e.key === "Enter") {
          e.preventDefault();
          void launchRef.current();
        }
        return;
      }

      if (phaseRef.current === "ended") {
        if (e.key === "Enter") {
          e.preventDefault();
          void launchRef.current();
        } else if (e.key === "Escape" || e.code === "KeyM") {
          e.preventDefault();
          returnLobbyRef.current();
        }
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        returnLobbyRef.current();
        return;
      }

      if (
        [
          "ArrowLeft",
          "ArrowRight",
          "ArrowUp",
          "ArrowDown",
          "KeyW",
          "KeyA",
          "KeyS",
          "KeyD",
          "Space",
          "ShiftLeft",
          "ShiftRight",
          "KeyE",
        ].includes(e.code)
      ) {
        e.preventDefault();
      }

      if (!down.has(e.code)) {
        down.add(e.code);
        if (e.code === "Space") {
          kbInputRef.current.a = true;
          kbInputRef.current.na++;
        }
        if (
          e.code === "ShiftLeft" ||
          e.code === "ShiftRight" ||
          e.code === "KeyE"
        ) {
          kbInputRef.current.b = true;
          kbInputRef.current.nb++;
        }
      }
      recomputeAxis();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      down.delete(e.code);
      if (e.code === "Space") kbInputRef.current.a = false;
      if (
        e.code === "ShiftLeft" ||
        e.code === "ShiftRight" ||
        e.code === "KeyE"
      ) {
        kbInputRef.current.b = false;
      }
      recomputeAxis();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  const toggleFullscreen = () => {
    const doc = document;
    if (doc.fullscreenElement) {
      void doc.exitFullscreen();
    } else {
      void doc.documentElement.requestFullscreen().catch(() => {});
    }
  };

  const toggleMusic = () => {
    const next = !musicOn;
    setMusicOn(next);
    synthAudio.musicOn = next;
    if (next) {
      synthAudio.unlock();
      synthAudio.startMusic();
    }
  };

  const toggleSfx = () => {
    const next = !sfxOn;
    setSfxOn(next);
    synthAudio.sfxOn = next;
  };

  const copyRoomLink = () => {
    if (typeof window === "undefined" || roomCode.length !== 6) return;
    const url = `${window.location.origin}/pad?room=${roomCode}`;
    void navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const inArena = phase !== "lobby";

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#080b12] text-[#f3f6fc] select-none">
      {/* Fullscreen Three.js 3D Arena Canvas Mount */}
      <div
        ref={canvasWrapRef}
        className={`fixed inset-0 z-10 bg-[#05080f] ${
          inArena ? "block" : "hidden"
        }`}
      />

      {/* ==================== LOBBY MODE ==================== */}
      {!inArena && (
        <div className="mx-auto flex min-h-screen max-w-7xl flex-col px-4 pb-16 sm:px-7">
          {/* Lobby Top Header */}
          <header className="flex h-16 items-center justify-between border-b border-[#1a2235]">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-lg font-black text-white"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#22c55e] text-[#041b0c]">
                <Gamepad2 className="h-5 w-5" />
              </span>
              <span>3DGame</span>
              <span className="rounded-md bg-[#141c2e] px-2 py-0.5 text-xs font-bold text-[#22c55e]">
                لابی کنسول ۳بعدی
              </span>
            </Link>

            <div className="flex items-center gap-4 text-xs font-bold text-[#9aa6c1] sm:text-sm">
              <Link href="/games" className="hover:text-white">
                کاتالوگ بازی‌ها
              </Link>
              <Link href="/architecture" className="hidden hover:text-white sm:inline">
                معماری فنی
              </Link>
              <Link href="/faq" className="hidden hover:text-white sm:inline">
                سوالات متداول
              </Link>
              <Link
                href={roomCode.length === 6 ? `/pad?room=${roomCode}` : "/pad"}
                target="_blank"
                className="inline-flex items-center gap-1 rounded-xl border border-[#24324f] bg-[#121929] px-3 py-1.5 text-xs text-white hover:border-[#22c55e]"
              >
                <span>دسته تستی</span>
                <ExternalLink className="h-3.5 w-3.5 text-[#22c55e]" />
              </Link>
            </div>
          </header>

          {/* Main 2-Column PartyPad-Style Console Layout */}
          <div className="mt-6 grid flex-1 grid-cols-1 items-start gap-7 lg:grid-cols-[280px_minmax(0,1fr)]">
            {/* Sidebar: QR Code + 6-Digit Room Code + Live Connected Phones */}
            <aside className="rounded-3xl border border-[#1f2940] bg-[#0f1522] p-5 text-center">
              <div className="mx-auto flex h-[212px] w-[212px] items-center justify-center rounded-2xl bg-white p-2.5 shadow-lg">
                {qrDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={qrDataUrl}
                    alt="QR Code اتصال دسته موبایل"
                    className="h-full w-full rounded-lg object-contain"
                  />
                ) : (
                  <div className="text-xs font-bold text-slate-500">
                    در حال ساخت اتاق...
                  </div>
                )}
              </div>

              <p className="mt-3 text-sm font-bold text-white">
                QR را با دوربین گوشی اسکن کن
              </p>
              <p
                dir="ltr"
                className="mt-1 truncate text-xs font-medium text-[#8b96b2]"
              >
                {padBaseUrl}
              </p>

              {/* 6-Digit Room Code Box */}
              <div className="mt-3.5 flex items-center justify-between rounded-2xl border border-[#25324e] bg-[#090d16] px-4 py-2.5">
                <span className="text-xs font-semibold text-[#9aa6c1]">
                  کد اتاق
                </span>
                <b
                  dir="ltr"
                  className="tabular-nums text-2xl font-black tracking-widest text-[#22c55e]"
                >
                  {roomCode}
                </b>
                <button
                  type="button"
                  onClick={copyRoomLink}
                  title="کپی لینک مستقیم دسته"
                  className="rounded-lg border border-[#24314d] bg-[#141c2e] p-1.5 text-[#cbd5e1] hover:text-white"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-[#22c55e]" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>

              {/* AI Bots Toggle */}
              <button
                type="button"
                onClick={() => setFillBots((v) => !v)}
                className={`mt-3 flex w-full items-center justify-between rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                  fillBots
                    ? "border-[#22c55e]/40 bg-[#22c55e]/10 text-[#86efac]"
                    : "border-[#24304a] bg-[#131a2a] text-[#9aa6c1]"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Bot className="h-4 w-4" />
                  ربات‌های هوشمند حریف
                </span>
                <span>{fillBots ? "فعال" : "خاموش"}</span>
              </button>

              {/* Connected Players Roster */}
              <div className="mt-4 border-t border-[#1c2539] pt-4 text-right">
                <div className="mb-2.5 flex items-center justify-between text-xs font-bold text-[#9aa6c1]">
                  <span>دسته‌های متصل</span>
                  <span className="tabular-nums text-white">
                    {toPersianDigits(humanPlayers.length)} / ۱۰
                  </span>
                </div>

                {humanPlayers.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#273452] bg-[#0b101b] p-3 text-center text-xs leading-relaxed text-[#9aa6c1]">
                    هنوز گوشی‌ای وصل نشده؛ QR را اسکن کن یا همین الان با{" "}
                    <b className="text-white">کیبورد + بات‌ها</b> بازی را شروع کن!
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {humanPlayers.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-xl border border-[#222d46] bg-[#131b2c] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 overflow-hidden">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full"
                            style={{ backgroundColor: p.color }}
                          />
                          <span className="truncate font-extrabold text-white">
                            {p.name}
                          </span>
                          {p.isAdmin && (
                            <span
                              title="ادمین اتاق"
                              className="inline-flex items-center gap-0.5 rounded bg-[#f59e0b]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#fbbf24]"
                            >
                              <Crown className="h-3 w-3" />
                              ادمین
                            </span>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#22c55e]">
                          <Wifi className="h-3 w-3" />
                          {p.transport === "webrtc"
                            ? "P2P"
                            : p.transport === "local"
                              ? "Local"
                              : "Relay"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </aside>

            {/* Right / Main Section: Featured Selected 3D Game + 8-Game Picker Grid */}
            <section className="flex flex-col gap-6">
              {/* Featured Selected Game Banner */}
              <div
                className="relative overflow-hidden rounded-3xl border border-[#24314d] p-6 sm:p-7"
                style={{
                  background: `radial-gradient(100% 120% at 0% 100%, ${selectedGame.accent}2e, #0f1522 70%)`,
                }}
              >
                <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#22c55e] px-3 py-0.5 text-xs font-extrabold text-[#041b0c]">
                        اجرای زنده سه‌بعدی WebGL
                      </span>
                      <span className="rounded-full border border-white/15 bg-[#090d16]/70 px-3 py-0.5 text-xs font-bold text-[#cbd5e1]">
                        {selectedGame.enName}
                      </span>
                      <span className="tabular-nums rounded-full border border-white/10 bg-[#090d16]/70 px-3 py-0.5 text-xs text-[#9aa6c1]">
                        مدت: {toPersianDigits(selectedGame.durationSec)} ثانیه
                      </span>
                    </div>

                    <h1 className="flex items-center gap-3 text-2xl font-black text-white sm:text-3xl">
                      <span className="text-4xl">{selectedGame.emoji}</span>
                      <span>{selectedGame.name}</span>
                    </h1>

                    <p className="max-w-2xl text-sm leading-relaxed text-[#cbd5e1]">
                      {selectedGame.story}
                    </p>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs">
                      <span className="rounded-xl border border-white/10 bg-[#090d16]/80 px-3 py-1.5 font-bold text-white">
                        🕹️ جوی‌استیک: {selectedGame.controls.stick}
                      </span>
                      <span className="rounded-xl border border-[#22c55e]/40 bg-[#090d16]/80 px-3 py-1.5 font-bold text-[#86efac]">
                        دکمه A: {selectedGame.controls.aLabel}
                      </span>
                      <span className="rounded-xl border border-white/10 bg-[#090d16]/80 px-3 py-1.5 font-bold text-[#cbd5e1]">
                        دکمه B: {selectedGame.controls.bLabel}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col gap-2.5">
                    <button
                      type="button"
                      onClick={() => void launchSelectedGame(selectedGame)}
                      className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#22c55e] px-7 py-4 text-base font-black text-[#041b0c] shadow-lg transition hover:bg-[#34d970] active:translate-y-0.5"
                    >
                      <Play className="h-5 w-5 fill-current" />
                      <span>شروع بازی ۳بعدی</span>
                    </button>
                    <span className="text-center text-[11px] text-[#9aa6c1]">
                      دکمه A روی گوشی ادمین یا کلید Enter
                    </span>
                  </div>
                </div>
              </div>

              {/* 8-Game Console Picker Grid */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-base font-extrabold text-white">
                    انتخاب بازی سه‌بعدی ({toPersianDigits(GAMES_3D.length)} بازی آماده اجرا)
                  </h2>
                  <span className="text-xs text-[#8b96b2]">
                    با جوی‌استیک گوشی ادمین، ماوس یا کلیدهای جهت‌نما حرکت کن
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
                  {GAMES_3D.map((g, idx) => {
                    const isSel = idx === selectedIdx;
                    return (
                      <button
                        key={g.slug}
                        type="button"
                        onClick={() => {
                          if (selectedIdx === idx) {
                            void launchSelectedGame(g);
                          } else {
                            synthAudio.play("nav");
                            setSelectedIdx(idx);
                          }
                        }}
                        onDoubleClick={() => void launchSelectedGame(g)}
                        className={`group flex flex-col rounded-2xl border p-3.5 text-right transition ${
                          isSel
                            ? "border-[#22c55e] bg-[#152034] ring-2 ring-[#22c55e]/30 -translate-y-0.5"
                            : "border-[#1d263b] bg-[#0f1522] hover:border-[#324368]"
                        }`}
                      >
                        <div
                          className="relative mb-3 flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-xl"
                          style={{
                            background: `radial-gradient(110% 90% at 50% 100%, ${g.accent}38, #080b12 80%)`,
                          }}
                        >
                          <span className="text-4xl transition-transform group-hover:scale-110">
                            {g.emoji}
                          </span>
                          <span className="absolute top-2 right-2 rounded-full bg-[#22c55e] px-2 py-0.5 text-[10px] font-extrabold text-[#041b0c]">
                            3D
                          </span>
                        </div>
                        <span className="text-sm font-extrabold text-white">
                          {g.name}
                        </span>
                        <span className="mt-1 line-clamp-1 text-[11px] text-[#8b96b2]">
                          {g.tagline}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ==================== IN-GAME 3D OVERLAYS ==================== */}
      {phase === "countdown" && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-center bg-[#080b12]/55">
          <div className="rounded-3xl border border-white/15 bg-[#0e1422]/90 px-10 py-7 text-center shadow-2xl">
            <p className="text-sm font-bold text-[#9aa6c1]">
              {selectedGame.emoji} {selectedGame.name}
            </p>
            <div className="tabular-nums my-2 text-7xl font-black text-[#22c55e]">
              {toPersianDigits(countdownNum)}
            </div>
            <p className="text-xs text-[#cbd5e1]">
              دکمه A: {selectedGame.controls.aLabel} • دکمه B:{" "}
              {selectedGame.controls.bLabel}
            </p>
          </div>
        </div>
      )}

      {inArena && hud && (
        <>
          {/* Top-Center Match Timer & Status Banner */}
          <div className="pointer-events-none fixed top-4 left-1/2 z-20 -translate-x-1/2 text-center">
            <div className="inline-flex items-center gap-4 rounded-2xl border border-white/15 bg-[#090d17]/88 px-5 py-2.5 shadow-xl">
              <div className="text-right">
                <div className="text-sm font-black text-white">
                  {selectedGame.emoji} {hud.statusText}
                </div>
                {hud.subText && (
                  <div className="text-[11px] text-[#9aa6c1]">{hud.subText}</div>
                )}
              </div>
              <div className="tabular-nums rounded-xl bg-[#161f33] px-3.5 py-1.5 text-xl font-black text-[#22c55e]">
                {toPersianDigits(hud.timeLeftSec)}s
              </div>
            </div>
          </div>

          {/* Top-Right Live Player Scoreboard */}
          <div className="pointer-events-none fixed top-4 right-4 z-20 hidden w-56 rounded-2xl border border-white/10 bg-[#090d17]/82 p-3 sm:block">
            <div className="mb-2 text-[11px] font-bold text-[#9aa6c1]">
              جدول زنده بازیکن‌ها
            </div>
            <div className="flex flex-col gap-1.5">
              {hud.rows.slice(0, 6).map((r, idx) => (
                <div
                  key={r.id}
                  className={`flex items-center justify-between rounded-lg px-2 py-1 text-xs ${
                    r.alive === false ? "opacity-45" : "bg-white/5"
                  }`}
                >
                  <div className="flex items-center gap-1.5 overflow-hidden">
                    <span className="tabular-nums text-[10px] font-bold text-[#8b96b2]">
                      {idx + 1}.
                    </span>
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: r.color }}
                    />
                    <span className="truncate font-bold text-white">
                      {r.name}
                    </span>
                  </div>
                  <span className="tabular-nums shrink-0 text-[11px] font-extrabold text-[#e2e8f0]">
                    {r.badge ?? r.score}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Top-Left Room Code Quick Join Pill (friends can join mid-game!) */}
          <div className="pointer-events-none fixed top-4 left-4 z-20 hidden rounded-2xl border border-white/10 bg-[#090d17]/82 px-3.5 py-2 text-xs md:block">
            <span className="text-[#9aa6c1]">کد اتاق: </span>
            <b dir="ltr" className="tabular-nums font-black text-[#22c55e]">
              {roomCode}
            </b>
          </div>
        </>
      )}

      {/* ==================== MATCH END PODIUM MODAL ==================== */}
      {phase === "ended" && matchResult && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#06080f]/80 p-4">
          <div className="w-full max-w-md rounded-3xl border border-[#283655] bg-[#0f1522] p-6 text-center shadow-2xl">
            <div className="mx-auto mb-2 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#f59e0b]/20 text-4xl">
              🏆
            </div>
            <h2
              className="text-2xl font-black"
              style={{ color: matchResult.winnerColor }}
            >
              {matchResult.winnerName} برنده شد!
            </h2>
            <p className="mt-1 text-xs text-[#9aa6c1]">{matchResult.subtitle}</p>

            <div className="my-5 flex max-h-56 flex-col gap-2 overflow-y-auto text-right">
              {matchResult.rows.map((row, i) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between rounded-xl border border-[#1f2940] bg-[#141c2e] px-3.5 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums font-black text-[#9aa6c1]">
                      #{i + 1}
                    </span>
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: row.color }}
                    />
                    <span className="font-extrabold text-white">{row.name}</span>
                  </div>
                  <span className="tabular-nums font-bold text-[#22c55e]">
                    {row.badge ?? row.score}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => void launchSelectedGame()}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#22c55e] py-3.5 text-sm font-black text-[#041b0c] hover:bg-[#34d970]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>بازی دوباره (A)</span>
              </button>
              <button
                type="button"
                onClick={returnToLobby}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[#2a3858] bg-[#172034] py-3.5 text-sm font-extrabold text-white hover:bg-[#1e2a44]"
              >
                <span>منوی لابی (B)</span>
              </button>
            </div>
            <p className="mt-2.5 text-[11px] text-[#8b96b2]">
              روی گوشی ادمین: دکمه A = دوباره • دکمه B = برگشت به لابی
            </p>
          </div>
        </div>
      )}

      {/* Sound unlock toast */}
      {joinToast && (
        <div className="pointer-events-none fixed top-16 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[#22c55e]/40 bg-[#0d1726]/95 px-4 py-1.5 text-xs font-extrabold text-[#86efac] shadow-xl">
          {joinToast}
        </div>
      )}
      {soundBanner && (
        <div className="pointer-events-none fixed bottom-16 left-1/2 z-40 -translate-x-1/2 rounded-full bg-[#f59e0b] px-4 py-1.5 text-xs font-extrabold text-[#171103] shadow-lg">
          🔊 برای فعال‌شدن موسیقی و صدای بازی یک‌بار روی صفحه کلیک کن
        </div>
      )}

      {/* Floating Bottom-Right Console Controls */}
      <div className="fixed right-3.5 bottom-3.5 z-40 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={toggleMusic}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
            musicOn
              ? "border-[#2a3858] bg-[#0f1522]/90 text-white"
              : "border-[#232d45] bg-[#0b0f19]/80 text-[#6e7994]"
          }`}
        >
          <Music className="h-3.5 w-3.5" />
          <span>موسیقی</span>
        </button>

        <button
          type="button"
          onClick={toggleSfx}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
            sfxOn
              ? "border-[#2a3858] bg-[#0f1522]/90 text-white"
              : "border-[#232d45] bg-[#0b0f19]/80 text-[#6e7994]"
          }`}
        >
          {sfxOn ? (
            <Volume2 className="h-3.5 w-3.5" />
          ) : (
            <VolumeX className="h-3.5 w-3.5" />
          )}
          <span>افکت</span>
        </button>

        <button
          type="button"
          onClick={toggleFullscreen}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#2a3858] bg-[#0f1522]/90 px-3.5 py-1.5 text-xs font-bold text-white hover:border-[#3e527f]"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span>تمام‌صفحه</span>
        </button>

        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#2a3858] bg-[#0f1522]/90 px-3.5 py-1.5 text-xs font-bold text-white hover:border-[#3e527f]"
        >
          <HelpCircle className="h-3.5 w-3.5" />
          <span>راهنما</span>
        </button>

        {inArena && (
          <button
            type="button"
            onClick={returnToLobby}
            className="inline-flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/20 px-3.5 py-1.5 text-xs font-extrabold text-red-200 hover:bg-red-500/30"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>خروج از بازی</span>
          </button>
        )}
      </div>

      {/* Help Modal */}
      {helpOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="max-w-lg rounded-3xl border border-[#283655] bg-[#0f1522] p-6 text-right">
            <h2 className="mb-4 text-xl font-black text-white">
              راهنمای کنسول ۳بعدی (3DGame)
            </h2>
            <div className="space-y-3 text-xs leading-relaxed text-[#cbd5e1]">
              <p>
                <b className="text-[#22c55e]">۱. اتصال گوشی‌ها:</b> دوربین موبایل
                را روی QR صفحه بگیر یا در مرورگر گوشی وارد آدرس{" "}
                <code dir="ltr" className="text-white">
                  {padBaseUrl}
                </code>{" "}
                شو و کد ۶ رقمی اتاق را بزن (تا ۱۰ گوشی همزمان).
              </p>
              <p>
                <b className="text-[#fbbf24]">۲. گوشی ادمین (👑):</b> اولین گوشی
                متصل‌شده ادمین اتاق است؛ با جوی‌استیک بین بازی‌های سه‌بعدی حرکت
                می‌کند، با دکمه A بازی را شروع می‌کند و حتی حالت ماوس لمسی (🖱)
                دارد.
              </p>
              <p>
                <b className="text-[#38bdf8]">۳. بازی با کیبورد و بات:</b> حتی
                بدون گوشی هم می‌توانی با کلیدهای{" "}
                <code className="text-white">WASD</code> یا جهت‌نماها +{" "}
                <code className="text-white">Space (A)</code> و{" "}
                <code className="text-white">Shift (B)</code> مقابل بات‌های
                هوشمند بازی کنی!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="mt-5 w-full rounded-xl bg-[#22c55e] py-2.5 text-sm font-black text-[#041b0c]"
            >
              متوجه شدم
            </button>
          </div>
        </div>
      )}

      {/* Admin Remote Touchpad Virtual Cursor */}
      {vCursor.visible && (
        <div
          className="pointer-events-none fixed z-50 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#22c55e] shadow-[0_0_16px_#22c55e]"
          style={{ left: vCursor.x, top: vCursor.y }}
        />
      )}
    </div>
  );
}
