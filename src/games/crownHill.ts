import * as THREE from "three";
import {
  BroadcastCamera3D,
  BurstSystem3D,
  buildRunnerBot3D,
  createNameSprite,
  disposeObject3D,
  type Game3DInstance,
  type GameRuntimeBridge,
  setupArenaLighting,
} from "@/lib/engine/threeEngine";

interface Challenger {
  id: number;
  name: string;
  color: string;
  isBot: boolean;
  root: THREE.Group;
  crown: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  grounded: boolean;
  score: number;
  blastCd: number;
  lastNa: number;
  lastNb: number;
}

const HILL_SPOTS: Array<{ x: number; z: number }> = [
  { x: 0, z: 0 }, // Top apex of stepped pyramid!
  { x: -8, z: -8 },
  { x: 8, z: 8 },
  { x: 8, z: -8 },
  { x: -8, z: 8 },
];

function templeFloorHeight(x: number, z: number): number {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const m = Math.max(ax, az);
  if (m < 3.6) return 2.2; // Apex altar
  if (m < 7.2) return 1.1; // Mid terrace
  return 0.0; // Base courtyard
}

export class CrownHillGame implements Game3DInstance {
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private bridge!: GameRuntimeBridge;
  private camCtrl = new BroadcastCamera3D(25, 20, 0.9, 1.3);
  private bursts!: BurstSystem3D;
  private challengers: Challenger[] = [];
  private beamGroup!: THREE.Group;
  private spotIdx = 0;
  private spotTimer = 16;
  private zoneX = 0;
  private zoneZ = 0;
  private timeLeft = 80;
  private finished = false;
  private hudTimer = 0;

  public init(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    bridge: GameRuntimeBridge
  ) {
    this.scene = scene;
    this.camera = camera;
    this.bridge = bridge;
    setupArenaLighting(scene, 0x100d1a, 38, 105);
    this.bursts = new BurstSystem3D(scene);

    // Base courtyard + stepped 3D Golden Temple Pyramid
    const tiers: Array<{ w: number; h: number; y: number; col: number }> = [
      { w: 30, h: 0.6, y: -0.3, col: 0x1e293b },
      { w: 14.4, h: 1.1, y: 0.55, col: 0x334155 },
      { w: 7.2, h: 1.1, y: 1.65, col: 0x475569 },
    ];
    for (const t of tiers) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(t.w, t.h, t.w),
        new THREE.MeshStandardMaterial({
          color: t.col,
          roughness: 0.55,
          metalness: 0.25,
        })
      );
      m.position.y = t.y;
      m.receiveShadow = true;
      m.castShadow = true;
      scene.add(m);
    }

    // Golden Zone Beam & Spinning Giant Crown
    this.beamGroup = new THREE.Group();
    const beamCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.2, 9, 28, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
      })
    );
    beamCyl.position.y = 4.5;
    this.beamGroup.add(beamCyl);

    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(2.85, 3.25, 32),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = 0.05;
    this.beamGroup.add(floorRing);
    scene.add(this.beamGroup);
    this.applyHillSpot(0);

    // Spawn challengers around courtyard
    const n = bridge.players.length;
    this.challengers = bridge.players.map((p, idx) => {
      const { root, crown } = buildRunnerBot3D(p.color);
      const label = createNameSprite(p.name, p.color);
      label.position.set(0, 2.35, 0);
      root.add(label);

      const a = (idx / Math.max(1, n)) * Math.PI * 2;
      const sx = Math.cos(a) * 11.5;
      const sz = Math.sin(a) * 11.5;
      root.position.set(sx, 0, sz);
      scene.add(root);

      return {
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: !!p.isBot,
        root,
        crown,
        x: sx,
        y: 0,
        z: sz,
        vx: 0,
        vy: 0,
        vz: 0,
        heading: Math.atan2(-sx, -sz),
        grounded: true,
        score: 0,
        blastCd: 0,
        lastNa: 0,
        lastNb: 0,
      };
    });
  }

  private applyHillSpot(idx: number) {
    const spot = HILL_SPOTS[idx % HILL_SPOTS.length];
    this.zoneX = spot.x;
    this.zoneZ = spot.z;
    const h = templeFloorHeight(spot.x, spot.z);
    this.beamGroup.position.set(spot.x, h, spot.z);
  }

  public update(dt: number, _elapsed: number) {
    if (this.finished) return;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    this.spotTimer -= dt;
    if (this.spotTimer <= 0) {
      this.spotTimer = 16;
      this.spotIdx = (this.spotIdx + 1) % HILL_SPOTS.length;
      this.applyHillSpot(this.spotIdx);
      this.bridge.playSfx("score");
    }

    for (const c of this.challengers) {
      c.blastCd = Math.max(0, c.blastCd - dt);

      let ix = 0;
      let iy = 0;
      let blast = false;
      let jump = false;

      if (c.isBot) {
        const dx = this.zoneX - c.x;
        const dz = this.zoneZ - c.z;
        const d = Math.hypot(dx, dz);
        if (d > 1.4) {
          ix = dx / d;
          iy = dz / d;
          // Jump when climbing temple steps
          const aheadH = templeFloorHeight(c.x + ix * 1.1, c.z + iy * 1.1);
          if (aheadH > c.y + 0.3 && c.grounded) jump = true;
        } else {
          // Inside golden zone — blast nearby rivals!
          for (const other of this.challengers) {
            if (other.id !== c.id && Math.hypot(other.x - c.x, other.z - c.z) < 3.4) {
              if (c.blastCd <= 0) blast = true;
            }
          }
        }
      } else {
        const inp = this.bridge.getInput(c.id);
        ix = inp.x;
        iy = inp.y;
        if (inp.na !== c.lastNa) {
          c.lastNa = inp.na;
          blast = true;
        }
        if (inp.nb !== c.lastNb) {
          c.lastNb = inp.nb;
          jump = true;
        }
      }

      const mag = Math.hypot(ix, iy);
      if (mag > 0.08) {
        const nx = ix / Math.max(1, mag);
        const nz = iy / Math.max(1, mag);
        c.vx += nx * 34 * dt;
        c.vz += nz * 34 * dt;
        c.heading = Math.atan2(nx, nz);
      }

      if (jump && c.grounded) {
        c.vy = 9.2;
        c.grounded = false;
        this.bridge.playSfx("jump");
      }

      if (blast && c.blastCd <= 0) {
        c.blastCd = 2.2;
        this.bridge.playSfx("boom");
        this.bridge.vibrate(c.id, 45);
        this.bursts.emitShockwave(c.root.position, 0xfacc15, 4.4, 0.34);

        for (const other of this.challengers) {
          if (other.id === c.id) continue;
          const dx = other.x - c.x;
          const dz = other.z - c.z;
          const d = Math.hypot(dx, dz);
          if (d < 4.2) {
            const nx = d > 0.01 ? dx / d : 1;
            const nz = d > 0.01 ? dz / d : 0;
            other.vx += nx * 19;
            other.vz += nz * 19;
            other.vy = 5.5;
            other.grounded = false;
            this.bridge.vibrate(other.id, 75);
          }
        }
      }

      c.vy -= 24 * dt;
      c.vx *= Math.exp(-3.8 * dt);
      c.vz *= Math.exp(-3.8 * dt);

      const nextX = THREE.MathUtils.clamp(c.x + c.vx * dt, -14, 14);
      const nextZ = THREE.MathUtils.clamp(c.z + c.vz * dt, -14, 14);
      const targetFloor = templeFloorHeight(nextX, nextZ);

      // Step blocking unless player jumps high enough (auto-step small edges <= 0.35, jump required for 1.1m terrace)
      if (targetFloor <= c.y + 0.45) {
        c.x = nextX;
        c.z = nextZ;
      } else {
        c.vx *= -0.3;
        c.vz *= -0.3;
      }

      c.y += c.vy * dt;
      const floorNow = templeFloorHeight(c.x, c.z);
      if (c.y <= floorNow) {
        c.y = floorNow;
        c.vy = 0;
        c.grounded = true;
      }

      // Score accumulation inside Golden Crown Beam!
      if (Math.hypot(c.x - this.zoneX, c.z - this.zoneZ) < 3.2) {
        c.score = Math.min(100, c.score + dt * 6.2);
        if (c.score >= 100) {
          this.finishMatch();
          return;
        }
      }

      c.root.position.set(c.x, c.y, c.z);
      c.root.rotation.y = c.heading;
      c.crown.rotation.y += dt * 3.5;
    }

    // Highlight leader with floating 3D golden crown!
    let topId = -1;
    let topScore = 0.5;
    for (const c of this.challengers) {
      if (c.score > topScore) {
        topScore = c.score;
        topId = c.id;
      }
    }
    for (const c of this.challengers) {
      c.crown.visible = c.id === topId;
    }

    this.bursts.update(dt);
    this.camCtrl.update(
      this.camera,
      [this.beamGroup.position, ...this.challengers.map((c) => c.root.position)],
      dt
    );

    this.hudTimer += dt;
    if (this.hudTimer >= 0.15) {
      this.hudTimer = 0;
      const sorted = [...this.challengers].sort((a, b) => b.score - a.score);
      this.bridge.onHudUpdate({
        timeLeftSec: Math.ceil(this.timeLeft),
        statusText: "فتح پرتو طلایی تا ۱۰۰٪",
        subText: "با B از پله‌ها بپر و با A رقبا را از حلقه پرت کن!",
        rows: sorted.map((c) => ({
          id: c.id,
          name: c.name,
          color: c.color,
          score: Math.floor(c.score),
          badge: `${Math.floor(c.score)}%`,
          isBot: c.isBot,
        })),
      });
    }

    if (this.timeLeft <= 0) {
      this.finishMatch();
    }
  }

  private finishMatch() {
    if (this.finished) return;
    this.finished = true;
    this.bridge.playSfx("win");
    const sorted = [...this.challengers].sort((a, b) => b.score - a.score);
    const winner = sorted[0];
    this.bridge.onFinish({
      winnerName: winner.name,
      winnerColor: winner.color,
      subtitle: `پادشاه معبد طلایی با ${Math.floor(winner.score)}% تصاحب تاج!`,
      rows: sorted.map((c) => ({
        id: c.id,
        name: c.name,
        color: c.color,
        score: Math.floor(c.score),
        badge: `${Math.floor(c.score)}%`,
        isBot: c.isBot,
      })),
    });
  }

  public dispose() {
    this.bursts.dispose();
    disposeObject3D(this.scene);
  }
}
