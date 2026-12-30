import * as THREE from "three";
import {
  BroadcastCamera3D,
  BurstSystem3D,
  buildBattleTank3D,
  createNameSprite,
  disposeObject3D,
  type Game3DInstance,
  type GameRuntimeBridge,
  setupArenaLighting,
} from "@/lib/engine/threeEngine";

interface TankActor {
  id: number;
  name: string;
  color: string;
  isBot: boolean;
  root: THREE.Group;
  turret: THREE.Group;
  shieldMesh: THREE.Mesh;
  x: number;
  z: number;
  vx: number;
  vz: number;
  aimAngle: number;
  hp: number;
  kills: number;
  fireCd: number;
  mineCd: number;
  respawnTimer: number;
  tripleTimer: number;
  shieldTimer: number;
  lastNa: number;
  lastNb: number;
}

interface Shell {
  ownerId: number;
  color: string;
  mesh: THREE.Mesh;
  x: number;
  z: number;
  vx: number;
  vz: number;
  bouncesLeft: number;
  life: number;
}

interface Mine {
  ownerId: number;
  mesh: THREE.Mesh;
  x: number;
  z: number;
  armTimer: number;
  life: number;
}

interface ObstacleBox {
  x: number;
  z: number;
  hx: number;
  hz: number;
}

const ARENA_HALF = 17;
const TARGET_KILLS = 8;

export class VoxelTanksGame implements Game3DInstance {
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private bridge!: GameRuntimeBridge;
  private camCtrl = new BroadcastCamera3D(28, 20, 0.92, 1.35);
  private bursts!: BurstSystem3D;
  private tanks: TankActor[] = [];
  private shells: Shell[] = [];
  private mines: Mine[] = [];
  private obstacles: ObstacleBox[] = [];
  private powerupMesh!: THREE.Mesh;
  private powerupActive = true;
  private powerupRespawn = 0;
  private shellGeo = new THREE.SphereGeometry(0.24, 10, 10);
  private mineGeo = new THREE.CylinderGeometry(0.45, 0.5, 0.22, 14);
  private timeLeft = 90;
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
    setupArenaLighting(scene, 0x081318, 40, 105);
    this.bursts = new BurstSystem3D(scene);

    // Tactical grid floor
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(ARENA_HALF * 2, 0.5, ARENA_HALF * 2),
      new THREE.MeshStandardMaterial({ color: 0x16202c, roughness: 0.78 })
    );
    floor.position.y = -0.25;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(ARENA_HALF * 2, 17, 0x2dd4bf, 0x1e293b);
    grid.position.y = 0.01;
    scene.add(grid);

    // Perimeter fortified walls
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.55,
      metalness: 0.25,
    });
    const walls: [number, number, number, number][] = [
      [0, -ARENA_HALF - 0.5, ARENA_HALF * 2 + 2, 1],
      [0, ARENA_HALF + 0.5, ARENA_HALF * 2 + 2, 1],
      [-ARENA_HALF - 0.5, 0, 1, ARENA_HALF * 2],
      [ARENA_HALF + 0.5, 0, 1, ARENA_HALF * 2],
    ];
    for (const [wx, wz, ww, wd] of walls) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(ww, 1.6, wd), wallMat);
      m.position.set(wx, 0.8, wz);
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);
    }

    // Symmetrical 3D concrete cover bunkers
    const coverLayout: ObstacleBox[] = [
      { x: -7.5, z: -7.5, hx: 1.8, hz: 1.8 },
      { x: 7.5, z: -7.5, hx: 1.8, hz: 1.8 },
      { x: -7.5, z: 7.5, hx: 1.8, hz: 1.8 },
      { x: 7.5, z: 7.5, hx: 1.8, hz: 1.8 },
      { x: 0, z: -8.5, hx: 2.8, hz: 1.1 },
      { x: 0, z: 8.5, hx: 2.8, hz: 1.1 },
      { x: -8.5, z: 0, hx: 1.1, hz: 2.8 },
      { x: 8.5, z: 0, hx: 1.1, hz: 2.8 },
    ];
    const bunkerMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.5,
      metalness: 0.2,
    });
    for (const ob of coverLayout) {
      this.obstacles.push(ob);
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(ob.hx * 2, 1.5, ob.hz * 2),
        bunkerMat
      );
      m.position.set(ob.x, 0.75, ob.z);
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);
    }

    // Center rotating golden Powerup Crate (Triple-Shot + Shield)
    this.powerupMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.85, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xeab308,
        emissiveIntensity: 0.6,
        metalness: 0.6,
        roughness: 0.2,
      })
    );
    this.powerupMesh.position.set(0, 1.1, 0);
    scene.add(this.powerupMesh);

    // Spawn Tanks around outer perimeter
    const n = bridge.players.length;
    this.tanks = bridge.players.map((p, idx) => {
      const { root, turret, shieldMesh } = buildBattleTank3D(p.color);
      const label = createNameSprite(p.name, p.color);
      label.position.set(0, 2.0, 0);
      root.add(label);

      const a = (idx / Math.max(1, n)) * Math.PI * 2 + 0.35;
      const sx = Math.cos(a) * 13.2;
      const sz = Math.sin(a) * 13.2;
      const aim = Math.atan2(-sx, -sz);
      root.position.set(sx, 0, sz);
      root.rotation.y = aim;
      scene.add(root);

      return {
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: !!p.isBot,
        root,
        turret,
        shieldMesh,
        x: sx,
        z: sz,
        vx: 0,
        vz: 0,
        aimAngle: aim,
        hp: 2,
        kills: 0,
        fireCd: 0.4,
        mineCd: 0,
        respawnTimer: 0,
        tripleTimer: 0,
        shieldTimer: 0,
        lastNa: 0,
        lastNb: 0,
      };
    });
  }

  private spawnPoint(idx: number): { x: number; z: number } {
    const a = idx * 2.39996 + Math.random() * 0.6;
    return { x: Math.cos(a) * 13.5, z: Math.sin(a) * 13.5 };
  }

  private fireCannon(t: TankActor) {
    t.fireCd = t.tripleTimer > 0 ? 0.36 : 0.48;
    const angles =
      t.tripleTimer > 0
        ? [t.aimAngle - 0.2, t.aimAngle, t.aimAngle + 0.2]
        : [t.aimAngle];

    this.bridge.playSfx("shoot");
    this.bridge.vibrate(t.id, 30);

    for (const ang of angles) {
      const dx = Math.sin(ang);
      const dz = Math.cos(ang);
      const mesh = new THREE.Mesh(
        this.shellGeo,
        new THREE.MeshBasicMaterial({ color: new THREE.Color(t.color) })
      );
      const sx = t.x + dx * 1.45;
      const sz = t.z + dz * 1.45;
      mesh.position.set(sx, 0.82, sz);
      this.scene.add(mesh);
      this.shells.push({
        ownerId: t.id,
        color: t.color,
        mesh,
        x: sx,
        z: sz,
        vx: dx * 24,
        vz: dz * 24,
        bouncesLeft: 1,
        life: 2.3,
      });
    }
  }

  private dropMine(t: TankActor) {
    t.mineCd = 3.5;
    const mesh = new THREE.Mesh(
      this.mineGeo,
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xdc2626,
        emissiveIntensity: 0.7,
      })
    );
    mesh.position.set(t.x, 0.14, t.z);
    this.scene.add(mesh);
    this.mines.push({
      ownerId: t.id,
      mesh,
      x: t.x,
      z: t.z,
      armTimer: 0.65,
      life: 14,
    });
  }

  public update(dt: number, elapsed: number) {
    if (this.finished) return;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    // Powerup animation & respawn
    if (this.powerupActive) {
      this.powerupMesh.visible = true;
      this.powerupMesh.rotation.y += dt * 2.5;
      this.powerupMesh.position.y = 1.1 + Math.sin(elapsed * 4) * 0.22;
    } else {
      this.powerupMesh.visible = false;
      this.powerupRespawn -= dt;
      if (this.powerupRespawn <= 0) this.powerupActive = true;
    }

    for (const t of this.tanks) {
      if (t.respawnTimer > 0) {
        t.respawnTimer -= dt;
        if (t.respawnTimer <= 0) {
          const sp = this.spawnPoint(t.id);
          t.x = sp.x;
          t.z = sp.z;
          t.hp = 2;
          t.shieldTimer = 1.8;
          t.root.visible = true;
        }
        continue;
      }

      t.fireCd = Math.max(0, t.fireCd - dt);
      t.mineCd = Math.max(0, t.mineCd - dt);
      t.tripleTimer = Math.max(0, t.tripleTimer - dt);
      t.shieldTimer = Math.max(0, t.shieldTimer - dt);
      t.shieldMesh.visible = t.shieldTimer > 0;

      let ix = 0;
      let iy = 0;
      let wantFire = false;
      let wantMine = false;

      if (t.isBot) {
        // AI seeks powerup if active & close, otherwise orbits & fires at nearest alive enemy
        let targetX = 0;
        let targetZ = 0;
        let nearestEnemy: TankActor | null = null;
        let bestD = Infinity;
        for (const other of this.tanks) {
          if (other.id === t.id || other.respawnTimer > 0) continue;
          const d = Math.hypot(other.x - t.x, other.z - t.z);
          if (d < bestD) {
            bestD = d;
            nearestEnemy = other;
          }
        }
        if (this.powerupActive && Math.hypot(t.x, t.z) < 8) {
          targetX = 0;
          targetZ = 0;
        } else if (nearestEnemy) {
          // Strafe perpendicular when close, approach when far
          const dx = nearestEnemy.x - t.x;
          const dz = nearestEnemy.z - t.z;
          const d = Math.max(1, bestD);
          if (bestD > 9) {
            targetX = t.x + dx;
            targetZ = t.z + dz;
          } else {
            const strafe = Math.sin(elapsed * 1.4 + t.id) > 0 ? 1 : -1;
            targetX = t.x - (dz / d) * 6 * strafe;
            targetZ = t.z + (dx / d) * 6 * strafe;
          }
          t.aimAngle = Math.atan2(dx, dz);
          if (t.fireCd <= 0 && bestD < 18) wantFire = true;
          if (t.mineCd <= 0 && bestD < 4.5) wantMine = true;
        }
        const mx = targetX - t.x;
        const mz = targetZ - t.z;
        const md = Math.hypot(mx, mz) || 1;
        ix = mx / md;
        iy = mz / md;
      } else {
        const inp = this.bridge.getInput(t.id);
        ix = inp.x;
        iy = inp.y;
        if (inp.na !== t.lastNa) {
          t.lastNa = inp.na;
          wantFire = true;
        } else if (inp.a && t.fireCd <= 0) {
          wantFire = true;
        }
        if (inp.nb !== t.lastNb) {
          t.lastNb = inp.nb;
          wantMine = true;
        }
      }

      const mag = Math.hypot(ix, iy);
      if (mag > 0.08) {
        const nx = ix / Math.max(1, mag);
        const nz = iy / Math.max(1, mag);
        const speed = 10.2;
        t.vx = nx * speed;
        t.vz = nz * speed;
        const moveHeading = Math.atan2(nx, nz);
        t.root.rotation.y = moveHeading;
        if (!t.isBot) t.aimAngle = moveHeading;
      } else {
        t.vx *= 0.8;
        t.vz *= 0.8;
      }

      t.turret.rotation.y = t.aimAngle - t.root.rotation.y;

      t.x = THREE.MathUtils.clamp(t.x + t.vx * dt, -ARENA_HALF + 1.1, ARENA_HALF - 1.1);
      t.z = THREE.MathUtils.clamp(t.z + t.vz * dt, -ARENA_HALF + 1.1, ARENA_HALF - 1.1);

      // Obstacle AABB push-out
      for (const ob of this.obstacles) {
        const ex = ob.hx + 0.95;
        const ez = ob.hz + 0.95;
        const dx = t.x - ob.x;
        const dz = t.z - ob.z;
        if (Math.abs(dx) < ex && Math.abs(dz) < ez) {
          const ox = ex - Math.abs(dx);
          const oz = ez - Math.abs(dz);
          if (ox < oz) t.x += dx >= 0 ? ox : -ox;
          else t.z += dz >= 0 ? oz : -oz;
        }
      }

      t.root.position.set(t.x, 0, t.z);

      // Center Powerup pickup
      if (this.powerupActive && Math.hypot(t.x, t.z) < 1.85) {
        this.powerupActive = false;
        this.powerupRespawn = 12;
        t.tripleTimer = 9;
        t.shieldTimer = 5;
        this.bridge.playSfx("score");
        this.bridge.vibrate(t.id, 60);
        this.bursts.emitShockwave(t.root.position, 0xfacc15, 3.5, 0.35);
      }

      if (wantFire && t.fireCd <= 0) this.fireCannon(t);
      if (wantMine && t.mineCd <= 0) this.dropMine(t);
    }

    // Update shells + wall/bunker ricochet + tank hits
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life -= dt;
      let nextX = s.x + s.vx * dt;
      let nextZ = s.z + s.vz * dt;
      let remove = s.life <= 0;

      // Perimeter wall bounce
      if (Math.abs(nextX) > ARENA_HALF - 0.3) {
        if (s.bouncesLeft > 0) {
          s.vx = -s.vx;
          s.bouncesLeft--;
          nextX = THREE.MathUtils.clamp(nextX, -ARENA_HALF + 0.3, ARENA_HALF - 0.3);
        } else remove = true;
      }
      if (Math.abs(nextZ) > ARENA_HALF - 0.3) {
        if (s.bouncesLeft > 0) {
          s.vz = -s.vz;
          s.bouncesLeft--;
          nextZ = THREE.MathUtils.clamp(nextZ, -ARENA_HALF + 0.3, ARENA_HALF - 0.3);
        } else remove = true;
      }

      // Bunker bounce
      for (const ob of this.obstacles) {
        const dx = nextX - ob.x;
        const dz = nextZ - ob.z;
        if (Math.abs(dx) < ob.hx + 0.25 && Math.abs(dz) < ob.hz + 0.25) {
          if (s.bouncesLeft > 0) {
            s.bouncesLeft--;
            if (ob.hx + 0.25 - Math.abs(dx) < ob.hz + 0.25 - Math.abs(dz)) {
              s.vx = -s.vx;
            } else {
              s.vz = -s.vz;
            }
            nextX = s.x + s.vx * dt;
            nextZ = s.z + s.vz * dt;
          } else {
            remove = true;
          }
          break;
        }
      }

      s.x = nextX;
      s.z = nextZ;
      s.mesh.position.set(s.x, 0.82, s.z);

      // Hit check against tanks
      if (!remove) {
        for (const t of this.tanks) {
          if (t.id === s.ownerId || t.respawnTimer > 0) continue;
          if (Math.hypot(t.x - s.x, t.z - s.z) < 1.25) {
            remove = true;
            this.damageTank(t, s.ownerId);
            break;
          }
        }
      }

      if (remove) {
        this.bursts.emitBurst(s.mesh.position, s.color, 5, 5, 14);
        this.scene.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.shells.splice(i, 1);
      }
    }

    // Update proximity mines
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      m.armTimer = Math.max(0, m.armTimer - dt);
      m.life -= dt;
      let detonate = m.life <= 0;

      if (m.armTimer <= 0) {
        for (const t of this.tanks) {
          if (t.respawnTimer > 0 || t.id === m.ownerId) continue;
          if (Math.hypot(t.x - m.x, t.z - m.z) < 1.85) {
            detonate = true;
            this.damageTank(t, m.ownerId, 2);
          }
        }
      }

      if (detonate) {
        this.bursts.emitBurst(m.mesh.position, 0xf97316, 16, 9, 14);
        this.bursts.emitShockwave(m.mesh.position, 0xef4444, 3.8, 0.35);
        this.bridge.playSfx("boom");
        this.scene.remove(m.mesh);
        (m.mesh.material as THREE.Material).dispose();
        this.mines.splice(i, 1);
      }
    }

    this.bursts.update(dt);
    const visibleTanks = this.tanks.filter((t) => t.respawnTimer <= 0);
    this.camCtrl.update(
      this.camera,
      (visibleTanks.length > 0 ? visibleTanks : this.tanks).map(
        (t) => t.root.position
      ),
      dt
    );

    this.hudTimer += dt;
    if (this.hudTimer >= 0.15) {
      this.hudTimer = 0;
      const sorted = [...this.tanks].sort((a, b) => b.kills - a.kills);
      this.bridge.onHudUpdate({
        timeLeftSec: Math.ceil(this.timeLeft),
        statusText: `هدف شکار: ${TARGET_KILLS} امتیاز`,
        subText: "گلوله‌ها یک بار از دیوار کمانه می‌کنند • جعبه طلایی = ۳ تیر!",
        rows: sorted.map((t) => ({
          id: t.id,
          name: t.name,
          color: t.color,
          score: t.kills,
          badge: t.respawnTimer > 0 ? "در حال بازگشت..." : `${t.kills} شکار`,
          alive: t.respawnTimer <= 0,
          isBot: t.isBot,
        })),
      });
    }

    if (this.timeLeft <= 0) {
      this.finishMatch();
    }
  }

  private damageTank(victim: TankActor, attackerId: number, dmg = 1) {
    if (victim.shieldTimer > 0) {
      victim.shieldTimer = 0;
      this.bridge.playSfx("hit");
      this.bursts.emitShockwave(victim.root.position, 0x38bdf8, 2.5, 0.25);
      return;
    }

    victim.hp -= dmg;
    this.bridge.vibrate(victim.id, 75);
    if (victim.hp > 0) {
      this.bridge.playSfx("hit");
      this.bursts.emitBurst(victim.root.position, 0xfbbf24, 8, 6, 14);
      return;
    }

    // Destroyed!
    victim.respawnTimer = 2.4;
    victim.root.visible = false;
    this.bridge.playSfx("boom");
    this.camCtrl.addShake(0.5);
    this.bursts.emitBurst(
      new THREE.Vector3(victim.x, 0.7, victim.z),
      victim.color,
      22,
      10,
      15
    );
    this.bursts.emitShockwave(victim.root.position, 0xf97316, 4.2, 0.38);

    const attacker = this.tanks.find((a) => a.id === attackerId);
    if (attacker && attacker.id !== victim.id) {
      attacker.kills++;
      this.bridge.vibrate(attacker.id, 45);
      if (attacker.kills >= TARGET_KILLS) {
        this.finishMatch();
      }
    }
  }

  private finishMatch() {
    if (this.finished) return;
    this.finished = true;
    this.bridge.playSfx("win");
    const sorted = [...this.tanks].sort((a, b) => b.kills - a.kills);
    const winner = sorted[0];
    this.bridge.onFinish({
      winnerName: winner.name,
      winnerColor: winner.color,
      subtitle: `فرمانده میدان تانک‌ها با ${winner.kills} شکار مستقیم!`,
      rows: sorted.map((t) => ({
        id: t.id,
        name: t.name,
        color: t.color,
        score: t.kills,
        badge: `${t.kills} شکار`,
        isBot: t.isBot,
      })),
    });
  }

  public dispose() {
    this.shellGeo.dispose();
    this.mineGeo.dispose();
    this.bursts.dispose();
    disposeObject3D(this.scene);
  }
}
