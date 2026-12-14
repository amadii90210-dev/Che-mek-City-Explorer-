import * as THREE from 'three';
import { createIronManVisualRig } from './chelmekIronManModel';
import type { ChelmekPlayerRig } from './chelmekModels';
import type { EntityTextureSet } from './chelmekTextures';

const _footL = new THREE.Vector3();
const _footR = new THREE.Vector3();

export function createDetailedIronManRig(
  lowPerf: boolean,
  textures?: EntityTextureSet,
): ChelmekPlayerRig {
  const g = new THREE.Group();
  g.name = 'ironman_rig_root';

  const visual = createIronManVisualRig(lowPerf, textures);
  g.add(visual.root);

  // Invisible weaponMount kept only to satisfy shared ChelmekPlayerRig contract (Iron Man uses palm repulsors + unibeam)
  const weaponMount = new THREE.Group();
  weaponMount.visible = false;
  visual.visualPivot.add(weaponMount);

  const footMarkerL = new THREE.Object3D();
  footMarkerL.position.set(0.21, 0, 0.04);
  visual.visualPivot.add(footMarkerL);

  const footMarkerR = new THREE.Object3D();
  footMarkerR.position.set(-0.21, 0, 0.04);
  visual.visualPivot.add(footMarkerR);

  let curFlightMix = 0;
  let curPitchRad = 0;
  let curBankRad = 0;
  let curSpeedNorm = 0;
  let curBoost = 0;
  let curFlightTime = 0;

  let curLeftFx = 0;
  let curRightFx = 0;
  let curUnibeamFx = 0;

  return {
    g,
    weaponMount,
    characterId: 'ironman',
    inspectMeta: {
      hasSssSkin: false,
      morphCount: 0,
      hasTwoLayerEyes: false,
      hasHairCards: false,
      isMech: true,
      hasTransformRig: false,
      getFootWorldY: () => {
        const fbxFeet = visual.getFootOffsets();
        if (fbxFeet) return fbxFeet;
        footMarkerL.getWorldPosition(_footL);
        footMarkerR.getWorldPosition(_footR);
        return [_footL.y, _footR.y];
      },
    },
    pose: (
      walkPhase,
      walkMix,
      sprintMix,
      time,
      aimMix = 0,
      aimPitch = 0,
      recoil = 0,
    ) => {
      if (curFlightMix > 0.04) {
        // Whole-body Iron Man flight pose
        const hoverBob = Math.sin(time * 3.1) * 0.065 * (1 - Math.min(0.7, curSpeedNorm));
        const forwardPitch =
          (0.18 + 0.88 * curSpeedNorm + 0.14 * curBoost) * curFlightMix +
          curPitchRad * 0.65 * curFlightMix;
        const turnRoll = -curBankRad * curFlightMix;
        const flightLeanY = Math.sin(time * 2.2) * 0.03 * curFlightMix;

        visual.visualPivot.position.set(0, hoverBob * curFlightMix, -recoil * 0.06);
        visual.visualPivot.rotation.set(
          THREE.MathUtils.clamp(forwardPitch, -0.55, 1.32),
          flightLeanY,
          THREE.MathUtils.clamp(turnRoll, -0.78, 0.78),
        );

        const isAiming = aimMix > 0.1 || curRightFx > 0.1 || curLeftFx > 0.1;
        const streamRotX = 0.76 + curSpeedNorm * 0.35 + curBoost * 0.18;
        const lPitch = isAiming ? -1.42 + aimPitch * 0.75 : streamRotX;
        const rPitch = isAiming ? -1.42 + aimPitch * 0.75 : streamRotX;
        const lRoll = isAiming ? -0.18 : -0.34;
        const rRoll = isAiming ? 0.18 : 0.34;
        const legTrailing = 0.20 + curSpeedNorm * 0.22 + Math.sin(time * 3.5) * 0.04;

        if (visual.hasExternalModel()) {
          visual.applyBonePose({
            headPitch: -0.52 * curFlightMix + aimPitch * 0.25,
            headYaw: turnRoll * 0.18,
            spinePitch: -0.12 * curFlightMix,
            armLeftPitch: lPitch,
            armLeftRoll: lRoll,
            armRightPitch: rPitch,
            armRightRoll: rRoll,
            forearmLeftBend: isAiming ? -0.08 : -0.22,
            forearmRightBend: isAiming ? -0.08 : -0.22,
            legLeftPitch: legTrailing,
            legLeftRoll: -0.04,
            legRightPitch: legTrailing,
            legRightRoll: 0.04,
            shinLeftBend: 0.16 + curSpeedNorm * 0.12,
            shinRightBend: 0.16 + curSpeedNorm * 0.12,
          });
        } else {
          if (visual.leftArmNode && visual.rightArmNode && visual.leftLegNode && visual.rightLegNode) {
            if (isAiming) {
              visual.rightArmNode.rotation.set(-Math.PI / 2 + aimPitch * 0.75, -0.08, 0.12);
              visual.leftArmNode.rotation.set(-Math.PI / 2 + aimPitch * 0.75, 0.08, -0.12);
            } else {
              visual.leftArmNode.rotation.set(streamRotX, 0.05, 0.18);
              visual.rightArmNode.rotation.set(streamRotX, -0.05, -0.18);
            }
            visual.leftLegNode.rotation.set(legTrailing, 0, 0.06);
            visual.rightLegNode.rotation.set(legTrailing, 0, -0.06);
          }
          visual.applyBonePose({
            headPitch: 0,
            headYaw: 0,
            spinePitch: 0,
            armLeftPitch: 0,
            armLeftRoll: 0,
            armRightPitch: 0,
            armRightRoll: 0,
            forearmLeftBend: 0,
            forearmRightBend: 0,
            legLeftPitch: 0,
            legLeftRoll: 0,
            legRightPitch: 0,
            legRightRoll: 0,
            shinLeftBend: 0,
            shinRightBend: 0,
          });
        }

        visual.setFlightVfx(curFlightMix, curBoost, curFlightTime || time);
        visual.setCombatVfx(curLeftFx, curRightFx, curUnibeamFx, time);
        return;
      }

      // Grounded locomotion kinematics
      const strideSin = Math.sin(walkPhase);
      const stepBob = Math.abs(Math.cos(walkPhase)) * (0.042 + 0.036 * sprintMix) * walkMix;
      const idleBreath = Math.sin(time * 2.1) * 0.008 * (1 - walkMix);
      const walkLeanX = (0.055 + 0.13 * sprintMix) * walkMix;
      const walkSwayZ = strideSin * 0.038 * walkMix;
      const walkYawY = Math.cos(walkPhase) * 0.052 * walkMix;

      const aimTiltX = aimMix * (-0.04 + aimPitch * 0.18) - recoil * 0.09;
      visual.visualPivot.position.set(0, stepBob + idleBreath, -recoil * 0.045);
      visual.visualPivot.rotation.set(
        walkLeanX + aimTiltX,
        THREE.MathUtils.lerp(walkYawY, -0.06, aimMix),
        walkSwayZ,
      );

      const rArmAim = Math.max(aimMix, curRightFx);
      const lArmAim = curLeftFx;
      const walkArmL = -strideSin * (0.45 + 0.18 * sprintMix) * walkMix;
      const walkArmR = strideSin * (0.45 + 0.18 * sprintMix) * walkMix;

      if (visual.hasExternalModel()) {
        const legSwing = strideSin * (0.52 + 0.16 * sprintMix) * walkMix;
        const shinBendL = Math.max(0, -strideSin) * (0.62 + 0.24 * sprintMix) * walkMix;
        const shinBendR = Math.max(0, strideSin) * (0.62 + 0.24 * sprintMix) * walkMix;
        visual.applyBonePose({
          headPitch: aimPitch * 0.45 * Math.max(aimMix, rArmAim, lArmAim) + Math.sin(time * 1.4) * 0.025 * (1 - walkMix),
          headYaw: Math.sin(time * 0.85) * 0.04 * (1 - walkMix) * (1 - aimMix),
          spinePitch: walkLeanX * 0.45,
          armLeftPitch: THREE.MathUtils.lerp(walkArmL, -1.42 + aimPitch * 0.8, lArmAim) - recoil * 0.15 * lArmAim,
          armLeftRoll: THREE.MathUtils.lerp(-0.52 + Math.sin(time * 2.1) * 0.015, -0.20, lArmAim),
          armRightPitch: THREE.MathUtils.lerp(walkArmR, -1.42 + aimPitch * 0.8, rArmAim) - recoil * 0.15 * rArmAim,
          armRightRoll: THREE.MathUtils.lerp(0.52 - Math.sin(time * 2.1) * 0.015, 0.20, rArmAim),
          forearmLeftBend: THREE.MathUtils.lerp(-0.22 - (0.28 + 0.18 * sprintMix) * walkMix, -0.08, lArmAim),
          forearmRightBend: THREE.MathUtils.lerp(-0.22 - (0.28 + 0.18 * sprintMix) * walkMix, -0.08, rArmAim),
          legLeftPitch: legSwing,
          legLeftRoll: -0.03,
          legRightPitch: -legSwing,
          legRightRoll: 0.03,
          shinLeftBend: shinBendL,
          shinRightBend: shinBendR,
        });
      } else {
        if (visual.leftArmNode && visual.rightArmNode && visual.leftLegNode && visual.rightLegNode) {
          visual.leftLegNode.rotation.set(strideSin * (0.55 + 0.15 * sprintMix) * walkMix, 0, 0.04);
          visual.rightLegNode.rotation.set(-strideSin * (0.55 + 0.15 * sprintMix) * walkMix, 0, -0.04);
          visual.leftArmNode.rotation.set(
            THREE.MathUtils.lerp(walkArmL, -Math.PI / 2 + aimPitch * 0.8, lArmAim),
            0.04,
            -0.1,
          );
          visual.rightArmNode.rotation.set(
            THREE.MathUtils.lerp(walkArmR, -Math.PI / 2 + aimPitch * 0.8, rArmAim),
            -0.04,
            0.1,
          );
        }
        visual.applyBonePose({
          headPitch: 0,
          headYaw: 0,
          spinePitch: 0,
          armLeftPitch: 0,
          armLeftRoll: 0,
          armRightPitch: 0,
          armRightRoll: 0,
          forearmLeftBend: 0,
          forearmRightBend: 0,
          legLeftPitch: 0,
          legLeftRoll: 0,
          legRightPitch: 0,
          legRightRoll: 0,
          shinLeftBend: 0,
          shinRightBend: 0,
        });
      }

      visual.setFlightVfx(0, 0, time);
      visual.setCombatVfx(curLeftFx, curRightFx, curUnibeamFx, time);
    },
    ride: () => {
      curFlightMix = 0;
      visual.visualPivot.position.set(0, -0.12, 0);
      visual.visualPivot.rotation.set(0.24, 0, 0);
      if (visual.hasExternalModel()) {
        visual.applyBonePose({
          headPitch: 0,
          headYaw: 0,
          spinePitch: -0.06,
          armLeftPitch: -0.82,
          armLeftRoll: -0.42,
          armRightPitch: -0.82,
          armRightRoll: 0.42,
          forearmLeftBend: -0.45,
          forearmRightBend: -0.45,
          legLeftPitch: -1.18,
          legLeftRoll: -0.08,
          legRightPitch: -1.18,
          legRightRoll: 0.08,
          shinLeftBend: 1.05,
          shinRightBend: 1.05,
        });
      }
      visual.setFlightVfx(0, 0, 0);
      visual.setCombatVfx(0, 0, 0, 0);
    },
    setJacket: () => {
      // Nie zmieniaj oryginalnych materiałów modelu Iron Mana
    },
    setFlightState: (flightMix, pitchRad, bankRad, speedNorm, boost, time) => {
      curFlightMix = THREE.MathUtils.clamp(flightMix, 0, 1);
      curPitchRad = pitchRad;
      curBankRad = bankRad;
      curSpeedNorm = THREE.MathUtils.clamp(speedNorm, 0, 1.2);
      curBoost = THREE.MathUtils.clamp(boost, 0, 1);
      curFlightTime = time;
    },
    setRepulsorFx: (leftInt, rightInt, unibeamInt, time = 0) => {
      curLeftFx = leftInt;
      curRightFx = rightInt;
      curUnibeamFx = unibeamInt;
      visual.setCombatVfx(leftInt, rightInt, unibeamInt, time);
    },
    getRepulsorWorldPos: (side, out) => {
      const anchor = side > 0 ? visual.leftPalmAnchor : visual.rightPalmAnchor;
      anchor.getWorldPosition(out);
      return out;
    },
    getUnibeamWorldPos: (out) => {
      visual.chestAnchor.getWorldPosition(out);
      return out;
    },
    setAbilityFx: (intensity, time = 0) => {
      const pulse = intensity > 0.01 ? Math.max(curUnibeamFx, intensity * 0.4) : curUnibeamFx;
      visual.setCombatVfx(curLeftFx, curRightFx, pulse, time);
    },
    dispose: () => {
      visual.dispose();
    },
  };
}
