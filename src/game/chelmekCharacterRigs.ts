import * as THREE from 'three';
import type { CharacterId } from './chelmekCharacters';
import { createGlbCharacterRig } from './chelmekGlbCharacterRig';
import { createDetailedIronManRig } from './chelmekIronManRig';
import type { ChelmekPlayerRig } from './chelmekModels';
import type { EntityTextureSet } from './chelmekTextures';
import type { SharedUniforms } from './chelmekTypes';

export type { ChelmekPlayerRig };

/** Zwalnia wyłącznie geometrie i materiały utworzone przez dany rig (nie usuwa współdzielonych tekstur). */
export function disposeObjectGeometriesAndMaterials(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) geos.add(mesh.geometry);
    if (Array.isArray(mesh.material)) {
      for (const m of mesh.material) mats.add(m);
    } else if (mesh.material) {
      mats.add(mesh.material);
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}

/**
 * Wspólna fabryka 3 grywalnych postaci 3D (Neo, Wonder Woman, Iron Man).
 */
export function createPlayableCharacterRig(
  characterId: CharacterId,
  textures: EntityTextureSet,
  uniforms?: SharedUniforms,
): ChelmekPlayerRig {
  if (characterId === 'ironman') {
    return createDetailedIronManRig(false, textures);
  }
  return createGlbCharacterRig(characterId === 'wonderwoman' ? 'wonderwoman' : 'neo', textures, uniforms);
}
