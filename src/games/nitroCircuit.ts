import * as THREE from "three";
import {
  BroadcastCamera3D,
  BurstSystem3D,
  buildSportsCar3D,
  createNameSprite,
  disposeObject3D,
  type Game3DInstance,
  type GameRuntimeBridge,
  setupArenaLighting,
} from "@/lib/engine/threeEngine";

interface Racer {
  id: number;
  name: string;
  color: string;
  isBot: boolean;
  root: THREE.Group;
  flame: THREE.Mesh;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  nitroFuel: number;
  laps: number;
  nextGate: number;
  progress: number;
  finishedAt: number | null;
  lastNa: number;
}

const TOTAL_LAPS = 3;
// Stadium oval track parameters: center straight + semicircular ends
const STRAIGHT_HALF = 11;
const TRACK_RADIUS = 10.5;
const TRACK_WIDTH = 6.4;

// 4 checkpoints around the counter-clockwise circuit
const GATES: Array<{ x: number; z: number }> = [
  { x: 4, z: TRACK_RADIUS }, // bottom straight (start/finish is x=0, z=+10.5 heading +X)
  { x: STRAIGHT_HALF + TRACK_RADIUS, z: 0 }, // right curve apex
  { x: -4, z: -TRACK_RADIUS }, // top straight
  { x: -(STRAIGHT_HALF + TRACK_RADIUS), z: 0 }, // left curve apex
];

function sampleStadiumCenterline(t: number): { x: number; z: number; tx: number; tz: number } {
  // Parameter t in [0, 1) counter-clockwise starting bottom-center heading +X
  const straightLen = STRAIGHT_HALF * 2;
  const curveLen = Math.PI * TRACK_RADIUS;
  const total = straightLen * 2 + curveLen * 2;
  let d = (((t % 1) + 1) % 1) * total;

  // Bottom straight left-to-right
  if (d < straightLen) {
    return { x: -STRAIGHT_HALF + d, z: TRACK_RADIUS, tx: 1, tz: 0 };
  }
  d -= straightLen;
  // Right semicircle (+Z to -Z around +STRAIGHT_HALF)
  if (d < curveLen) {
    const a = Math.PI / 2 - (d / curveLen) * Math.PI;
    return {
      x: STRAIGHT_HALF + Math.cos(a) * TRACK_RADIUS,
      z: Math.sin(a) * TRACK_RADIUS,
      tx: Math.sin(a),
      tz: -Math.cos(a),
    };
  }
  d -= curveLen;
  // Top straight right-to-left
  if (d < straightLen) {
    return { x: STRAIGHT_HALF - d, z: -TRACK_RADIUS, tx: -1, tz: 0 };
  }
  d -= straightLen;
  // Left semicircle (-Z to +Z around -STRAIGHT_HALF)
  const a = -Math.PI / 2 - (d / curveLen) * Math.PI;
  return {
    x: -STRAIGHT_HALF + Math.cos(a) * TRACK_RADIUS,
    z: Math.sin(a) * TRACK_RADIUS,
    tx: Math.sin(a),
    tz: -Math.cos(a),
  };
}

function closestTrackPoint(px: number, pz: number): {
  cx: number;
  cz: number;
  dist: number;
  nx: number;
  nz: number;
} {
  let cx = THREE.MathUtils.clamp(px, -STRAIGHT_HALF, STRAIGHT_HALF);
  let cz = 0;
  const dx = px - cx;
  const dz = pz - cz;
  const len = Math.hypot(dx, dz) || 0.0001;
  const nx = dx / len;
  const nz = dz / len;
  cx += nx * TRACK_RADIUS;
  cz += nz * TRACK_RADIUS;
  const offX = px - cx;
  const offZ = pz - cz;
  const dist = Math.hypot(offX, offZ);
  return {
    cx,
    cz,
    dist,
    nx: dist > 0.001 ? offX / dist : 0,
    nz: dist > 0.001 ? offZ / dist : 1,
  };
}

export class NitroCircuitGame implements Game3DInstance {
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private bridge!: GameRuntimeBridge;
  private camCtrl = new BroadcastCamera3D(27, 22, 0.9, 1.45);
  private bursts!: BurstSystem3D;
  private racers: Racer[] = [];
  private boostPads: Array<{ x: number; z: number; mesh: THREE.Mesh }> = [];
  private timeLeft = 110;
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
    setupArenaLighting(scene, 0x07101e, 45, 115);
    this.bursts = new BurstSystem3D(scene);

    // Grass infield & stadium floor
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 80),
      new THREE.MeshStandardMaterial({ color: 0x0f291e, roughness: 0.9 })
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.05;
    grass.receiveShadow = true;
    scene.add(grass);

    // Build 3D asphalt ribbon & red/white kerbs along stadium centerline
    const segs = 96;
    const asphaltMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.72,
      metalness: 0.1,
    });
    const redKerb = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
    const whiteKerb = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });

    for (let i = 0; i < segs; i++) {
      const p0 = sampleStadiumCenterline(i / segs);
      const p1 = sampleStadiumCenterline((i + 1) / segs);
      const segLen = Math.hypot(p1.x - p0.x, p1.z - p0.z) * 1.12;
      const angle = Math.atan2(p0.tx, p0.tz);

      const tile = new THREE.Mesh(
        new THREE.BoxGeometry(TRACK_WIDTH * 2, 0.12, segLen),
        asphaltMat
      );
      tile.position.set(p0.x, 0, p0.z);
      tile.rotation.y = angle;
      tile.receiveShadow = true;
      scene.add(tile);

      // Inner and outer 3D kerbs
      const kerbMat = i % 2 === 0 ? redKerb : whiteKerb;
      const nx = -p0.tz;
      const nz = p0.tx;
      for (const side of [-1, 1]) {
        const kb = new THREE.Mesh(
          new THREE.BoxGeometry(0.55, 0.22, segLen * 0.96),
          kerbMat
        );
        kb.position.set(
          p0.x + nx * side * (TRACK_WIDTH + 0.2),
          0.08,
          p0.z + nz * side * (TRACK_WIDTH + 0.2)
        );
        kb.rotation.y = angle;
        kb.castShadow = true;
        scene.add(kb);
      }
    }

    // Start / Finish 3D Gantry Arch at (0, z = TRACK_RADIUS)
    const gantry = new THREE.Group();
    gantry.position.set(0, 0, TRACK_RADIUS);
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.5,
      roughness: 0.3,
    });
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.32, 5.2, 12),
        pillarMat
      );
      post.position.set(0, 2.6, side * (TRACK_WIDTH + 0.6));
      post.castShadow = true;
      gantry.add(post);
    }
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 1.1, TRACK_WIDTH * 2 + 1.6),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        emissive: 0x22c55e,
        emissiveIntensity: 0.35,
      })
    );
    banner.position.set(0, 4.9, 0);
    gantry.add(banner);

    // Checker line on asphalt
    const startLine = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.14, TRACK_WIDTH * 1.95),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc })
    );
    startLine.position.set(0, 0.02, 0);
    gantry.add(startLine);
    scene.add(gantry);

    // Glowing cyan 3D Boost Pads on track
    const padTs = [0.16, 0.42, 0.66, 0.91];
    for (const pt of padTs) {
      const sp = sampleStadiumCenterline(pt);
      const padMesh = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.16, 2.6),
        new THREE.MeshStandardMaterial({
          color: 0x06b6d4,
          emissive: 0x22d3ee,
          emissiveIntensity: 0.8,
        })
      );
      padMesh.position.set(sp.x, 0.03, sp.z);
      padMesh.rotation.y = Math.atan2(sp.tx, sp.tz);
      scene.add(padMesh);
      this.boostPads.push({ x: sp.x, z: sp.z, mesh: padMesh });
    }

    // Spawn racers on 2-column starting grid behind x = -1.5, z = TRACK_RADIUS
    this.racers = bridge.players.map((p, idx) => {
      const { root, flame } = buildSportsCar3D(p.color);
      const label = createNameSprite(p.name, p.color);
      label.position.set(0, 1.85, 0);
      root.add(label);

      const row = Math.floor(idx / 2);
      const col = idx % 2;
      const sx = -2.2 - row * 2.5;
      const sz = TRACK_RADIUS + (col === 0 ? -1.7 : 1.7);
      root.position.set(sx, 0.06, sz);
      root.rotation.y = Math.PI / 2; // facing +X
      scene.add(root);

      return {
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: !!p.isBot,
        root,
        flame,
        x: sx,
        z: sz,
        vx: 0,
        vz: 0,
        heading: Math.PI / 2,
        nitroFuel: 100,
        laps: 0,
        nextGate: 0,
        progress: 0,
        finishedAt: null,
        lastNa: 0,
      };
    });
  }

  public update(dt: number, elapsed: number) {
    if (this.finished) return;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    for (const pad of this.boostPads) {
      const mat = pad.mesh.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.65 + Math.sin(elapsed * 6) * 0.3;
    }

    for (const r of this.racers) {
      let ix = 0;
      let iy = 0;
      let boostPressed = false;
      let driftPressed = false;

      if (r.isBot) {
        // AI follows gates smoothly around stadium oval
        const gate = GATES[r.nextGate];
        const gx = gate.x - r.x;
        const gz = gate.z - r.z;
        const d = Math.hypot(gx, gz) || 1;
        ix = gx / d;
        iy = gz / d;
        // Slight lane offset per bot ID so bots race side-by-side instead of single-file
        const perpX = -iy;
        const perpZ = ix;
        const lane = ((r.id % 3) - 1) * 0.22;
        ix += perpX * lane;
        iy += perpZ * lane;
        boostPressed = r.nitroFuel > 55 && Math.sin(elapsed * 1.7 + r.id) > 0.45;
      } else {
        const inp = this.bridge.getInput(r.id);
        ix = inp.x;
        iy = inp.y;
        boostPressed = inp.a;
        driftPressed = inp.b;
        if (inp.na !== r.lastNa) {
          r.lastNa = inp.na;
          if (r.nitroFuel > 15) this.bridge.playSfx("boost");
        }
      }

      const mag = Math.hypot(ix, iy);
      const usingNitro = boostPressed && r.nitroFuel > 4 && mag > 0.1;
      if (usingNitro) {
        r.nitroFuel = Math.max(0, r.nitroFuel - dt * 42);
      } else {
        r.nitroFuel = Math.min(100, r.nitroFuel + dt * 18);
      }
      r.flame.visible = usingNitro;

      const accel = (usingNitro ? 40 : 25) * (r.isBot ? 0.93 : 1);
      if (mag > 0.08) {
        const nx = ix / Math.max(1, mag);
        const nz = iy / Math.max(1, mag);
        r.vx += nx * accel * dt;
        r.vz += nz * accel * dt;
      }

      // Boost pad hit
      for (const pad of this.boostPads) {
        if (Math.hypot(r.x - pad.x, r.z - pad.z) < 2.2) {
          const sp = Math.hypot(r.vx, r.vz) || 1;
          r.vx += (r.vx / sp) * 28 * dt + 0.1;
          r.vz += (r.vz / sp) * 28 * dt;
          r.nitroFuel = Math.min(100, r.nitroFuel + 35 * dt);
        }
      }

      // Off-track grass drag & barrier bounce
      const tp = closestTrackPoint(r.x, r.z);
      const offRoad = tp.dist > TRACK_WIDTH - 0.3;
      const drag = driftPressed ? 2.1 : offRoad ? 4.8 : 2.55;
      r.vx *= Math.exp(-drag * dt);
      r.vz *= Math.exp(-drag * dt);

      if (tp.dist > TRACK_WIDTH + 1.4) {
        // Elastic barrier guardrail keep-in
        r.x = tp.cx + tp.nx * (TRACK_WIDTH + 1.35);
        r.z = tp.cz + tp.nz * (TRACK_WIDTH + 1.35);
        const dot = r.vx * tp.nx + r.vz * tp.nz;
        if (dot > 0) {
          r.vx -= 1.5 * dot * tp.nx;
          r.vz -= 1.5 * dot * tp.nz;
        }
      }

      r.x += r.vx * dt;
      r.z += r.vz * dt;

      const spd = Math.hypot(r.vx, r.vz);
      if (spd > 0.6) {
        const targetHeading = Math.atan2(r.vx, r.vz);
        let diff = targetHeading - r.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        r.heading += diff * Math.min(1, dt * 11);
      }

      r.root.position.set(r.x, 0.06, r.z);
      r.root.rotation.y = r.heading;

      if (usingNitro && Math.random() < 0.45) {
        this.bursts.emitBurst(
          new THREE.Vector3(
            r.x - Math.sin(r.heading) * 1.4,
            0.35,
            r.z - Math.cos(r.heading) * 1.4
          ),
          0x38bdf8,
          2,
          3.5,
          2
        );
      }

      // Checkpoint & Lap progression
      const gate = GATES[r.nextGate];
      if (Math.hypot(r.x - gate.x, r.z - gate.z) < 7.8) {
        r.nextGate = (r.nextGate + 1) % GATES.length;
        if (r.nextGate === 1 && r.laps >= 0) {
          // Passed gate 0; if completed full cycle (0 -> 1 -> 2 -> 3 -> 0)
        }
        if (r.nextGate === 0) {
          // All 4 checkpoints visited, ready to cross finish line at x >= 0, z > 3
        }
      }

      // Finish line crossing check after visiting all gates (nextGate wrapped to 0 and progress > 0)
      const gateScore = r.laps * 4 + (r.nextGate === 0 && r.progress % 4 >= 3 ? 4 : r.nextGate);
      if (gateScore > r.progress) {
        r.progress = gateScore;
      }
      if (r.progress >= (r.laps + 1) * 4 && r.x >= -0.5 && r.z > 2) {
        r.laps++;
        this.bridge.playSfx("score");
        this.bridge.vibrate(r.id, 65);
        this.bursts.emitShockwave(r.root.position, r.color, 3.8, 0.45);
        if (r.laps >= TOTAL_LAPS && r.finishedAt === null) {
          r.finishedAt = elapsed;
          this.finishRace();
          return;
        }
      }
    }

    // Car-to-car 3D bumper collisions
    for (let i = 0; i < this.racers.length; i++) {
      for (let j = i + 1; j < this.racers.length; j++) {
        const a = this.racers[i];
        const b = this.racers[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < 1.85) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = (1.85 - dist) * 0.5;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;

          const relVx = a.vx - b.vx;
          const relVz = a.vz - b.vz;
          const impact = relVx * nx + relVz * nz;
          if (impact > 0) {
            a.vx -= nx * impact * 0.85;
            a.vz -= nz * impact * 0.85;
            b.vx += nx * impact * 0.85;
            b.vz += nz * impact * 0.85;
            if (impact > 4.5) {
              this.bridge.vibrate(a.id, 35);
              this.bridge.vibrate(b.id, 35);
              this.bursts.emitBurst(
                new THREE.Vector3((a.x + b.x) / 2, 0.5, (a.z + b.z) / 2),
                0xfacc15,
                5,
                5,
                14
              );
            }
          }
        }
      }
    }

    this.bursts.update(dt);
    this.camCtrl.update(
      this.camera,
      this.racers.map((r) => r.root.position),
      dt
    );

    this.hudTimer += dt;
    if (this.hudTimer >= 0.14) {
      this.hudTimer = 0;
      const sorted = [...this.racers].sort((a, b) => b.progress - a.progress);
      this.bridge.onHudUpdate({
        timeLeftSec: Math.ceil(this.timeLeft),
        statusText: `مسابقه ${TOTAL_LAPS} دور`,
        subText: "از پدهای فیروزه‌ای رد شو و با A نیترو بزن!",
        rows: sorted.map((r) => ({
          id: r.id,
          name: r.name,
          color: r.color,
          score: r.laps,
          badge: `دور ${Math.min(TOTAL_LAPS, r.laps + 1)}/${TOTAL_LAPS}`,
          isBot: r.isBot,
        })),
      });
    }

    if (this.timeLeft <= 0) {
      this.finishRace();
    }
  }

  private finishRace() {
    if (this.finished) return;
    this.finished = true;
    this.bridge.playSfx("win");
    const sorted = [...this.racers].sort((a, b) => {
      if (a.finishedAt !== null && b.finishedAt !== null) {
        return a.finishedAt - b.finishedAt;
      }
      if (a.finishedAt !== null) return -1;
      if (b.finishedAt !== null) return 1;
      return b.progress - a.progress;
    });
    const winner = sorted[0];
    this.bridge.onFinish({
      winnerName: winner.name,
      winnerColor: winner.color,
      subtitle: `قهرمان پیست نیترو با ثبت ${winner.laps} دور کامل!`,
      rows: sorted.map((r) => ({
        id: r.id,
        name: r.name,
        color: r.color,
        score: r.laps,
        badge: `${r.laps} دور`,
        isBot: r.isBot,
      })),
    });
  }

  public dispose() {
    this.bursts.dispose();
    disposeObject3D(this.scene);
  }
}
