"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import {
  buildBattleTank3D,
  buildSportsCar3D,
  disposeObject3D,
} from "@/lib/engine/threeEngine";

/**
 * Interactive real-time 3D miniature arena showcase rendered on the Home Hero.
 * Proves instant 60fps WebGL 3D capability right on landing with minimal GPU footprint.
 */
export function Hero3DDiorama() {
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      40,
      el.clientWidth / Math.max(1, el.clientHeight),
      0.5,
      80
    );
    camera.position.set(0, 10.5, 14.5);
    camera.lookAt(0, 0.5, 0);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.shadowMap.enabled = true;
    el.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 1.3);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.9);
    dir.position.set(8, 16, 10);
    dir.castShadow = true;
    scene.add(dir);

    const stage = new THREE.Group();
    scene.add(stage);

    // Hexagonal 3D floating console island
    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(6.8, 5.6, 1.3, 6),
      new THREE.MeshStandardMaterial({
        color: 0x162033,
        roughness: 0.45,
        metalness: 0.3,
      })
    );
    island.position.y = -0.65;
    island.receiveShadow = true;
    stage.add(island);

    const neonRing = new THREE.Mesh(
      new THREE.RingGeometry(4.4, 4.75, 48),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide })
    );
    neonRing.rotation.x = -Math.PI / 2;
    neonRing.position.y = 0.02;
    stage.add(neonRing);

    // Center floating golden 3D Crown / Trophy
    const trophy = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.95, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xd97706,
        emissiveIntensity: 0.45,
        metalness: 0.7,
        roughness: 0.2,
      })
    );
    trophy.position.y = 1.65;
    stage.add(trophy);

    // Orbiting Red Sports Car + Blue Sports Car + Emerald Battle Tank
    const redCar = buildSportsCar3D("#ef4444");
    redCar.flame.visible = true;
    stage.add(redCar.root);

    const blueCar = buildSportsCar3D("#3b82f6");
    blueCar.flame.visible = true;
    stage.add(blueCar.root);

    const greenTank = buildBattleTank3D("#22c55e");
    greenTank.root.position.set(0, 0, 0);
    stage.add(greenTank.root);

    const onResize = () => {
      if (!el) return;
      camera.aspect = el.clientWidth / Math.max(1, el.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    };
    window.addEventListener("resize", onResize);

    let raf = 0;
    const t0 = performance.now();
    const tick = () => {
      const t = (performance.now() - t0) * 0.001;
      trophy.rotation.y = t * 1.6;
      trophy.position.y = 1.65 + Math.sin(t * 3) * 0.2;

      const r = 4.55;
      const a1 = t * 1.35;
      redCar.root.position.set(Math.cos(a1) * r, 0.04, Math.sin(a1) * r);
      redCar.root.rotation.y = Math.atan2(-Math.sin(a1), Math.cos(a1));

      const a2 = a1 + Math.PI;
      blueCar.root.position.set(Math.cos(a2) * r, 0.04, Math.sin(a2) * r);
      blueCar.root.rotation.y = Math.atan2(-Math.sin(a2), Math.cos(a2));

      const a3 = -t * 0.85;
      greenTank.root.position.set(Math.cos(a3) * 2.25, 0.02, Math.sin(a3) * 2.25);
      greenTank.root.rotation.y = Math.atan2(-Math.sin(a3), Math.cos(a3));
      greenTank.turret.rotation.y = Math.sin(t * 2.2) * 0.8;

      stage.rotation.y = Math.sin(t * 0.35) * 0.22;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div className="relative h-[300px] w-full overflow-hidden rounded-3xl border border-[#1f2a42] bg-[#0c121e] sm:h-[380px]">
      <div ref={wrapRef} className="h-full w-full" />
      <div className="pointer-events-none absolute right-3.5 bottom-3.5 left-3.5 flex items-center justify-between rounded-xl border border-white/10 bg-[#080b12]/85 px-3.5 py-2 text-[11px] text-[#cbd5e1]">
        <span className="flex items-center gap-2 font-bold text-white">
          <span className="h-2 w-2 rounded-full bg-[#22c55e]" />
          پیش‌نمایش زنده موتور سه‌بعدی WebGL (۶۰ فریم)
        </span>
        <span className="tabular-nums text-[#9aa6c1]">۱ تا ۱۰ گوشی همزمان</span>
      </div>
    </div>
  );
}
