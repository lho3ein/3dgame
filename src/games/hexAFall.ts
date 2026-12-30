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

interface HexTile {
  x: number;
  y: number;
  z: number;
  state: "solid" | "cracking" | "falling" | "gone";
  timer: number;
  mesh: THREE.Mesh;
}

interface HexRunner {
  id: number;
  name: string;
  color: string;
  isBot: boolean;
  root: THREE.Group;
  body: THREE.Group;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  grounded: boolean;
  canDive: boolean;
  alive: boolean;
  survivedSec: number;
  lastNa: number;
  lastNb: number;
}

const HEX_R = 1.35;

export class HexAFallGame implements Game3DInstance {
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private bridge!: GameRuntimeBridge;
  private camCtrl = new BroadcastCamera3D(25, 20, 0.9, 1.35);
  private bursts!: BurstSystem3D;
  private tiles: HexTile[] = [];
  private runners: HexRunner[] = [];
  private hexGeo = new THREE.CylinderGeometry(HEX_R * 0.94, HEX_R * 0.88, 0.42, 6);
  private timeLeft = 85;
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
    setupArenaLighting(scene, 0x06101f, 38, 105);
    this.bursts = new BurstSystem3D(scene);

    // Build 2 stacked 3D hexagonal decks (Layer 1 at y = 5.5, Layer 0 at y = 0)
    const layers = [
      { y: 5.5, radiusRings: 4, baseHex: 0x06b6d4 },
      { y: 0.0, radiusRings: 5, baseHex: 0x3b82f6 },
    ];

    const dxStep = Math.sqrt(3) * HEX_R;
    const dzStep = 1.5 * HEX_R;

    for (const layer of layers) {
      const R = layer.radiusRings;
      for (let q = -R; q <= R; q++) {
        const r1 = Math.max(-R, -q - R);
        const r2 = Math.min(R, -q + R);
        for (let r = r1; r <= r2; r++) {
          const x = dxStep * (q + r / 2);
          const z = dzStep * r;
          const shade = ((Math.abs(q - r) % 3) - 1) * 0.06;
          const col = new THREE.Color(layer.baseHex).offsetHSL(0, 0, shade);
          const mat = new THREE.MeshStandardMaterial({
            color: col,
            roughness: 0.35,
            metalness: 0.2,
          });
          const mesh = new THREE.Mesh(this.hexGeo, mat);
          mesh.position.set(x, layer.y - 0.21, z);
          mesh.receiveShadow = true;
          mesh.castShadow = true;
          scene.add(mesh);

          this.tiles.push({
            x,
            y: layer.y,
            z,
            state: "solid",
            timer: 0,
            mesh,
          });
        }
      }
    }

    // Spawn runners on top deck (y = 5.5)
    const n = bridge.players.length;
    this.runners = bridge.players.map((p, idx) => {
      const { root, body } = buildRunnerBot3D(p.color);
      const label = createNameSprite(p.name, p.color);
      label.position.set(0, 2.2, 0);
      root.add(label);

      const ang = (idx / Math.max(1, n)) * Math.PI * 2;
      const rad = n > 1 ? 4.2 : 0;
      const sx = Math.cos(ang) * rad;
      const sz = Math.sin(ang) * rad;
      root.position.set(sx, 5.55, sz);
      scene.add(root);

      return {
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: !!p.isBot,
        root,
        body,
        x: sx,
        y: 5.55,
        z: sz,
        vx: 0,
        vy: 0,
        vz: 0,
        heading: 0,
        grounded: true,
        canDive: true,
        alive: true,
        survivedSec: 0,
        lastNa: 0,
        lastNb: 0,
      };
    });
  }

  public update(dt: number, elapsed: number) {
    if (this.finished) return;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    // Update cracking & falling 3D hex tiles
    for (const tile of this.tiles) {
      if (tile.state === "cracking") {
        tile.timer += dt;
        tile.mesh.position.x = tile.x + Math.sin(tile.timer * 48) * 0.06;
        if (tile.timer >= 0.56) {
          tile.state = "falling";
          tile.timer = 0;
        }
      } else if (tile.state === "falling") {
        tile.timer += dt;
        tile.mesh.position.y -= dt * (7 + tile.timer * 18);
        tile.mesh.rotation.x += dt * 2.4;
        tile.mesh.scale.setScalar(Math.max(0.01, 1 - tile.timer * 0.85));
        if (tile.timer > 1.0) {
          tile.state = "gone";
          tile.mesh.visible = false;
        }
      }
    }

    for (const r of this.runners) {
      if (!r.alive) continue;
      r.survivedSec = elapsed;

      let ix = 0;
      let iy = 0;
      let jump = false;
      let dive = false;

      if (r.isBot) {
        // AI looks for nearest solid tile on current or nearest deck
        const deckY = r.y > 2.8 ? 5.5 : 0.0;
        let bestTile: HexTile | null = null;
        let bestScore = Infinity;
        for (const t of this.tiles) {
          if (t.state !== "solid" || Math.abs(t.y - deckY) > 0.5) continue;
          const d = Math.hypot(t.x - r.x, t.z - r.z);
          if (d > 0.6 && d < bestScore) {
            bestScore = d;
            bestTile = t;
          }
        }
        if (bestTile) {
          const dx = bestTile.x - r.x;
          const dz = bestTile.z - r.z;
          const d = Math.hypot(dx, dz) || 1;
          ix = dx / d;
          iy = dz / d;
          if (r.grounded && d > 2.1) jump = true;
          else if (!r.grounded && r.canDive && r.vy < 0 && d > 1.8) dive = true;
        }
      } else {
        const inp = this.bridge.getInput(r.id);
        ix = inp.x;
        iy = inp.y;
        if (inp.na !== r.lastNa) {
          r.lastNa = inp.na;
          jump = true;
        }
        if (inp.nb !== r.lastNb) {
          r.lastNb = inp.nb;
          dive = true;
        }
      }

      const mag = Math.hypot(ix, iy);
      if (mag > 0.08) {
        const nx = ix / Math.max(1, mag);
        const nz = iy / Math.max(1, mag);
        const moveSpeed = 7.4;
        r.vx = THREE.MathUtils.lerp(r.vx, nx * moveSpeed, 1 - Math.exp(-dt * 12));
        r.vz = THREE.MathUtils.lerp(r.vz, nz * moveSpeed, 1 - Math.exp(-dt * 12));
        r.heading = Math.atan2(nx, nz);
      } else {
        r.vx *= Math.exp(-10 * dt);
        r.vz *= Math.exp(-10 * dt);
      }

      if (jump && r.grounded) {
        r.vy = 9.4;
        r.grounded = false;
        r.canDive = true;
        this.bridge.playSfx("jump");
      } else if (dive && !r.grounded && r.canDive) {
        r.canDive = false;
        r.vy = 3.2;
        r.vx = Math.sin(r.heading) * 12.5;
        r.vz = Math.cos(r.heading) * 12.5;
        this.bridge.playSfx("boost");
        this.bursts.emitBurst(r.root.position, r.color, 6, 4, 8);
      }

      const prevY = r.y;
      r.vy -= 23 * dt;
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.z += r.vz * dt;
      r.grounded = false;

      // Support check on intact/cracking hex tiles
      if (r.vy <= 0) {
        for (const t of this.tiles) {
          if (t.state === "falling" || t.state === "gone") continue;
          if (prevY >= t.y - 0.15 && r.y <= t.y + 0.15) {
            if (Math.hypot(r.x - t.x, r.z - t.z) < HEX_R * 0.88) {
              r.y = t.y;
              r.vy = 0;
              r.grounded = true;
              r.canDive = true;
              if (t.state === "solid") {
                t.state = "cracking";
                t.timer = 0;
                const mat = t.mesh.material as THREE.MeshStandardMaterial;
                mat.color.setHex(0xf59e0b);
                mat.emissive.setHex(0xd97706);
                mat.emissiveIntensity = 0.55;
              }
            }
          }
        }
      }

      r.root.position.set(r.x, r.y, r.z);
      r.root.rotation.y = r.heading;
      r.body.rotation.x = !r.canDive && !r.grounded ? 0.65 : 0;

      // Fell into the void below Layer 0!
      if (r.y < -5.5) {
        r.alive = false;
        r.root.visible = false;
        this.bridge.playSfx("fall");
        this.bridge.vibrate(r.id, 130);
        this.bursts.emitBurst(new THREE.Vector3(r.x, -3.5, r.z), r.color, 18, 8, 10);
      }
    }

    const alive = this.runners.filter((r) => r.alive);
    this.bursts.update(dt);

    // Adjust camera elevation smoothly toward active deck
    const avgY =
      alive.length > 0
        ? alive.reduce((acc, r) => acc + r.y, 0) / alive.length
        : 0;
    this.camCtrl.baseHeight = 22 + avgY * 0.85;
    this.camCtrl.update(
      this.camera,
      (alive.length > 0 ? alive : this.runners).map((r) => r.root.position),
      dt
    );

    this.hudTimer += dt;
    if (this.hudTimer >= 0.15) {
      this.hudTimer = 0;
      const intact = this.tiles.filter((t) => t.state === "solid").length;
      const sorted = [...this.runners].sort(
        (a, b) =>
          Number(b.alive) - Number(a.alive) || b.survivedSec - a.survivedSec
      );
      this.bridge.onHudUpdate({
        timeLeftSec: Math.ceil(this.timeLeft),
        statusText: `کاشی‌های سالم: ${intact}`,
        subText: "روی هیچ کاشی نایست! با A بپر و با B شیرجه بزن!",
        rows: sorted.map((r) => ({
          id: r.id,
          name: r.name,
          color: r.color,
          score: Math.round(r.survivedSec),
          badge: r.alive
            ? r.y > 2.8
              ? "طبقه بالا"
              : "طبقه پایین"
            : `${Math.round(r.survivedSec)} ثانیه`,
          alive: r.alive,
          isBot: r.isBot,
        })),
      });
    }

    if (
      (this.runners.length > 1 && alive.length <= 1) ||
      alive.length === 0 ||
      this.timeLeft <= 0
    ) {
      this.finishMatch();
    }
  }

  private finishMatch() {
    if (this.finished) return;
    this.finished = true;
    this.bridge.playSfx("win");
    const sorted = [...this.runners].sort(
      (a, b) =>
        Number(b.alive) - Number(a.alive) || b.survivedSec - a.survivedSec
    );
    const winner = sorted[0];
    this.bridge.onFinish({
      winnerName: winner.name,
      winnerColor: winner.color,
      subtitle: `آخرین بازمانده برج شش‌ضلعی (${Math.round(winner.survivedSec)} ثانیه بقا)!`,
      rows: sorted.map((r) => ({
        id: r.id,
        name: r.name,
        color: r.color,
        score: Math.round(r.survivedSec),
        badge: `${Math.round(r.survivedSec)} ثانیه`,
        isBot: r.isBot,
      })),
    });
  }

  public dispose() {
    this.hexGeo.dispose();
    this.bursts.dispose();
    disposeObject3D(this.scene);
  }
}
