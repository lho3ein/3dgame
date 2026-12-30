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

interface StrikerCar {
  id: number;
  name: string;
  color: string;
  team: "blue" | "orange";
  isBot: boolean;
  root: THREE.Group;
  flame: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  goals: number;
  touches: number;
  lastNb: number;
}

const PITCH_X = 18.5;
const PITCH_Z = 11.5;
const GOAL_HALF_Z = 3.8;
const BALL_R = 1.15;

export class TurboBallGame implements Game3DInstance {
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private bridge!: GameRuntimeBridge;
  private camCtrl = new BroadcastCamera3D(25, 19, 0.9, 1.35);
  private bursts!: BurstSystem3D;
  private cars: StrikerCar[] = [];
  private ballMesh!: THREE.Mesh;
  private bx = 0;
  private by = BALL_R;
  private bz = 0;
  private bvx = 0;
  private bvy = 0;
  private bvz = 0;
  private blueScore = 0;
  private orangeScore = 0;
  private lastTouchedBy: StrikerCar | null = null;
  private goalPause = 0;
  private timeLeft = 100;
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
    setupArenaLighting(scene, 0x070d1c, 42, 110);
    this.bursts = new BurstSystem3D(scene);

    // Lush stadium turf pitch
    const pitch = new THREE.Mesh(
      new THREE.BoxGeometry(PITCH_X * 2, 0.4, PITCH_Z * 2),
      new THREE.MeshStandardMaterial({ color: 0x0e3a2c, roughness: 0.75 })
    );
    pitch.position.y = -0.2;
    pitch.receiveShadow = true;
    scene.add(pitch);

    // Center white line & circle
    const lineMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    const midLine = new THREE.Mesh(new THREE.PlaneGeometry(0.22, PITCH_Z * 2), lineMat);
    midLine.rotation.x = -Math.PI / 2;
    midLine.position.y = 0.02;
    scene.add(midLine);

    const circle = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.42, 36), lineMat);
    circle.rotation.x = -Math.PI / 2;
    circle.position.y = 0.02;
    scene.add(circle);

    // Neon arena glass walls (leaving goal openings on -X and +X)
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.5,
    });
    for (const sz of [-1, 1]) {
      const sideWall = new THREE.Mesh(
        new THREE.BoxGeometry(PITCH_X * 2 + 1, 1.8, 0.6),
        wallMat
      );
      sideWall.position.set(0, 0.9, sz * (PITCH_Z + 0.3));
      scene.add(sideWall);
    }

    // Back wall segments flanking the goals + glowing 3D Goal Nets
    const sideBackLen = PITCH_Z - GOAL_HALF_Z;
    for (const sx of [-1, 1]) {
      const teamHex = sx < 0 ? 0x3b82f6 : 0xf97316;
      for (const sz of [-1, 1]) {
        const seg = new THREE.Mesh(
          new THREE.BoxGeometry(0.6, 1.8, sideBackLen),
          wallMat
        );
        seg.position.set(
          sx * (PITCH_X + 0.3),
          0.9,
          sz * (GOAL_HALF_Z + sideBackLen / 2)
        );
        scene.add(seg);
      }

      // Glowing 3D Goal Frame & Net Box
      const goalFrame = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 3.2, GOAL_HALF_Z * 2),
        new THREE.MeshStandardMaterial({
          color: teamHex,
          emissive: teamHex,
          emissiveIntensity: 0.35,
          transparent: true,
          opacity: 0.28,
          wireframe: false,
        })
      );
      goalFrame.position.set(sx * (PITCH_X + 1.2), 1.6, 0);
      scene.add(goalFrame);
    }

    // Giant 3D Glowing Soccer Ball
    this.ballMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(BALL_R, 2),
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.22,
        roughness: 0.25,
        metalness: 0.35,
        flatShading: true,
      })
    );
    this.ballMesh.castShadow = true;
    this.ballMesh.position.set(0, BALL_R, 0);
    scene.add(this.ballMesh);

    // Divide players evenly into Blue (-X, defends left, attacks +X) and Orange (+X, attacks -X)
    this.cars = bridge.players.map((p, idx) => {
      const team: "blue" | "orange" = idx % 2 === 0 ? "blue" : "orange";
      const teamColor = team === "blue" ? "#3b82f6" : "#f97316";
      const { root, flame } = buildSportsCar3D(teamColor);
      const label = createNameSprite(p.name, p.color);
      label.position.set(0, 1.9, 0);
      root.add(label);
      scene.add(root);

      return {
        id: p.id,
        name: p.name,
        color: teamColor,
        team,
        isBot: !!p.isBot,
        root,
        flame,
        x: 0,
        y: 0.05,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        heading: team === "blue" ? Math.PI / 2 : -Math.PI / 2,
        goals: 0,
        touches: 0,
        lastNb: 0,
      };
    });

    this.resetKickoff();
  }

  private resetKickoff() {
    this.bx = 0;
    this.by = BALL_R + 1.8;
    this.bz = 0;
    this.bvx = 0;
    this.bvy = 0;
    this.bvz = 0;
    this.lastTouchedBy = null;

    let bIdx = 0;
    let oIdx = 0;
    for (const c of this.cars) {
      const slot = c.team === "blue" ? bIdx++ : oIdx++;
      const sx = (c.team === "blue" ? -1 : 1) * (6.5 + Math.floor(slot / 2) * 3.5);
      const sz = slot === 0 ? 0 : (slot % 2 === 1 ? 1 : -1) * 4.2;
      c.x = sx;
      c.y = 0.05;
      c.z = sz;
      c.vx = 0;
      c.vy = 0;
      c.vz = 0;
      c.heading = c.team === "blue" ? Math.PI / 2 : -Math.PI / 2;
      c.root.position.set(c.x, c.y, c.z);
      c.root.rotation.y = c.heading;
    }
  }

  public update(dt: number, elapsed: number) {
    if (this.finished) return;

    if (this.goalPause > 0) {
      this.goalPause -= dt;
      this.bursts.update(dt);
      if (this.goalPause <= 0) {
        this.resetKickoff();
      }
      return;
    }

    this.timeLeft = Math.max(0, this.timeLeft - dt);

    for (const c of this.cars) {
      let ix = 0;
      let iy = 0;
      let boost = false;
      let jumpFlip = false;

      if (c.isBot) {
        // AI positions behind ball relative to opponent goal (+X for blue, -X for orange)
        const attackDir = c.team === "blue" ? 1 : -1;
        const aimX = this.bx - attackDir * 1.4;
        const aimZ = this.bz * 0.92;
        const dx = aimX - c.x;
        const dz = aimZ - c.z;
        const d = Math.hypot(dx, dz) || 1;
        ix = dx / d;
        iy = dz / d;
        boost = d > 5.5 && Math.abs(dx) > 2;
        if (Math.hypot(this.bx - c.x, this.bz - c.z) < 2.4 && c.y <= 0.1) {
          jumpFlip = Math.random() < 0.06;
        }
      } else {
        const inp = this.bridge.getInput(c.id);
        ix = inp.x;
        iy = inp.y;
        boost = inp.a;
        if (inp.nb !== c.lastNb) {
          c.lastNb = inp.nb;
          jumpFlip = true;
        }
      }

      c.flame.visible = boost;
      const mag = Math.hypot(ix, iy);
      if (mag > 0.08) {
        const nx = ix / Math.max(1, mag);
        const nz = iy / Math.max(1, mag);
        const accel = (boost ? 36 : 24) * (c.isBot ? 0.88 : 1);
        c.vx += nx * accel * dt;
        c.vz += nz * accel * dt;
        c.heading = Math.atan2(nx, nz);
      }

      if (jumpFlip && c.y <= 0.1) {
        c.vy = 9.5;
        c.vx += Math.sin(c.heading) * 6;
        c.vz += Math.cos(c.heading) * 6;
        this.bridge.playSfx("jump");
      }

      c.vy -= 26 * dt;
      c.vx *= Math.exp(-2.4 * dt);
      c.vz *= Math.exp(-2.4 * dt);

      c.x = THREE.MathUtils.clamp(c.x + c.vx * dt, -PITCH_X + 0.9, PITCH_X - 0.9);
      c.z = THREE.MathUtils.clamp(c.z + c.vz * dt, -PITCH_Z + 0.9, PITCH_Z - 0.9);
      c.y += c.vy * dt;
      if (c.y < 0.05) {
        c.y = 0.05;
        c.vy = 0;
      }

      c.root.position.set(c.x, c.y, c.z);
      c.root.rotation.y = c.heading;

      // Car-to-Ball 3D Strike Physics!
      const dx = this.bx - c.x;
      const dy = this.by - (c.y + 0.55);
      const dz = this.bz - c.z;
      const dist = Math.hypot(dx, dy, dz);
      const minD = BALL_R + 1.05;
      if (dist > 0.001 && dist < minD) {
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minD - dist;
        this.bx += nx * overlap;
        this.bz += nz * overlap;

        const carSpd = Math.hypot(c.vx, c.vz);
        const power = Math.max(11, carSpd * (boost ? 1.55 : 1.25));
        this.bvx = nx * power + c.vx * 0.45;
        this.bvz = nz * power + c.vz * 0.45;
        this.bvy = Math.min(11, 3.2 + (c.y > 0.2 ? 4.5 : 0) + carSpd * 0.18);

        this.lastTouchedBy = c;
        c.touches++;
        this.bridge.playSfx("hit");
        this.bridge.vibrate(c.id, 40);
        this.bursts.emitBurst(this.ballMesh.position, c.color, 7, 6, 14);
      }
    }

    // Ball physics + wall bounces + Goal detection!
    this.bvy -= 20 * dt;
    this.bvx *= Math.exp(-0.55 * dt);
    this.bvz *= Math.exp(-0.55 * dt);

    this.bx += this.bvx * dt;
    this.by += this.bvy * dt;
    this.bz += this.bvz * dt;

    if (this.by < BALL_R) {
      this.by = BALL_R;
      if (this.bvy < -1.5) this.bvy = -this.bvy * 0.62;
      else this.bvy = 0;
    }

    if (Math.abs(this.bz) > PITCH_Z - BALL_R) {
      this.bz = Math.sign(this.bz) * (PITCH_Z - BALL_R);
      this.bvz = -this.bvz * 0.82;
    }

    const inGoalMouth = Math.abs(this.bz) < GOAL_HALF_Z - 0.3;
    if (!inGoalMouth && Math.abs(this.bx) > PITCH_X - BALL_R) {
      this.bx = Math.sign(this.bx) * (PITCH_X - BALL_R);
      this.bvx = -this.bvx * 0.82;
    } else if (inGoalMouth && Math.abs(this.bx) > PITCH_X + 0.6) {
      // GOAL SCORED!!
      const scoredOnRight = this.bx > 0; // Blue attacks right (+X), Orange attacks left (-X)
      if (scoredOnRight) this.blueScore++;
      else this.orangeScore++;

      if (
        this.lastTouchedBy &&
        ((scoredOnRight && this.lastTouchedBy.team === "blue") ||
          (!scoredOnRight && this.lastTouchedBy.team === "orange"))
      ) {
        this.lastTouchedBy.goals++;
      }

      const goalColor = scoredOnRight ? 0x3b82f6 : 0xf97316;
      this.bridge.playSfx("score");
      this.bridge.playSfx("boom");
      this.camCtrl.addShake(0.95);
      for (const c of this.cars) this.bridge.vibrate(c.id, 110);
      this.bursts.emitBurst(this.ballMesh.position, goalColor, 34, 13, 12);
      this.bursts.emitShockwave(this.ballMesh.position, goalColor, 8.5, 0.55);
      this.goalPause = 1.9;
    }

    this.ballMesh.position.set(this.bx, this.by, this.bz);
    this.ballMesh.rotation.z -= this.bvx * dt * 0.7;
    this.ballMesh.rotation.x += this.bvz * dt * 0.7;

    this.bursts.update(dt);
    this.camCtrl.update(
      this.camera,
      [this.ballMesh.position, ...this.cars.map((c) => c.root.position)],
      dt
    );

    this.hudTimer += dt;
    if (this.hudTimer >= 0.15) {
      this.hudTimer = 0;
      const sorted = [...this.cars].sort(
        (a, b) => b.goals - a.goals || b.touches - a.touches
      );
      this.bridge.onHudUpdate({
        timeLeftSec: Math.ceil(this.timeLeft),
        statusText: `آبی ${this.blueScore} — ${this.orangeScore} نارنجی`,
        subText:
          this.timeLeft <= 0 && this.blueScore === this.orangeScore
            ? "وقت اضافه: گل طلایی!"
            : "با A توربو بزن و با B ضربه پرشی بزن!",
        teamScores: { blue: this.blueScore, orange: this.orangeScore },
        rows: sorted.map((c) => ({
          id: c.id,
          name: c.name,
          color: c.color,
          score: c.goals,
          badge: `${c.team === "blue" ? "آبی" : "نارنجی"} • ${c.goals} گل`,
          isBot: c.isBot,
        })),
      });
    }

    // Finish when timer ends (if tied, Golden Goal overtime runs up to 25s extra)
    if (this.timeLeft <= 0 && (this.blueScore !== this.orangeScore || elapsed > 125)) {
      this.finishMatch();
    }
  }

  private finishMatch() {
    if (this.finished) return;
    this.finished = true;
    this.bridge.playSfx("win");
    const blueWon = this.blueScore >= this.orangeScore;
    const sorted = [...this.cars].sort(
      (a, b) => b.goals - a.goals || b.touches - a.touches
    );
    this.bridge.onFinish({
      winnerName: blueWon ? "تیم آبی" : "تیم نارنجی",
      winnerColor: blueWon ? "#3b82f6" : "#f97316",
      subtitle: `نتیجه نهایی استادیوم: آبی ${this.blueScore} - ${this.orangeScore} نارنجی`,
      rows: sorted.map((c) => ({
        id: c.id,
        name: c.name,
        color: c.color,
        score: c.goals,
        badge: `${c.goals} گل`,
        isBot: c.isBot,
      })),
    });
  }

  public dispose() {
    this.bursts.dispose();
    disposeObject3D(this.scene);
  }
}
