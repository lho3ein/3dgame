import * as THREE from "three";
import type { ConnectedPlayer, PlayerInputState } from "@/lib/types";

export interface ScoreboardRow {
  id: number;
  name: string;
  color: string;
  score: number;
  badge?: string;
  alive?: boolean;
  isBot?: boolean;
}

export interface GameHudState {
  timeLeftSec: number;
  statusText: string;
  subText?: string;
  teamScores?: { blue: number; orange: number };
  rows: ScoreboardRow[];
}

export interface GameMatchResult {
  winnerName: string;
  winnerColor: string;
  subtitle: string;
  rows: ScoreboardRow[];
}

export interface GameRuntimeBridge {
  players: ConnectedPlayer[];
  getInput: (playerId: number) => PlayerInputState;
  vibrate: (playerId: number, ms?: number) => void;
  playSfx: (
    kind:
      | "boost"
      | "shoot"
      | "boom"
      | "hit"
      | "score"
      | "jump"
      | "fall"
      | "win"
      | "tick"
      | "go"
  ) => void;
  onHudUpdate: (hud: GameHudState) => void;
  onFinish: (result: GameMatchResult) => void;
}

export interface Game3DInstance {
  init(scene: THREE.Scene, camera: THREE.PerspectiveCamera, bridge: GameRuntimeBridge): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

/**
 * Recursively disposes geometries, materials, and textures to guarantee 0 VRAM leaks
 * when switching between 3D party games.
 */
export function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.emissiveMap?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        m.dispose();
      }
    }
  });
}

/**
 * Creates a crisp high-DPI floating 3D nameplate sprite above a player's 3D vehicle/character.
 */
export function createNameSprite(name: string, color: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const cx = canvas.getContext("2d")!;

  cx.clearRect(0, 0, 256, 64);
  // Pill background
  cx.fillStyle = "rgba(9, 12, 20, 0.82)";
  cx.strokeStyle = color;
  cx.lineWidth = 4;
  cx.beginPath();
  cx.roundRect(14, 10, 228, 44, 22);
  cx.fill();
  cx.stroke();

  // Player color dot
  cx.fillStyle = color;
  cx.beginPath();
  cx.arc(38, 32, 8, 0, Math.PI * 2);
  cx.fill();

  // Player name text
  cx.fillStyle = "#f8fafc";
  cx.font = 'bold 22px Vazirmatn, Tahoma, system-ui, sans-serif';
  cx.textAlign = "center";
  cx.textBaseline = "middle";
  cx.fillText(name.slice(0, 12), 136, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.2, 0.8, 1);
  sprite.renderOrder = 10;
  return sprite;
}

/**
 * Lightweight 3D particle & shockwave burst system (zero allocation per frame after pool warmup).
 */
export class BurstSystem3D {
  private group = new THREE.Group();
  private boxGeo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
  private ringGeo = new THREE.RingGeometry(0.7, 1.0, 28);
  private particles: Array<{
    mesh: THREE.Mesh;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    maxLife: number;
    gravity: number;
    isRing?: boolean;
    maxScale?: number;
  }> = [];

  constructor(scene: THREE.Scene) {
    this.ringGeo.rotateX(-Math.PI / 2);
    scene.add(this.group);
  }

  public emitBurst(
    pos: THREE.Vector3,
    colorHex: string | number,
    count = 14,
    speed = 7,
    gravity = 16
  ) {
    const baseColor = new THREE.Color(colorHex);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: baseColor,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.boxGeo, mat);
      mesh.position.copy(pos);
      const a = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.85) * speed;
      this.group.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: (0.4 + Math.random() * 0.9) * speed * 0.8,
        vz: Math.sin(a) * spd,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.35,
        gravity,
      });
    }
  }

  public emitShockwave(
    pos: THREE.Vector3,
    colorHex: string | number,
    maxScale = 4.5,
    duration = 0.38
  ) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(pos.x, pos.y + 0.12, pos.z);
    mesh.scale.setScalar(0.3);
    this.group.add(mesh);
    this.particles.push({
      mesh,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: duration,
      gravity: 0,
      isRing: true,
      maxScale,
    });
  }

  public update(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      const t = Math.min(1, p.life / p.maxLife);
      const mat = p.mesh.material as THREE.MeshBasicMaterial;

      if (p.isRing) {
        const s = 0.3 + (p.maxScale ?? 4) * (1 - Math.pow(1 - t, 3));
        p.mesh.scale.setScalar(s);
        mat.opacity = (1 - t) * 0.85;
      } else {
        p.vy -= p.gravity * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += dt * 7;
        p.mesh.rotation.y += dt * 5;
        p.mesh.scale.setScalar(1 - t * 0.75);
        mat.opacity = 1 - t;
      }

      if (p.life >= p.maxLife) {
        this.group.remove(p.mesh);
        mat.dispose();
        this.particles.splice(i, 1);
      }
    }
  }

  public dispose() {
    for (const p of this.particles) {
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];
    this.boxGeo.dispose();
    this.ringGeo.dispose();
  }
}

/**
 * Dynamic 3D broadcast camera that smoothly frames all active players + supports impact shake.
 */
export class BroadcastCamera3D {
  private lookTarget = new THREE.Vector3(0, 0, 0);
  private desiredPos = new THREE.Vector3(0, 26, 22);
  private shake = 0;

  constructor(
    public baseHeight = 25,
    public baseDistance = 21,
    public minZoom = 0.85,
    public maxZoom = 1.65
  ) {}

  public addShake(amount: number) {
    this.shake = Math.min(1.6, this.shake + amount);
  }

  public update(
    camera: THREE.PerspectiveCamera,
    points: THREE.Vector3[],
    dt: number
  ) {
    let cx = 0;
    let cz = 0;
    let spread = 12;

    if (points.length > 0) {
      let minX = Infinity,
        maxX = -Infinity,
        minZ = Infinity,
        maxZ = -Infinity;
      for (const p of points) {
        cx += p.x;
        cz += p.z;
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
      }
      cx /= points.length;
      cz /= points.length;
      spread = Math.max(maxX - minX, (maxZ - minZ) * 1.25, 10);
    }

    const zoom = THREE.MathUtils.clamp(spread / 22, this.minZoom, this.maxZoom);
    const targetVec = new THREE.Vector3(cx * 0.55, 0, cz * 0.55);
    this.lookTarget.lerp(targetVec, 1 - Math.exp(-dt * 5.5));

    this.desiredPos.set(
      this.lookTarget.x,
      this.baseHeight * zoom,
      this.lookTarget.z + this.baseDistance * zoom
    );

    camera.position.lerp(this.desiredPos, 1 - Math.exp(-dt * 4.5));

    if (this.shake > 0.01) {
      camera.position.x += (Math.random() - 0.5) * this.shake;
      camera.position.y += (Math.random() - 0.5) * this.shake * 0.7;
      this.shake = Math.max(0, this.shake - dt * 3.8);
    }

    camera.lookAt(this.lookTarget);
  }
}

/**
 * Setup standard crisp 3D arena lighting, sky gradient fog, and soft shadows.
 */
export function setupArenaLighting(
  scene: THREE.Scene,
  bgHex = 0x090d18,
  fogNear = 38,
  fogFar = 95
) {
  scene.background = new THREE.Color(bgHex);
  scene.fog = new THREE.Fog(bgHex, fogNear, fogFar);

  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.15);
  hemi.position.set(0, 35, 0);
  scene.add(hemi);

  const dir = new THREE.DirectionalLight(0xffffff, 1.85);
  dir.position.set(16, 32, 18);
  dir.castShadow = true;
  dir.shadow.mapSize.set(1024, 1024);
  dir.shadow.camera.near = 4;
  dir.shadow.camera.far = 90;
  const d = 32;
  dir.shadow.camera.left = -d;
  dir.shadow.camera.right = d;
  dir.shadow.camera.top = d;
  dir.shadow.camera.bottom = -d;
  dir.shadow.bias = -0.0008;
  scene.add(dir);

  const rim = new THREE.DirectionalLight(0x38bdf8, 0.55);
  rim.position.set(-20, 14, -22);
  scene.add(rim);
}

/**
 * Procedural 3D Sports / Bumper Car builder with wheels, cockpit, spoiler, headlights & nitro exhaust.
 */
export function buildSportsCar3D(colorHex: string): {
  root: THREE.Group;
  flame: THREE.Mesh;
  shieldMesh: THREE.Mesh;
} {
  const root = new THREE.Group();
  const bodyColor = new THREE.Color(colorHex);

  const paintMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.28,
    metalness: 0.35,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.6,
    metalness: 0.2,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    roughness: 0.15,
    metalness: 0.7,
    emissive: 0x1e3a8a,
    emissiveIntensity: 0.25,
  });

  // Chassis
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.48, 2.3), paintMat);
  chassis.position.y = 0.42;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  root.add(chassis);

  // Cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.42, 1.15), glassMat);
  cabin.position.set(0, 0.82, -0.1);
  cabin.castShadow = true;
  root.add(cabin);

  // Rear Spoiler
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.1, 0.34), paintMat);
  spoiler.position.set(0, 0.86, -1.02);
  root.add(spoiler);

  // Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.26, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelOffsets: [number, number, number][] = [
    [-0.7, 0.32, 0.72],
    [0.7, 0.32, 0.72],
    [-0.7, 0.32, -0.72],
    [0.7, 0.32, -0.72],
  ];
  for (const [wx, wy, wz] of wheelOffsets) {
    const w = new THREE.Mesh(wheelGeo, darkMat);
    w.position.set(wx, wy, wz);
    w.castShadow = true;
    root.add(w);
  }

  // Headlights (+Z is forward direction)
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  for (const hx of [-0.44, 0.44]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.08), headMat);
    hl.position.set(hx, 0.46, 1.16);
    root.add(hl);
  }

  // Nitro flame cone at rear (-Z)
  const flameGeo = new THREE.ConeGeometry(0.28, 0.95, 10);
  flameGeo.rotateX(-Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.9,
  });
  const flame = new THREE.Mesh(flameGeo, flameMat);
  flame.position.set(0, 0.4, -1.55);
  flame.visible = false;
  root.add(flame);

  // Energy shield sphere
  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.65, 18, 14),
    new THREE.MeshBasicMaterial({
      color: bodyColor,
      transparent: true,
      opacity: 0.28,
      wireframe: true,
    })
  );
  shieldMesh.position.y = 0.6;
  shieldMesh.visible = false;
  root.add(shieldMesh);

  return { root, flame, shieldMesh };
}

/**
 * Procedural 3D Battle Tank builder with rotating turret & cannon barrel.
 */
export function buildBattleTank3D(colorHex: string): {
  root: THREE.Group;
  turret: THREE.Group;
  shieldMesh: THREE.Mesh;
} {
  const root = new THREE.Group();
  const c = new THREE.Color(colorHex);
  const armorMat = new THREE.MeshStandardMaterial({
    color: c,
    roughness: 0.38,
    metalness: 0.3,
  });
  const trackMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.75,
  });

  // Tracks
  for (const tx of [-0.72, 0.72]) {
    const tr = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.46, 2.1), trackMat);
    tr.position.set(tx, 0.24, 0);
    tr.castShadow = true;
    root.add(tr);
  }

  // Hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.48, 1.85), armorMat);
  hull.position.y = 0.42;
  hull.castShadow = true;
  hull.receiveShadow = true;
  root.add(hull);

  // Turret + Barrel (+Z forward)
  const turret = new THREE.Group();
  turret.position.set(0, 0.78, 0);
  const dome = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.42, 0.96), armorMat);
  dome.castShadow = true;
  turret.add(dome);

  const barrelGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.25, 12);
  barrelGeo.rotateX(Math.PI / 2);
  const barrel = new THREE.Mesh(
    barrelGeo,
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.25 })
  );
  barrel.position.set(0, 0.04, 0.85);
  barrel.castShadow = true;
  turret.add(barrel);
  root.add(turret);

  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.32,
      wireframe: true,
    })
  );
  shieldMesh.position.y = 0.6;
  shieldMesh.visible = false;
  root.add(shieldMesh);

  return { root, turret, shieldMesh };
}

/**
 * Procedural 3D Cute Capsule Runner Robot (for Hex-A-Fall, Meteor Storm, Crown Hill).
 */
export function buildRunnerBot3D(colorHex: string): {
  root: THREE.Group;
  body: THREE.Group;
  crown: THREE.Mesh;
  shieldMesh: THREE.Mesh;
} {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const c = new THREE.Color(colorHex);

  const suitMat = new THREE.MeshStandardMaterial({
    color: c,
    roughness: 0.3,
    metalness: 0.2,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.45,
    roughness: 0.15,
  });

  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.46, 0.55, 8, 16),
    suitMat
  );
  torso.position.y = 0.82;
  torso.castShadow = true;
  body.add(torso);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.24, 0.25), visorMat);
  visor.position.set(0, 1.0, 0.38);
  body.add(visor);

  // Floating golden crown (shown when leading in Crown Hill)
  const crown = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.32, 0),
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.5,
      metalness: 0.7,
      roughness: 0.2,
    })
  );
  crown.position.set(0, 1.85, 0);
  crown.visible = false;
  body.add(crown);

  root.add(body);

  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.15, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.32,
      wireframe: true,
    })
  );
  shieldMesh.position.y = 0.85;
  shieldMesh.visible = false;
  root.add(shieldMesh);

  return { root, body, crown, shieldMesh };
}
