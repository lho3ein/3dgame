import type { Game3DInstance } from "@/lib/engine/threeEngine";

/**
 * Dynamic On-Demand 3D Game Module Loader.
 * Each 3D game is code-split into its own chunk and loaded only when launched,
 * keeping initial page load instant and GPU memory minimal.
 */
export async function createGame3DBySlug(slug: string): Promise<Game3DInstance> {
  switch (slug) {
    case "nitro-circuit": {
      const { NitroCircuitGame } = await import("@/games/nitroCircuit");
      return new NitroCircuitGame();
    }
    case "sky-sumo": {
      const { SkySumoGame } = await import("@/games/skySumo");
      return new SkySumoGame();
    }
    case "voxel-tanks": {
      const { VoxelTanksGame } = await import("@/games/voxelTanks");
      return new VoxelTanksGame();
    }
    case "turbo-ball": {
      const { TurboBallGame } = await import("@/games/turboBall");
      return new TurboBallGame();
    }
    case "hex-a-fall": {
      const { HexAFallGame } = await import("@/games/hexAFall");
      return new HexAFallGame();
    }
    case "meteor-storm": {
      const { MeteorStormGame } = await import("@/games/meteorStorm");
      return new MeteorStormGame();
    }
    case "turf-rollers": {
      const { TurfRollersGame } = await import("@/games/turfRollers");
      return new TurfRollersGame();
    }
    case "crown-hill":
    default: {
      const { CrownHillGame } = await import("@/games/crownHill");
      return new CrownHillGame();
    }
  }
}
