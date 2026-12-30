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

interface PaintTile {
  gx: number;
  gz: number;
  x: number;
  z: number;
  ownerId: number | null;
  mesh: THREE.Mesh;
}

interface Painter {
  id: number;
  name: string;
  color: string;
  threeColor: THREE.Color;
  isBot: boolean;
  root: THREE.Group;
  roller: THREE.Mesh;
  flame: THREE.Mesh;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  bombCd: number;
  ownedCount: number;
  lastNa: number;
  botTargetX: number;
  botTargetZ: number;
  botTimer: number;
}

const GRID_N = 15;
const TILE_SIZE = 1.85;
const HALF_EXTENT = ((GRID_N - 1) * TILE_SIZE) / 2;

export class TurfRollersGame implements Game3DInstance {
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private bridge!: GameRuntimeBridge;
  private camCtrl = new BroadcastCamera3D(27, 19, 0.9, 1.3);
  private bursts!: BurstSystem3D;
  private grid: PaintTile[][] = [];
  private painters: Painter[] = [];
  private tileGeo = new THREE.BoxGeometry(TILE_SIZE * 0.93, 0.28, TILE_SIZE * 0.93);
  private timeLeft = 65;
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
    setupArenaLighting(scene, 0x0b0f1d, 38, 105);
    this.bursts = new BurstSystem3D(scene);

    // Base dark platform under tiles
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(GRID_N * TILE_SIZE + 1.5, 0.6, GRID_N * TILE_SIZE + 1.5),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 })
    );
    base.position.y = -0.35;
    scene.add(base);

    // 15x15 3D glossy tiles
    for (let gx = 0; gx < GRID_N; gx++) {
      const row: PaintTile[] = [];
      for (let gz = 0; gz < GRID_N; gz++) {
        const x = -HALF_EXTENT + gx * TILE_SIZE;
        const z = -HALF_EXTENT + gz * TILE_SIZE;
        const mat = new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          roughness: 0.35,
          metalness: 0.2,
        });
        const mesh = new THREE.Mesh(this.tileGeo, mat);
        mesh.position.set(x, -0.05, z);
        mesh.receiveShadow = true;
        scene.add(mesh);
        row.push({ gx, gz, x, z, ownerId: null, mesh });
      }
      this.grid.push(row);
    }

    const rollerGeo = new THREE.CylinderGeometry(0.32, 0.32, 1.75, 14);
    rollerGeo.rotateZ(Math.PI / 2);

    const n = bridge.players.length;
    this.painters = bridge.players.map((p, idx) => {
      const { root, flame } = buildSportsCar3D(p.color);
      const threeColor = new THREE.Color(p.color);

      // Front 3D Paint Roller cylinder
      const roller = new THREE.Mesh(
        rollerGeo,
        new THREE.MeshStandardMaterial({
          color: threeColor,
          emissive: threeColor,
          emissiveIntensity: 0.35,
          roughness: 0.3,
        })
      );
      roller.position.set(0, 0.34, 1.38);
      roller.castShadow = true;
      root.add(roller);

      const label = createNameSprite(p.name, p.color);
      label.position.set(0, 1.9, 0);
      root.add(label);

      const a = (idx / Math.max(1, n)) * Math.PI * 2;
      const sx = Math.cos(a) * (HALF_EXTENT * 0.72);
      const sz = Math.sin(a) * (HALF_EXTENT * 0.72);
      root.position.set(sx, 0.08, sz);
      scene.add(root);

      return {
        id: p.id,
        name: p.name,
        color: p.color,
        threeColor,
        isBot: !!p.isBot,
        root,
        roller,
        flame,
        x: sx,
        z: sz,
        vx: 0,
        vz: 0,
        heading: Math.atan2(-sx, -sz),
        bombCd: 0,
        ownedCount: 0,
        lastNa: 0,
        botTargetX: 0,
        botTargetZ: 0,
        botTimer: 0,
      };
    });
  }

  private paintCell(gx: number, gz: number, painter: Painter) {
    if (gx < 0 || gx >= GRID_N || gz < 0 || gz >= GRID_N) return;
    const tile = this.grid[gx][gz];
    if (tile.ownerId === painter.id) return;
    tile.ownerId = painter.id;
    const mat = tile.mesh.material as THREE.MeshStandardMaterial;
    mat.color.copy(painter.threeColor);
    mat.emissive.copy(painter.threeColor);
    mat.emissiveIntensity = 0.22;
    tile.mesh.position.y = 0.03;
  }

  private triggerPaintBomb(p: Painter) {
    p.bombCd = 4.2;
    const cx = Math.round((p.x + HALF_EXTENT) / TILE_SIZE);
    const cz = Math.round((p.z + HALF_EXTENT) / TILE_SIZE);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        if (dx * dx + dz * dz <= 5) {
          this.paintCell(cx + dx, cz + dz, p);
        }
      }
    }
    this.bridge.playSfx("boom");
    this.bridge.vibrate(p.id, 55);
    this.bursts.emitBurst(new THREE.Vector3(p.x, 0.5, p.z), p.color, 18, 9, 15);
    this.bursts.emitShockwave(p.root.position, p.color, 4.4, 0.35);
  }

  public update(dt: number, _elapsed: number) {
    if (this.finished) return;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    const bound = HALF_EXTENT + 0.4;

    for (const p of this.painters) {
      p.bombCd = Math.max(0, p.bombCd - dt);

      let ix = 0;
      let iy = 0;
      let bomb = false;
      let turbo = false;

      if (p.isBot) {
        p.botTimer -= dt;
        if (
          p.botTimer <= 0 ||
          Math.hypot(p.botTargetX - p.x, p.botTargetZ - p.z) < 2.0
        ) {
          p.botTimer = 1.6;
          // Pick a tile not owned by this bot
          let picked = false;
          for (let tries = 0; tries < 10; tries++) {
            const rx = Math.floor(Math.random() * GRID_N);
            const rz = Math.floor(Math.random() * GRID_N);
            if (this.grid[rx][rz].ownerId !== p.id) {
              p.botTargetX = this.grid[rx][rz].x;
              p.botTargetZ = this.grid[rx][rz].z;
              picked = true;
              break;
            }
          }
          if (!picked) {
            p.botTargetX = (Math.random() - 0.5) * HALF_EXTENT * 1.8;
            p.botTargetZ = (Math.random() - 0.5) * HALF_EXTENT * 1.8;
          }
        }
        const dx = p.botTargetX - p.x;
        const dz = p.botTargetZ - p.z;
        const d = Math.hypot(dx, dz) || 1;
        ix = dx / d;
        iy = dz / d;
        if (p.bombCd <= 0 && Math.random() < 0.03) bomb = true;
      } else {
        const inp = this.bridge.getInput(p.id);
        ix = inp.x;
        iy = inp.y;
        turbo = inp.b;
        if (inp.na !== p.lastNa) {
          p.lastNa = inp.na;
          bomb = true;
        }
      }

      p.flame.visible = turbo;
      const mag = Math.hypot(ix, iy);
      if (mag > 0.08) {
        const nx = ix / Math.max(1, mag);
        const nz = iy / Math.max(1, mag);
        const speed = (turbo ? 14.2 : 10.6) * (p.isBot ? 0.92 : 1);
        p.vx = THREE.MathUtils.lerp(p.vx, nx * speed, 1 - Math.exp(-dt * 10));
        p.vz = THREE.MathUtils.lerp(p.vz, nz * speed, 1 - Math.exp(-dt * 10));
        p.heading = Math.atan2(nx, nz);
      } else {
        p.vx *= Math.exp(-8 * dt);
        p.vz *= Math.exp(-8 * dt);
      }

      p.x = THREE.MathUtils.clamp(p.x + p.vx * dt, -bound, bound);
      p.z = THREE.MathUtils.clamp(p.z + p.vz * dt, -bound, bound);
      p.root.position.set(p.x, 0.08, p.z);
      p.root.rotation.y = p.heading;
      p.roller.rotation.x += Math.hypot(p.vx, p.vz) * dt * 2.2;

      // Paint tile under front roller!
      const rx = p.x + Math.sin(p.heading) * 0.9;
      const rz = p.z + Math.cos(p.heading) * 0.9;
      const gx = Math.round((rx + HALF_EXTENT) / TILE_SIZE);
      const gz = Math.round((rz + HALF_EXTENT) / TILE_SIZE);
      this.paintCell(gx, gz, p);

      if (bomb && p.bombCd <= 0) {
        this.triggerPaintBomb(p);
      }
    }

    // Reconcile tile ownership counts
    for (const p of this.painters) p.ownedCount = 0;
    for (let gx = 0; gx < GRID_N; gx++) {
      for (let gz = 0; gz < GRID_N; gz++) {
        const owner = this.grid[gx][gz].ownerId;
        if (owner !== null) {
          const p = this.painters.find((x) => x.id === owner);
          if (p) p.ownedCount++;
        }
      }
    }

    this.bursts.update(dt);
    this.camCtrl.update(
      this.camera,
      this.painters.map((p) => p.root.position),
      dt
    );

    this.hudTimer += dt;
    if (this.hudTimer >= 0.15) {
      this.hudTimer = 0;
      const totalTiles = GRID_N * GRID_N;
      const sorted = [...this.painters].sort(
        (a, b) => b.ownedCount - a.ownedCount
      );
      this.bridge.onHudUpdate({
        timeLeftSec: Math.ceil(this.timeLeft),
        statusText: "جنگ تسخیر کاشی‌های سه‌بعدی",
        subText: "با A بمب رنگ منفجر کن و با B سرعتت را زیاد کن!",
        rows: sorted.map((p) => ({
          id: p.id,
          name: p.name,
          color: p.color,
          score: p.ownedCount,
          badge: `${Math.round((p.ownedCount / totalTiles) * 100)}% زمین`,
          isBot: p.isBot,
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
    const totalTiles = GRID_N * GRID_N;
    const sorted = [...this.painters].sort(
      (a, b) => b.ownedCount - a.ownedCount
    );
    const winner = sorted[0];
    const pct = Math.round((winner.ownedCount / totalTiles) * 100);
    this.bridge.onFinish({
      winnerName: winner.name,
      winnerColor: winner.color,
      subtitle: `فاتح میدان رنگ‌ها با تسخیر ${winner.ownedCount} کاشی (${pct}%)!`,
      rows: sorted.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        score: p.ownedCount,
        badge: `${Math.round((p.ownedCount / totalTiles) * 100)}%`,
        isBot: p.isBot,
      })),
    });
  }

  public dispose() {
    this.tileGeo.dispose();
    this.bursts.dispose();
    disposeObject3D(this.scene);
  }
}
