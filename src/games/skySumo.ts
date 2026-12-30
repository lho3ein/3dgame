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

interface SumoCar {
  id: number;
  name: string;
  color: string;
  isBot: boolean;
  root: THREE.Group;
  flame: THREE.Mesh;
  shieldMesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  alive: boolean;
  kills: number;
  lastHitBy: number | null;
  dashCd: number;
  lastNa: number;
  survivedSec: number;
}

export class SkySumoGame implements Game3DInstance {
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private bridge!: GameRuntimeBridge;
  private camCtrl = new BroadcastCamera3D(24, 19, 0.85, 1.35);
  private bursts!: BurstSystem3D;
  private cars: SumoCar[] = [];
  private outerRing!: THREE.Mesh;
  private midRing!: THREE.Mesh;
  private arenaRadius = 14.5;
  private timeLeft = 75;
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
    setupArenaLighting(scene, 0x16090d, 35, 95);
    this.bursts = new BurstSystem3D(scene);

    // Glowing volcanic lava sea below platform
    const lava = new THREE.Mesh(
      new THREE.PlaneGeometry(130, 130),
      new THREE.MeshStandardMaterial({
        color: 0x7f1d1d,
        emissive: 0xdc2626,
        emissiveIntensity: 0.45,
        roughness: 0.6,
      })
    );
    lava.rotation.x = -Math.PI / 2;
    lava.position.y = -7;
    scene.add(lava);

    // Core inner cylinder (radius 8.5 — never falls)
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 7.6, 1.8, 32),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.55,
        metalness: 0.25,
      })
    );
    core.position.y = -0.9;
    core.receiveShadow = true;
    scene.add(core);

    // Center golden sumo ring line
    const innerLine = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 4.5, 36),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide })
    );
    innerLine.rotation.x = -Math.PI / 2;
    innerLine.position.y = 0.03;
    scene.add(innerLine);

    // Mid ring (8.5 -> 11.5, drops at 45s)
    const midGeo = new THREE.RingGeometry(8.5, 11.5, 36);
    midGeo.rotateX(-Math.PI / 2);
    this.midRing = new THREE.Mesh(
      midGeo,
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.5,
        side: THREE.DoubleSide,
      })
    );
    this.midRing.position.y = 0.01;
    this.midRing.receiveShadow = true;
    scene.add(this.midRing);

    // Outer ring (11.5 -> 14.5, drops at 22s)
    const outerGeo = new THREE.RingGeometry(11.5, 14.5, 36);
    outerGeo.rotateX(-Math.PI / 2);
    this.outerRing = new THREE.Mesh(
      outerGeo,
      new THREE.MeshStandardMaterial({
        color: 0x475569,
        roughness: 0.5,
        side: THREE.DoubleSide,
      })
    );
    this.outerRing.position.y = 0.015;
    this.outerRing.receiveShadow = true;
    scene.add(this.outerRing);

    // Spawn bumper cars in a circle facing inward
    const n = bridge.players.length;
    this.cars = bridge.players.map((p, idx) => {
      const { root, flame, shieldMesh } = buildSportsCar3D(p.color);
      const label = createNameSprite(p.name, p.color);
      label.position.set(0, 1.85, 0);
      root.add(label);

      const angle = (idx / Math.max(1, n)) * Math.PI * 2;
      const sx = Math.cos(angle) * 6.5;
      const sz = Math.sin(angle) * 6.5;
      const heading = Math.atan2(-sx, -sz);
      root.position.set(sx, 0.05, sz);
      root.rotation.y = heading;
      scene.add(root);

      return {
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: !!p.isBot,
        root,
        flame,
        shieldMesh,
        x: sx,
        y: 0.05,
        z: sz,
        vx: 0,
        vy: 0,
        vz: 0,
        heading,
        alive: true,
        kills: 0,
        lastHitBy: null,
        dashCd: 0,
        lastNa: 0,
        survivedSec: 0,
      };
    });
  }

  public update(dt: number, elapsed: number) {
    if (this.finished) return;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    // Progressive shrinking platform!
    if (elapsed > 18 && elapsed <= 22) {
      const mat = this.outerRing.material as THREE.MeshStandardMaterial;
      mat.emissive.setHex(Math.sin(elapsed * 18) > 0 ? 0xef4444 : 0x000000);
      mat.emissiveIntensity = 0.7;
    } else if (elapsed > 22) {
      this.arenaRadius = Math.min(this.arenaRadius, 11.5);
      this.outerRing.position.y -= dt * 11;
    }

    if (elapsed > 40 && elapsed <= 44) {
      const mat = this.midRing.material as THREE.MeshStandardMaterial;
      mat.emissive.setHex(Math.sin(elapsed * 18) > 0 ? 0xef4444 : 0x000000);
      mat.emissiveIntensity = 0.7;
    } else if (elapsed > 44) {
      this.arenaRadius = 8.5;
      this.midRing.position.y -= dt * 11;
    }

    const aliveCars = this.cars.filter((c) => c.alive);

    for (const c of this.cars) {
      if (!c.alive) {
        if (c.y > -7.5) {
          c.vy -= 24 * dt;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.z += c.vz * dt;
          c.root.position.set(c.x, c.y, c.z);
          c.root.rotation.x += dt * 4;
          c.root.rotation.z += dt * 3;
        } else {
          c.root.visible = false;
        }
        continue;
      }

      c.survivedSec = elapsed;
      c.dashCd = Math.max(0, c.dashCd - dt);

      let ix = 0;
      let iy = 0;
      let triggerDash = false;
      let anchorHold = false;

      if (c.isBot) {
        const distCenter = Math.hypot(c.x, c.z);
        if (distCenter > this.arenaRadius * 0.68) {
          // Urgent return to center!
          ix = -c.x / distCenter;
          iy = -c.z / distCenter;
        } else {
          // Target nearest rival
          let nearest: SumoCar | null = null;
          let bestD = Infinity;
          for (const other of aliveCars) {
            if (other.id === c.id) continue;
            const d = Math.hypot(other.x - c.x, other.z - c.z);
            if (d < bestD) {
              bestD = d;
              nearest = other;
            }
          }
          if (nearest) {
            ix = (nearest.x - c.x) / Math.max(1, bestD);
            iy = (nearest.z - c.z) / Math.max(1, bestD);
            if (bestD < 4.2 && c.dashCd <= 0 && distCenter < this.arenaRadius * 0.55) {
              triggerDash = true;
            }
          }
        }
      } else {
        const inp = this.bridge.getInput(c.id);
        ix = inp.x;
        iy = inp.y;
        anchorHold = inp.b;
        if (inp.na !== c.lastNa) {
          c.lastNa = inp.na;
          if (c.dashCd <= 0) triggerDash = true;
        }
      }

      c.shieldMesh.visible = anchorHold;
      const mag = Math.hypot(ix, iy);
      if (mag > 0.08) {
        const nx = ix / Math.max(1, mag);
        const nz = iy / Math.max(1, mag);
        const accel = anchorHold ? 12 : 27;
        c.vx += nx * accel * dt;
        c.vz += nz * accel * dt;
        c.heading = Math.atan2(nx, nz);
      }

      if (triggerDash && c.dashCd <= 0) {
        c.dashCd = 1.45;
        const dx = Math.sin(c.heading);
        const dz = Math.cos(c.heading);
        c.vx += dx * 18.5;
        c.vz += dz * 18.5;
        this.bridge.playSfx("boost");
        this.bridge.vibrate(c.id, 40);
        this.bursts.emitShockwave(c.root.position, c.color, 3.2, 0.3);
      }

      c.flame.visible = c.dashCd > 1.1;
      const drag = anchorHold ? 5.5 : 2.1;
      c.vx *= Math.exp(-drag * dt);
      c.vz *= Math.exp(-drag * dt);

      c.x += c.vx * dt;
      c.z += c.vz * dt;
      c.root.position.set(c.x, 0.05, c.z);
      c.root.rotation.y = c.heading;

      // Ring-out check!
      if (Math.hypot(c.x, c.z) > this.arenaRadius + 0.45) {
        c.alive = false;
        c.vy = -2;
        this.bridge.playSfx("fall");
        this.bridge.vibrate(c.id, 130);
        this.camCtrl.addShake(0.45);
        this.bursts.emitBurst(new THREE.Vector3(c.x, 0.3, c.z), c.color, 18, 8, 12);
        if (c.lastHitBy !== null) {
          const killer = this.cars.find((k) => k.id === c.lastHitBy);
          if (killer) {
            killer.kills++;
            this.bridge.playSfx("score");
          }
        }
      }
    }

    // High-energy Sumo bumper collisions
    const active = this.cars.filter((c) => c.alive);
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i];
        const b = active[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.001 && dist < 1.95) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = (1.95 - dist) * 0.5;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;

          const massA = a.shieldMesh.visible ? 2.2 : 1.0;
          const massB = b.shieldMesh.visible ? 2.2 : 1.0;
          const boostA = a.dashCd > 1.05 ? 1.65 : 1.15;
          const boostB = b.dashCd > 1.05 ? 1.65 : 1.15;

          const relVx = a.vx - b.vx;
          const relVz = a.vz - b.vz;
          const sepVel = relVx * nx + relVz * nz;
          if (sepVel > -2) {
            const impulse = Math.max(8, sepVel * 1.45);
            a.vx -= (nx * impulse * boostB) / massA;
            a.vz -= (nz * impulse * boostB) / massA;
            b.vx += (nx * impulse * boostA) / massB;
            b.vz += (nz * impulse * boostA) / massB;

            a.lastHitBy = b.id;
            b.lastHitBy = a.id;
            this.bridge.playSfx("hit");
            this.bridge.vibrate(a.id, 55);
            this.bridge.vibrate(b.id, 55);
            this.camCtrl.addShake(0.28);
            const mid = new THREE.Vector3((a.x + b.x) / 2, 0.5, (a.z + b.z) / 2);
            this.bursts.emitBurst(mid, 0xfbbf24, 10, 7, 15);
            this.bursts.emitShockwave(mid, 0xf59e0b, 2.8, 0.25);
          }
        }
      }
    }

    this.bursts.update(dt);
    this.camCtrl.update(
      this.camera,
      (active.length > 0 ? active : this.cars).map((c) => c.root.position),
      dt
    );

    this.hudTimer += dt;
    if (this.hudTimer >= 0.14) {
      this.hudTimer = 0;
      const sorted = [...this.cars].sort(
        (a, b) =>
          Number(b.alive) - Number(a.alive) ||
          b.kills - a.kills ||
          b.survivedSec - a.survivedSec
      );
      this.bridge.onHudUpdate({
        timeLeftSec: Math.ceil(this.timeLeft),
        statusText: `بازمانده‌ها: ${active.length} از ${this.cars.length}`,
        subText:
          this.arenaRadius < 14
            ? "هشدار: سکوی نبرد کوچک شده است!"
            : "با A ضربه دش بزن و بقیه را پرت کن!",
        rows: sorted.map((c) => ({
          id: c.id,
          name: c.name,
          color: c.color,
          score: c.kills,
          badge: c.alive ? `زنده • ${c.kills} پرتاب` : "حذف شد",
          alive: c.alive,
          isBot: c.isBot,
        })),
      });
    }

    if ((this.cars.length > 1 && active.length <= 1) || this.timeLeft <= 0) {
      this.finishMatch();
    }
  }

  private finishMatch() {
    if (this.finished) return;
    this.finished = true;
    this.bridge.playSfx("win");
    const sorted = [...this.cars].sort(
      (a, b) =>
        Number(b.alive) - Number(a.alive) ||
        b.kills - a.kills ||
        b.survivedSec - a.survivedSec
    );
    const winner = sorted[0];
    this.bridge.onFinish({
      winnerName: winner.name,
      winnerColor: winner.color,
      subtitle: `پادشاه سکوی سومو با ${winner.kills} پرتاب موفق!`,
      rows: sorted.map((c) => ({
        id: c.id,
        name: c.name,
        color: c.color,
        score: c.kills,
        badge: c.alive ? "بازمانده نهایی" : `${c.kills} پرتاب`,
        isBot: c.isBot,
      })),
    });
  }

  public dispose() {
    this.bursts.dispose();
    disposeObject3D(this.scene);
  }
}
