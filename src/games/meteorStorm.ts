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

interface Survivor {
  id: number;
  name: string;
  color: string;
  isBot: boolean;
  root: THREE.Group;
  shieldMesh: THREE.Mesh;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  hp: number;
  points: number;
  dashCd: number;
  shieldTimer: number;
  shieldCd: number;
  alive: boolean;
  lastNa: number;
  lastNb: number;
}

interface Meteor {
  tx: number;
  tz: number;
  radius: number;
  timer: number;
  fallDur: number;
  rockMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
}

const ISLAND_R = 14.5;

export class MeteorStormGame implements Game3DInstance {
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private bridge!: GameRuntimeBridge;
  private camCtrl = new BroadcastCamera3D(26, 20, 0.9, 1.3);
  private bursts!: BurstSystem3D;
  private survivors: Survivor[] = [];
  private meteors: Meteor[] = [];
  private crystalMesh!: THREE.Mesh;
  private crystalX = 5;
  private crystalZ = 0;
  private spawnTimer = 0.6;
  private rockGeo = new THREE.DodecahedronGeometry(0.95, 0);
  private ringGeo = new THREE.RingGeometry(0.15, 1.0, 28);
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
    setupArenaLighting(scene, 0x120817, 38, 100);
    this.bursts = new BurstSystem3D(scene);
    this.ringGeo.rotateX(-Math.PI / 2);

    // Space crater island
    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(ISLAND_R, ISLAND_R * 0.82, 2.2, 40),
      new THREE.MeshStandardMaterial({
        color: 0x1f2937,
        roughness: 0.72,
        metalness: 0.15,
      })
    );
    island.position.y = -1.1;
    island.receiveShadow = true;
    scene.add(island);

    const rimRing = new THREE.Mesh(
      new THREE.RingGeometry(ISLAND_R - 0.35, ISLAND_R, 48),
      new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide })
    );
    rimRing.rotation.x = -Math.PI / 2;
    rimRing.position.y = 0.02;
    scene.add(rimRing);

    // Collectible Golden Energy Crystal
    this.crystalMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.75, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.7,
        metalness: 0.6,
        roughness: 0.15,
      })
    );
    this.relocateCrystal();
    scene.add(this.crystalMesh);

    const n = bridge.players.length;
    this.survivors = bridge.players.map((p, idx) => {
      const { root, shieldMesh } = buildRunnerBot3D(p.color);
      const label = createNameSprite(p.name, p.color);
      label.position.set(0, 2.2, 0);
      root.add(label);

      const a = (idx / Math.max(1, n)) * Math.PI * 2;
      const sx = Math.cos(a) * 5.5;
      const sz = Math.sin(a) * 5.5;
      root.position.set(sx, 0, sz);
      scene.add(root);

      return {
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: !!p.isBot,
        root,
        shieldMesh,
        x: sx,
        z: sz,
        vx: 0,
        vz: 0,
        heading: 0,
        hp: 3,
        points: 0,
        dashCd: 0,
        shieldTimer: 0,
        shieldCd: 0,
        alive: true,
        lastNa: 0,
        lastNb: 0,
      };
    });
  }

  private relocateCrystal() {
    const a = Math.random() * Math.PI * 2;
    const r = 2 + Math.random() * (ISLAND_R - 4);
    this.crystalX = Math.cos(a) * r;
    this.crystalZ = Math.sin(a) * r;
    this.crystalMesh.position.set(this.crystalX, 1.0, this.crystalZ);
  }

  private spawnMeteor(intensity: number) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * (ISLAND_R - 1.5);
    const tx = Math.cos(a) * r;
    const tz = Math.sin(a) * r;
    const radius = 2.4 + Math.random() * 1.3;
    const fallDur = Math.max(0.85, 1.45 - intensity * 0.35);

    const rockMesh = new THREE.Mesh(
      this.rockGeo,
      new THREE.MeshStandardMaterial({
        color: 0x7c2d12,
        emissive: 0xf97316,
        emissiveIntensity: 0.9,
        roughness: 0.5,
      })
    );
    rockMesh.position.set(tx - 6, 22, tz - 5);
    this.scene.add(rockMesh);

    const ringMesh = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
      })
    );
    ringMesh.position.set(tx, 0.04, tz);
    ringMesh.scale.setScalar(0.3);
    this.scene.add(ringMesh);

    this.meteors.push({
      tx,
      tz,
      radius,
      timer: 0,
      fallDur,
      rockMesh,
      ringMesh,
    });
  }

  public update(dt: number, elapsed: number) {
    if (this.finished) return;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    const intensity = Math.min(1, elapsed / 55);
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = Math.max(0.24, 0.78 - intensity * 0.48);
      this.spawnMeteor(intensity);
    }

    this.crystalMesh.rotation.y += dt * 3;
    this.crystalMesh.position.y = 1.0 + Math.sin(elapsed * 5) * 0.2;

    // Update falling meteors
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.timer += dt;
      const t = Math.min(1, m.timer / m.fallDur);

      m.rockMesh.position.set(
        THREE.MathUtils.lerp(m.tx - 6, m.tx, t),
        THREE.MathUtils.lerp(22, 0.4, t),
        THREE.MathUtils.lerp(m.tz - 5, m.tz, t)
      );
      m.rockMesh.rotation.x += dt * 6;
      m.rockMesh.rotation.z += dt * 5;

      m.ringMesh.scale.setScalar(0.25 + t * m.radius);
      (m.ringMesh.material as THREE.MeshBasicMaterial).opacity = 0.35 + t * 0.55;

      if (t >= 1) {
        // IMPACT!!
        const impactPos = new THREE.Vector3(m.tx, 0.2, m.tz);
        this.bursts.emitBurst(impactPos, 0xf97316, 16, 9, 15);
        this.bursts.emitShockwave(impactPos, 0xef4444, m.radius * 1.35, 0.34);
        this.bridge.playSfx("boom");
        this.camCtrl.addShake(0.32);

        for (const s of this.survivors) {
          if (!s.alive) continue;
          const dx = s.x - m.tx;
          const dz = s.z - m.tz;
          const d = Math.hypot(dx, dz);
          if (d < m.radius) {
            if (s.shieldTimer > 0) {
              s.shieldTimer = 0;
              this.bridge.playSfx("hit");
            } else {
              s.hp--;
              const nx = d > 0.01 ? dx / d : 1;
              const nz = d > 0.01 ? dz / d : 0;
              s.vx += nx * 16;
              s.vz += nz * 16;
              this.bridge.vibrate(s.id, 95);
              if (s.hp <= 0) {
                s.alive = false;
                s.root.visible = false;
                this.bridge.playSfx("fall");
                this.bursts.emitBurst(s.root.position, s.color, 20, 9, 13);
              }
            }
          }
        }

        this.scene.remove(m.rockMesh);
        this.scene.remove(m.ringMesh);
        (m.rockMesh.material as THREE.Material).dispose();
        (m.ringMesh.material as THREE.Material).dispose();
        this.meteors.splice(i, 1);
      }
    }

    // Update survivors
    const alive = this.survivors.filter((s) => s.alive);
    for (const s of alive) {
      s.points += dt * 2;
      s.dashCd = Math.max(0, s.dashCd - dt);
      s.shieldTimer = Math.max(0, s.shieldTimer - dt);
      s.shieldCd = Math.max(0, s.shieldCd - dt);
      s.shieldMesh.visible = s.shieldTimer > 0;

      let ix = 0;
      let iy = 0;
      let wantDash = false;
      let wantShield = false;

      if (s.isBot) {
        // AI repels from nearby meteor target zones and seeks the golden crystal
        let fx = (this.crystalX - s.x) * 0.35;
        let fz = (this.crystalZ - s.z) * 0.35;
        for (const m of this.meteors) {
          const dx = s.x - m.tx;
          const dz = s.z - m.tz;
          const d = Math.hypot(dx, dz);
          if (d < m.radius + 2.2) {
            const w = (m.radius + 2.5 - d) * 4.5;
            fx += (dx / Math.max(0.2, d)) * w;
            fz += (dz / Math.max(0.2, d)) * w;
            if (d < m.radius * 0.85 && m.timer / m.fallDur > 0.72) {
              if (s.dashCd <= 0) wantDash = true;
              else if (s.shieldCd <= 0) wantShield = true;
            }
          }
        }
        const fm = Math.hypot(fx, fz) || 1;
        ix = fx / fm;
        iy = fz / fm;
      } else {
        const inp = this.bridge.getInput(s.id);
        ix = inp.x;
        iy = inp.y;
        if (inp.na !== s.lastNa) {
          s.lastNa = inp.na;
          wantDash = true;
        }
        if (inp.nb !== s.lastNb) {
          s.lastNb = inp.nb;
          wantShield = true;
        }
      }

      const mag = Math.hypot(ix, iy);
      if (mag > 0.08) {
        const nx = ix / Math.max(1, mag);
        const nz = iy / Math.max(1, mag);
        s.vx += nx * 36 * dt;
        s.vz += nz * 36 * dt;
        s.heading = Math.atan2(nx, nz);
      }

      if (wantDash && s.dashCd <= 0) {
        s.dashCd = 1.6;
        s.vx += Math.sin(s.heading) * 16;
        s.vz += Math.cos(s.heading) * 16;
        this.bridge.playSfx("boost");
        this.bursts.emitBurst(s.root.position, s.color, 6, 5, 10);
      }

      if (wantShield && s.shieldCd <= 0) {
        s.shieldCd = 6.5;
        s.shieldTimer = 2.2;
        this.bridge.playSfx("jump");
      }

      s.vx *= Math.exp(-4.2 * dt);
      s.vz *= Math.exp(-4.2 * dt);
      s.x += s.vx * dt;
      s.z += s.vz * dt;

      // Keep inside island rim (unless knocked far out)
      const rDist = Math.hypot(s.x, s.z);
      if (rDist > ISLAND_R - 0.8) {
        s.x = (s.x / rDist) * (ISLAND_R - 0.8);
        s.z = (s.z / rDist) * (ISLAND_R - 0.8);
      }

      s.root.position.set(s.x, 0, s.z);
      s.root.rotation.y = s.heading;

      // Crystal pickup (+15 bonus points!)
      if (Math.hypot(s.x - this.crystalX, s.z - this.crystalZ) < 1.55) {
        s.points += 15;
        this.bridge.playSfx("score");
        this.bridge.vibrate(s.id, 45);
        this.bursts.emitShockwave(this.crystalMesh.position, 0xfacc15, 3.2, 0.3);
        this.relocateCrystal();
      }
    }

    this.bursts.update(dt);
    const activeAfter = this.survivors.filter((s) => s.alive);
    this.camCtrl.update(
      this.camera,
      (activeAfter.length > 0 ? activeAfter : this.survivors).map(
        (s) => s.root.position
      ),
      dt
    );

    this.hudTimer += dt;
    if (this.hudTimer >= 0.15) {
      this.hudTimer = 0;
      const sorted = [...this.survivors].sort(
        (a, b) => Number(b.alive) - Number(a.alive) || b.points - a.points
      );
      this.bridge.onHudUpdate({
        timeLeftSec: Math.ceil(this.timeLeft),
        statusText: `شدت طوفان: سطح ${1 + Math.floor(intensity * 4)}`,
        subText: "از دایره‌های قرمز فرار کن و کریستال طلایی (+۱۵) جمع کن!",
        rows: sorted.map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          score: Math.floor(s.points),
          badge: s.alive ? `❤️×${s.hp}` : "حذف شد",
          alive: s.alive,
          isBot: s.isBot,
        })),
      });
    }

    if (
      (this.survivors.length > 1 && activeAfter.length <= 1) ||
      activeAfter.length === 0 ||
      this.timeLeft <= 0
    ) {
      this.finishMatch();
    }
  }

  private finishMatch() {
    if (this.finished) return;
    this.finished = true;
    this.bridge.playSfx("win");
    const sorted = [...this.survivors].sort(
      (a, b) => Number(b.alive) - Number(a.alive) || b.points - a.points
    );
    const winner = sorted[0];
    this.bridge.onFinish({
      winnerName: winner.name,
      winnerColor: winner.color,
      subtitle: `قهرمان طوفان شهاب‌سنگ با ${Math.floor(winner.points)} امتیاز!`,
      rows: sorted.map((s) => ({
        id: s.id,
        name: s.name,
        color: s.color,
        score: Math.floor(s.points),
        badge: `${Math.floor(s.points)} امتیاز`,
        isBot: s.isBot,
      })),
    });
  }

  public dispose() {
    this.rockGeo.dispose();
    this.ringGeo.dispose();
    this.bursts.dispose();
    disposeObject3D(this.scene);
  }
}
