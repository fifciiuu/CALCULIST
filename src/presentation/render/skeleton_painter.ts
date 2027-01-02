import { solveContactShadow } from '../physics/footwork_solver.ts';
import {
  type DualBufferCompositor,
  INK_CONTOUR_HEX,
  hexToAbgr,
  mixAbgr,
  toPx,
  toSize,
} from './compositor.ts';
import {
  type CompiledRamps,
  buildCompiledRamps,
  drawBoxLocal,
  drawCapsule,
  drawClothStrip,
  drawDisc,
  flushScratchLayer,
  plotScratchPx,
  resetScratch,
  withCompositorAlphaRegion,
} from './skeleton_draw_ops.ts';
import type {
  SkeletonRenderOptions,
  SolvedLegChain,
  SolvedLimbChain,
  SolvedSkeletonFrame,
} from './skeleton_types.ts';

function rasterizeArmUpper(frame: SolvedSkeletonFrame, arm: SolvedLimbChain, isBackArm: boolean): void {
  const spec = frame.archetype;
  const dim = isBackArm ? 1 : 0;
  const id = spec.id;
  const pauldronR = id === 'HeavyBrute'
    ? spec.upperArmRadiusPx * 1.6
    : id === 'ColossalPinnacle'
      ? spec.upperArmRadiusPx * 1.7
      : spec.upperArmRadiusPx * 1.32;

  drawCapsule(arm.shoulderX, arm.shoulderY, arm.elbowX, arm.elbowY, spec.upperArmRadiusPx, spec.upperArmRadiusPx * 0.85, 2, id === 'FloatingCaster' ? 0 : 3, 0.2, dim);
  drawDisc(arm.shoulderX, arm.shoulderY - 0.5, pauldronR, pauldronR * 0.9, 3, 0, dim);
  if (id === 'Humanoid' || id === 'HeavyBrute' || id === 'ColossalPinnacle') {
    drawDisc(arm.shoulderX + 0.3, arm.shoulderY - pauldronR * 0.42, pauldronR * 0.65, pauldronR * 0.36, 3, 2, dim);
  }

  if (!isBackArm && (id === 'HeavyBrute' || id === 'ColossalPinnacle')) {
    drawCapsule(arm.shoulderX - 1, arm.shoulderY - pauldronR, arm.shoulderX - 2.5, arm.shoulderY - pauldronR - 3.2, 1.4, 0.6, 4, 2, 0, dim);
  }
}

function rasterizeArmFore(frame: SolvedSkeletonFrame, arm: SolvedLimbChain, isBackArm: boolean): void {
  const spec = frame.archetype;
  const dim = isBackArm ? 1 : 0;
  const id = spec.id;

  drawDisc(arm.elbowX, arm.elbowY, spec.foreArmRadiusPx * 0.92, spec.foreArmRadiusPx * 0.92, 3, 2, dim);
  drawCapsule(arm.elbowX, arm.elbowY, arm.handX, arm.handY, spec.foreArmRadiusPx * 1.12, spec.foreArmRadiusPx * 0.72, 4, 0, id === 'FloatingCaster' ? 0.75 : 0.22, dim);
  const cuffX = arm.elbowX + (arm.handX - arm.elbowX) * 0.72;
  const cuffY = arm.elbowY + (arm.handY - arm.elbowY) * 0.72;
  drawDisc(cuffX, cuffY, spec.foreArmRadiusPx * 1.02, spec.foreArmRadiusPx * 1.02, 4, 2, dim);

  const fdx = Math.sin(arm.foreAngleRad);
  const fdy = Math.cos(arm.foreAngleRad);
  const px = -fdy;
  const py = fdx;
  if (id === 'ClockworkConstruct') {
    drawCapsule(arm.handX, arm.handY, arm.handX + fdx * 3.0 + px * 1.6, arm.handY + fdy * 3.0 + py * 1.6, 1.2, 0.7, 5, 2, 0, dim);
    drawCapsule(arm.handX, arm.handY, arm.handX + fdx * 3.0 - px * 1.6, arm.handY + fdy * 3.0 - py * 1.6, 1.2, 0.7, 5, 2, 0, dim);
  } else if (id === 'FloatingCaster') {
    drawDisc(arm.handX, arm.handY, spec.foreArmRadiusPx * 0.75, spec.foreArmRadiusPx * 0.75, 5, 2, dim);
    drawCapsule(arm.handX, arm.handY, arm.handX + fdx * 2.4 + px * 0.8, arm.handY + fdy * 2.4 + py * 0.8, 0.9, 0.5, 5, 2, 0, dim);
  } else {
    drawDisc(arm.handX + fdx * 0.5, arm.handY + fdy * 0.5, spec.foreArmRadiusPx * 0.94, spec.foreArmRadiusPx * 0.88, 5, 2, dim);
  }
}

function rasterizeArm(frame: SolvedSkeletonFrame, arm: SolvedLimbChain, isBackArm: boolean): void {
  rasterizeArmUpper(frame, arm, isBackArm);
  rasterizeArmFore(frame, arm, isBackArm);
}

// Pure geometric split-elbow rule: promote backForearm+backHand over torso when reaching across/in front of chest
export function shouldPromoteBackForearm(frame: SolvedSkeletonFrame): boolean {
  if (frame.collapseProgress >= 0.2) return false;
  const spec = frame.archetype;
  const torsoCenterX = (frame.pelvisLocalX + frame.chestLocalX) * 0.5;
  const back = frame.backArmLocal;
  const front = frame.frontArmLocal;
  const handRelX = back.handX - torsoCenterX;
  const reachThreshold = spec.torsoHalfWidthWaistPx * 0.35;
  if (handRelX > reachThreshold) return true;
  const handSpan = Math.hypot(front.handX - back.handX, front.handY - back.handY);
  const twoHandMaxSpan = (spec.upperArmLengthPx + spec.foreArmLengthPx) * 0.78;
  const frontAhead = front.handX - torsoCenterX > spec.torsoHalfWidthWaistPx * 0.55;
  return frontAhead && handRelX >= -spec.torsoHalfWidthWaistPx * 0.25 && handSpan <= twoHandMaxSpan;
}

function rasterizeLeg(frame: SolvedSkeletonFrame, leg: SolvedLegChain, subPartBase: number, dim: number): void {
  const spec = frame.archetype;
  drawCapsule(leg.hipX, leg.hipY, leg.kneeX, leg.kneeY, spec.thighRadiusPx, spec.thighRadiusPx * 0.84, subPartBase, 3, 0.25, dim);
  drawDisc(leg.kneeX + 0.4, leg.kneeY, spec.shinRadiusPx * 0.95, spec.shinRadiusPx * 0.95, subPartBase + 1, 2, dim);
  drawCapsule(leg.kneeX, leg.kneeY, leg.ankleX, leg.ankleY, spec.shinRadiusPx, spec.shinRadiusPx * 0.84, subPartBase + 1, 0, 0.2, dim);
  const footTopY = leg.ankleY - 1.5;
  if (frame.collapseProgress >= 0.45) {
    if (frame.collapseOrientation === 'supine') {
      drawBoxLocal(leg.ankleX - spec.shinRadiusPx * 0.45, footTopY - 0.6, spec.shinRadiusPx * 1.55, 3.2, subPartBase + 1, 0, dim);
      drawBoxLocal(leg.ankleX + spec.shinRadiusPx * 0.25, footTopY - 2.1, spec.shinRadiusPx * 1.1, 2.2, subPartBase + 1, 2, dim);
      return;
    }
    drawBoxLocal(leg.ankleX - spec.shinRadiusPx * 1.45, footTopY + 0.4, spec.shinRadiusPx * 1.9, 2.8, subPartBase + 1, 0, dim);
    drawBoxLocal(leg.ankleX - spec.shinRadiusPx * 1.65, footTopY + 1.2, spec.shinRadiusPx * 1.0, 2.0, subPartBase + 1, 2, dim);
    return;
  }
  drawBoxLocal(leg.ankleX - spec.shinRadiusPx * 0.95, footTopY, spec.shinRadiusPx * 1.7, 3.5, subPartBase + 1, 0, dim);
  drawBoxLocal(leg.ankleX + spec.shinRadiusPx * 0.35, footTopY + 1.3, spec.shinRadiusPx * 1.45, 2.2, subPartBase + 1, 2, dim);
}

function rasterizeBackCape(frame: SolvedSkeletonFrame): void {
  const id = frame.archetype.id;
  const capeR = id === 'ColossalPinnacle' ? 4.4 : id === 'FloatingCaster' ? 2.8 : 2.1;
  drawClothStrip(frame.backClothLocal, capeR, Math.max(1.1, capeR * 0.55), 1, 1, 1);
}

function rasterizeTorsoGroup(
  frame: SolvedSkeletonFrame,
  compiled: CompiledRamps,
  skipBackCape: boolean,
  skipStaticFrontStole: boolean,
): void {
  const spec = frame.archetype;
  const id = spec.id;
  if (!skipBackCape) {
    rasterizeBackCape(frame);
  }

  if (spec.isFloating) {
    const robeFlat = frame.collapseProgress <= 0.2 ? 0 : Math.min(1, (frame.collapseProgress - 0.2) / 0.55);
    const robeDir = frame.collapseOrientation === 'supine' ? 1 : -1;
    const hemY = frame.pelvisLocalY + 13.5 * (1 - robeFlat) + Math.min(-1.4, frame.pelvisLocalY + 2.6) * robeFlat - frame.pelvisLocalY * robeFlat;
    for (let i = 0; i <= 12; i += 1) {
      const u = i / 12;
      const standX = frame.pelvisLocalX + frame.pose.clothSwayBias * u * 1.4;
      const standY = frame.pelvisLocalY + 13.5 * u;
      const flatX = frame.pelvisLocalX + robeDir * (u * 16.5);
      const flatY = frame.pelvisLocalY + (-1.4 - frame.pelvisLocalY) * u;
      const x = standX + (flatX - standX) * robeFlat;
      const y = standY + (flatY - standY) * robeFlat;
      const rx = robeFlat > 0.5 ? 2.4 + u * 1.2 : spec.torsoHalfWidthWaistPx * (1 + u * 0.65);
      const ry = robeFlat > 0.5 ? Math.max(1.4, 2.8 - u * 1.1) : 1.8;
      drawDisc(x, y, rx, ry, 3, 0, 0);
    }
    if (robeFlat < 0.65) {
      for (const jagX of [-4, -1, 2, 5]) {
        drawCapsule(
          frame.pelvisLocalX + jagX + frame.pose.clothSwayBias,
          hemY - 1,
          frame.pelvisLocalX + jagX + frame.pose.clothSwayBias * 1.4,
          hemY + 3.5,
          1.5,
          0.7,
          3,
          0,
          0,
        );
      }
    } else {
      for (const dy of [-2.4, -0.8, 0.4]) {
        drawCapsule(
          frame.pelvisLocalX + robeDir * 14.5,
          -2.4 + dy * 0.4,
          frame.pelvisLocalX + robeDir * 19.0,
          Math.min(-0.8, -1.5 + dy * 0.35),
          1.4,
          0.7,
          3,
          0,
          0,
        );
      }
    }
  } else {
    rasterizeLeg(frame, frame.backLegLocal, 2, 1);
    rasterizeLeg(frame, frame.frontLegLocal, 4, 0);
  }

  drawDisc(frame.pelvisLocalX, frame.pelvisLocalY, spec.torsoHalfWidthWaistPx * 1.05, 3.2, 6, 3, 0);

  const torsoSteps = Math.max(8, Math.ceil(spec.torsoLengthPx * 1.25));
  for (let i = 0; i <= torsoSteps; i += 1) {
    const u = i / torsoSteps;
    const tx = frame.pelvisLocalX + (frame.chestLocalX - frame.pelvisLocalX) * u;
    const ty = frame.pelvisLocalY + (frame.chestLocalY - frame.pelvisLocalY) * u;
    const rx = spec.torsoHalfWidthWaistPx * 0.9 + (spec.torsoHalfWidthTopPx - spec.torsoHalfWidthWaistPx * 0.9) * (u * u);
    drawDisc(tx, ty, rx, 2.4, 7, 0, 0);
  }

  if (id === 'ColossalPinnacle' || id === 'HeavyBrute') {
    const fauldLen = id === 'ColossalPinnacle' ? 8.5 : 5.5;
    if (frame.collapseProgress >= 0.45 && frame.collapseOrientation === 'supine') {
      drawCapsule(frame.pelvisLocalX + 1, frame.pelvisLocalY - 1.2, frame.pelvisLocalX + fauldLen, frame.pelvisLocalY - 0.6, 2.3, 1.5, 8, 0, 0);
      drawCapsule(frame.pelvisLocalX + 0.6, frame.pelvisLocalY + 1.2, frame.pelvisLocalX + fauldLen * 0.85, frame.pelvisLocalY + 1.4, 2.1, 1.4, 8, 0, 0);
    } else {
      drawCapsule(frame.pelvisLocalX - spec.torsoHalfWidthWaistPx * 0.8, frame.pelvisLocalY + 1, frame.pelvisLocalX - spec.torsoHalfWidthWaistPx * 0.98, frame.pelvisLocalY + fauldLen, 2.4, 1.6, 8, 0, 0);
      drawCapsule(frame.pelvisLocalX + spec.torsoHalfWidthWaistPx * 0.75, frame.pelvisLocalY + 1, frame.pelvisLocalX + spec.torsoHalfWidthWaistPx * 0.92, frame.pelvisLocalY + fauldLen, 2.2, 1.5, 8, 0, 0);
    }
  } else if (id === 'Humanoid') {
    drawBoxLocal(frame.pelvisLocalX - spec.torsoHalfWidthWaistPx * 0.95, frame.pelvisLocalY + 0.9, spec.torsoHalfWidthWaistPx * 1.9, 2.2, 8, 1, 1);
  }

  drawBoxLocal(frame.pelvisLocalX - spec.torsoHalfWidthWaistPx, frame.pelvisLocalY - 1.5, spec.torsoHalfWidthWaistPx * 2.05, 2.2, 8, 2, 0);
  if (id === 'Humanoid') {
    drawBoxLocal(frame.pelvisLocalX + 0.4, frame.pelvisLocalY - 1.2, 1.8, 1.6, 9, 2, 0);
  }
  if (!skipStaticFrontStole) {
    drawClothStrip(frame.frontStoleLocal, id === 'ColossalPinnacle' ? 2.4 : 1.8, 1.1, 9, id === 'ColossalPinnacle' || id === 'FloatingCaster' ? 2 : 1, 0);
  }

  const midChestX = (frame.pelvisLocalX + frame.chestLocalX) * 0.5 + 1.2;
  const midChestY = (frame.pelvisLocalY + frame.chestLocalY) * 0.5;

  if (id === 'ClockworkConstruct') {
    drawBoxLocal(midChestX - 2.5, midChestY - 3, 6, 6, 10, 3, 0, hexToAbgr('#ff9b42'));
    const grateTop = toPx(midChestY - 3);
    const grateBot = toPx(midChestY + 3);
    for (const bx of [toPx(midChestX - 0.8), toPx(midChestX + 1.4)]) {
      for (let py = grateTop; py < grateBot; py += 1) {
        plotScratchPx(bx, py, 10, 2, 0, 0, 0, compiled.inkAbgr);
      }
    }
  } else if (id === 'ColossalPinnacle') {
    drawCapsule(frame.chestLocalX - spec.torsoHalfWidthTopPx * 0.85, frame.chestLocalY - 0.5, frame.chestLocalX + spec.torsoHalfWidthTopPx * 0.95, frame.chestLocalY - 0.5, 1.8, 1.8, 10, 2, 0);
    drawDisc(midChestX + 0.8, midChestY - 1, 3.3, 3.8, 10, 3, 0);
    drawDisc(midChestX + 0.8, midChestY - 1, 2.0, 2.4, 11, 2, 0, compiled.eyeAbgr);
  } else if (id === 'HeavyBrute') {
    drawCapsule(frame.chestLocalX - 5.5, frame.chestLocalY + 1.5, frame.pelvisLocalX + 5.0, frame.pelvisLocalY - 1.5, 1.3, 1.3, 10, 2, 0);
  } else if (id === 'Humanoid') {
    drawCapsule(frame.chestLocalX - 3.6, frame.chestLocalY + 0.8, frame.pelvisLocalX + 3.4, frame.pelvisLocalY - 1.2, 0.9, 0.9, 10, 2, 0);
    drawBoxLocal(frame.chestLocalX - 2.2, frame.chestLocalY - 0.4, 5.2, 1.2, 10, 2, 0);
  }
}

function rasterizeHeadGroup(frame: SolvedSkeletonFrame, compiled: CompiledRamps, skipStaticPlume: boolean): void {
  const spec = frame.archetype;
  const id = spec.id;
  const hx = frame.headLocalX;
  const hy = frame.headLocalY;

  if (frame.collapseOrientation === 'supine' && frame.collapseProgress >= 0.45) {
    if (id === 'ColossalPinnacle') {
      for (let deg = 0; deg < 360; deg += 10) {
        const rad = (deg * Math.PI) / 180;
        drawDisc(hx - 4.5 + Math.cos(rad) * 8.5, hy - 1 + Math.sin(rad) * 4.5, 0.85, 0.85, 1, 2, 0);
      }
    }
    drawCapsule(frame.chestLocalX, frame.chestLocalY, hx + 1.5, hy, spec.headRxPx * 0.55, spec.headRxPx * 0.5, 2, 3, 0);
    if (id === 'Humanoid') {
      drawDisc(hx, hy, spec.headRyPx, spec.headRxPx, 3, 1, 0);
      if (!skipStaticPlume) drawCapsule(hx - spec.headRyPx + 1, hy + 0.5, hx - spec.headRyPx - spec.crownExtraPx, hy + 1.8, 2.2, 0.8, 3, 1, 0);
      drawBoxLocal(hx - 1.5, hy - spec.headRxPx + 0.4, 3.0, 2.4, 4, 3, 0, compiled.inkAbgr);
      const ex = toPx(hx);
      const ey = toPx(hy - spec.headRxPx + 1.2);
      plotScratchPx(ex - 1, ey, 5, 2, 0, -1, 0, compiled.eyeAbgr);
      plotScratchPx(ex + 1, ey, 5, 2, 0, -1, 0, compiled.eyeAbgr);
    } else if (id === 'HeavyBrute') {
      drawDisc(hx, hy, spec.headRyPx, spec.headRxPx, 3, 0, 0);
      drawCapsule(hx - spec.headRyPx + 0.5, hy - 0.8, hx - spec.headRyPx - 2.8, hy - 1.6, 1.4, 0.7, 4, 2, 0);
      drawBoxLocal(hx - 1.8, hy - spec.headRxPx + 0.6, 3.6, 1.3, 5, 3, 0, compiled.inkAbgr);
      plotScratchPx(toPx(hx - 0.6), toPx(hy - spec.headRxPx + 1.2), 6, 2, 0, -1, 0, compiled.eyeAbgr);
      plotScratchPx(toPx(hx + 0.8), toPx(hy - spec.headRxPx + 1.2), 6, 2, 0, -1, 0, compiled.eyeAbgr);
    } else if (id === 'FloatingCaster') {
      drawDisc(hx, hy, spec.headRyPx, spec.headRxPx, 3, 0, 0);
      drawCapsule(hx - spec.headRyPx + 1, hy + 0.4, hx - spec.headRyPx - spec.crownExtraPx, hy + 1.6, 2.8, 0.8, 3, 0, 0);
      drawBoxLocal(hx - 1.2, hy - spec.headRxPx + 0.5, 3.2, 2.6, 5, 3, 0, compiled.inkAbgr);
      plotScratchPx(toPx(hx - 0.4), toPx(hy - spec.headRxPx + 1.3), 6, 1, 0, -1, 0, compiled.eyeAbgr);
      plotScratchPx(toPx(hx + 0.8), toPx(hy - spec.headRxPx + 1.3), 6, 1, 0, -1, 0, compiled.eyeAbgr);
    } else if (id === 'ClockworkConstruct') {
      drawBoxLocal(hx - spec.headRyPx, hy - spec.headRxPx, spec.headRyPx * 2, spec.headRxPx * 2, 3, 0, 0);
      drawCapsule(hx - spec.headRyPx, hy + 0.4, hx - spec.headRyPx - spec.crownExtraPx, hy + 0.8, 1.1, 0.7, 4, 2, 0);
      drawBoxLocal(hx - 1.4, hy - spec.headRxPx + 0.5, 3.4, 1.8, 5, 3, 0, compiled.inkAbgr);
      plotScratchPx(toPx(hx - 0.4), toPx(hy - spec.headRxPx + 1.2), 6, 2, 0, -1, 0, compiled.eyeAbgr);
      plotScratchPx(toPx(hx + 0.9), toPx(hy - spec.headRxPx + 1.2), 6, 2, 0, -1, 0, compiled.eyeAbgr);
    } else {
      drawDisc(hx, hy, spec.headRyPx, spec.headRxPx, 3, 0, 0);
      drawCapsule(hx - spec.headRyPx + 1, hy, hx - spec.headRyPx - spec.crownExtraPx * 0.82, hy + 0.2, 3.2, 0.9, 4, 2, 0);
      drawCapsule(hx - spec.headRyPx + 0.5, hy - 2.6, hx - spec.headRyPx - 5.2, hy - 3.4, 1.2, 0.6, 4, 2, 0);
      drawCapsule(hx - spec.headRyPx + 0.5, hy + 2.4, hx - spec.headRyPx - 5.2, hy + 3.0, 1.2, 0.6, 4, 2, 0);
      drawDisc(hx + 0.6, hy - spec.headRxPx + 1.6, 3.0, 2.2, 5, 2, 0);
      plotScratchPx(toPx(hx - 0.5), toPx(hy - spec.headRxPx + 1.3), 6, 2, 0, -1, 0, compiled.eyeAbgr);
      plotScratchPx(toPx(hx + 0.8), toPx(hy - spec.headRxPx + 1.3), 6, 2, 0, -1, 0, compiled.eyeAbgr);
    }
    return;
  }

  if (id === 'ColossalPinnacle') {
    for (let deg = 0; deg < 360; deg += 8) {
      const rad = (deg * Math.PI) / 180;
      drawDisc(hx - 1 + Math.cos(rad) * 10.5, hy - 2 + Math.sin(rad) * 10.5, 0.85, 0.85, 1, 2, 0);
    }
  }

  drawCapsule(frame.chestLocalX, frame.chestLocalY, hx, hy + 1.5, spec.headRxPx * 0.55, spec.headRxPx * 0.5, 2, 3, 0);

  if (id === 'Humanoid') {
    drawDisc(hx, hy, spec.headRxPx, spec.headRyPx, 3, 1, 0);
    if (!skipStaticPlume) drawCapsule(hx - 1.5, hy - spec.headRyPx + 1, hx - 4.5, hy - spec.headRyPx - spec.crownExtraPx, 2.4, 0.8, 3, 1, 0);
    drawBoxLocal(hx - 1.0, hy - 2.3, 4.8, 1.1, 4, 2, 0);
    drawBoxLocal(hx + 0.6, hy - 1.5, 3.2, 3.0, 4, 3, 0, compiled.inkAbgr);
    const eyeY = toPx(hy - 0.5);
    plotScratchPx(toPx(hx + 1.4), eyeY, 5, 2, 0, -1, 0, compiled.eyeAbgr);
    plotScratchPx(toPx(hx + 2.2), eyeY, 5, 2, 0, -1, 0, compiled.eyeAbgr);
    plotScratchPx(toPx(hx + 2.9), eyeY, 5, 2, 0, -1, 0, compiled.eyeAbgr);
  } else if (id === 'HeavyBrute') {
    drawDisc(hx + 0.6, hy, spec.headRxPx, spec.headRyPx, 3, 0, 0);
    drawBoxLocal(hx - spec.headRxPx + 1, hy + 0.5, spec.headRxPx * 2 - 1, 3.5, 3, 0, 0);
    drawCapsule(hx + 1, hy - spec.headRyPx, hx + 2.5, hy - spec.headRyPx - 3, 1.5, 0.7, 4, 2, 0);
    drawBoxLocal(hx + 1.4, hy - 1.5, 3.4, 1.1, 5, 3, 0, compiled.inkAbgr);
    drawBoxLocal(hx + 2.6, hy - 1.5, 1.1, 4.0, 5, 3, 0, compiled.inkAbgr);
    plotScratchPx(toPx(hx + 2.8), toPx(hy - 1.0), 6, 2, 1, 0, 0, compiled.eyeAbgr);
    plotScratchPx(toPx(hx + 3.5), toPx(hy - 1.0), 6, 2, 1, 0, 0, compiled.eyeAbgr);
  } else if (id === 'FloatingCaster') {
    drawDisc(hx, hy, spec.headRxPx, spec.headRyPx, 3, 0, 0);
    drawCapsule(hx, hy - spec.headRyPx + 1, hx - 1.8, hy - spec.headRyPx - spec.crownExtraPx, 3.0, 0.8, 3, 0, 0);
    drawCapsule(hx - 3, hy - 2.2, hx + 3.5, hy - 2.2, 0.9, 0.9, 4, 2, 0);
    drawBoxLocal(hx + 0.5, hy - 1.2, 3.4, 3.4, 5, 3, 0, compiled.inkAbgr);
    const eyeY = toPx(hy);
    plotScratchPx(toPx(hx + 1.5), eyeY, 6, 1, 1, 0, 0, compiled.eyeAbgr);
    plotScratchPx(toPx(hx + 3.0), eyeY, 6, 1, 1, 0, 0, compiled.eyeAbgr);
  } else if (id === 'ClockworkConstruct') {
    drawBoxLocal(hx - spec.headRxPx, hy - spec.headRyPx, spec.headRxPx * 2, spec.headRyPx * 2, 3, 0, 0);
    drawCapsule(hx - 0.5, hy - spec.headRyPx, hx - 0.5, hy - spec.headRyPx - spec.crownExtraPx, 1.1, 0.7, 4, 2, 0);
    drawBoxLocal(hx + 0.5, hy - 1.0, 4.0, 2.0, 5, 3, 0, compiled.inkAbgr);
    const eyeY = toPx(hy);
    plotScratchPx(toPx(hx + 1.9), eyeY, 6, 2, 1, 0, 0, compiled.eyeAbgr);
    plotScratchPx(toPx(hx + 3.1), eyeY, 6, 2, 1, 0, 0, compiled.eyeAbgr);
  } else {
    drawDisc(hx, hy, spec.headRxPx, spec.headRyPx, 3, 0, 0);
    drawCapsule(hx, hy - spec.headRyPx + 1, hx + 0.4, hy - spec.headRyPx - spec.crownExtraPx, 3.8, 0.9, 4, 2, 0);
    drawCapsule(hx - 3.2, hy - spec.headRyPx, hx - 4.2, hy - spec.headRyPx - 6.5, 1.3, 0.6, 4, 2, 0);
    drawCapsule(hx + 3.2, hy - spec.headRyPx, hx + 4.2, hy - spec.headRyPx - 6.5, 1.3, 0.6, 4, 2, 0);
    drawDisc(hx + 1.4, hy + 0.4, 3.0, 3.6, 5, 2, 0);
    const eyeY = toPx(hy - 0.4);
    plotScratchPx(toPx(hx + 2.2), eyeY, 6, 2, 1, 0, 0, compiled.eyeAbgr);
    plotScratchPx(toPx(hx + 3.0), eyeY, 6, 2, 1, 0, 0, compiled.eyeAbgr);
  }
}

export function renderSkeletonContactShadow(
  compositor: DualBufferCompositor,
  frame: SolvedSkeletonFrame,
  options?: {
    readonly offsetX?: number | undefined;
    readonly offsetY?: number | undefined;
    readonly shadowScale?: number | undefined;
    readonly velocityX?: number | undefined;
  },
): void {
  const spec = frame.archetype;
  const inkAbgr = hexToAbgr(INK_CONTOUR_HEX);
  const scale = options?.shadowScale ?? 1;
  const shadow = solveContactShadow(
    spec.id,
    frame.airborneLiftPx,
    options?.velocityX ?? 0,
    spec.shadowRxPx * scale,
    spec.shadowRyPx,
    frame.collapseProgress,
    frame.pose.hoverOffsetPx,
  );
  const sx = toPx(frame.sockets.feet.x) + toPx(options?.offsetX ?? 0);
  const sy = toPx(frame.sockets.feet.y) + toPx(options?.offsetY ?? 0);
  compositor.fillEllipse(sx, sy + 1, toSize(shadow.outerRadiusX), toSize(shadow.outerRadiusY), inkAbgr, shadow.outerAlpha);
  compositor.fillEllipse(sx, sy, toSize(shadow.radiusX), toSize(shadow.radiusY), inkAbgr, shadow.coreAlpha);
}

export function renderSkeletonBackCape(
  compositor: DualBufferCompositor,
  frame: SolvedSkeletonFrame,
  options: SkeletonRenderOptions,
): void {
  const compiled = buildCompiledRamps(frame, options);
  const alpha = options.renderAlpha ?? 1;
  const liftPx = toPx(frame.airborneLiftPx);
  const paint = (): void => {
    resetScratch(liftPx);
    rasterizeBackCape(frame);
    flushScratchLayer(compositor, frame, compiled, true);
  };
  if (compiled.ghostAbgr === 0 && alpha < 0.996) {
    withCompositorAlphaRegion(
      compositor,
      toPx(frame.rootX) + compiled.offsetPxX - compositor.bufferOriginX,
      toPx(frame.floorY - frame.airborneLiftPx) + compiled.offsetPxY - compositor.bufferOriginY,
      118,
      185,
      32,
      alpha,
      paint,
    );
    return;
  }
  paint();
}

export function renderSkeletonFrontArm(
  compositor: DualBufferCompositor,
  frame: SolvedSkeletonFrame,
  options: SkeletonRenderOptions,
): void {
  const compiled = buildCompiledRamps(frame, options);
  resetScratch(toPx(frame.airborneLiftPx));
  rasterizeArm(frame, frame.frontArmLocal, false);
  flushScratchLayer(compositor, frame, compiled, true);
}

// Native 640x360 3-layer plated knuckle-wrap overlay so gauntleted fingers crisply clamp weapon grips
export function renderGauntletKnuckleWrap(
  compositor: DualBufferCompositor,
  frame: SolvedSkeletonFrame,
  weaponAngleRad: number,
  options: SkeletonRenderOptions,
): void {
  const compiled = buildCompiledRamps(frame, options);
  const hand = frame.sockets.hand_main;
  const cx = toPx(hand.x) + compiled.offsetPxX;
  const cy = toPx(hand.y) + compiled.offsetPxY;
  const facing = frame.facing;
  const trim = compiled.ramps[2] ?? compiled.ramps[0];
  if (!trim) return;
  const [litBase, midBase, darkBase] = trim;
  const lit = compiled.hitFlashAbgr !== 0 ? compiled.hitFlashAbgr : mixAbgr(litBase, compiled.rimAbgr, 0.32);
  const mid = compiled.hitFlashAbgr !== 0 ? compiled.hitFlashAbgr : midBase;
  const dark = compiled.hitFlashAbgr !== 0 ? compiled.hitFlashAbgr : darkBase;
  const ink = compiled.inkAbgr;

  const cosA = Math.cos(weaponAngleRad);
  const sinA = Math.sin(weaponAngleRad);
  const perpX = -sinA;
  const perpY = cosA;

  const put = (lx: number, ly: number, col: number): void => {
    const wx = cx + lx * facing;
    const wy = cy + ly;
    if (compiled.ghostAbgr !== 0) {
      compositor.ditherPixel(wx, wy, compiled.ghostAbgr, compiled.ghostAlpha);
      return;
    }
    compositor.putPixel(wx, wy, col);
  };

  for (let u = -2; u <= 2; u += 1) {
    put(cosA * u + perpX * 2.4, sinA * u + perpY * 2.4, ink);
    put(cosA * u - perpX * 2.4, sinA * u - perpY * 2.4, ink);
  }
  for (let v = -1; v <= 1; v += 1) {
    put(cosA * -2.6 + perpX * v, sinA * -2.6 + perpY * v, ink);
    put(cosA * 2.6 + perpX * v, sinA * 2.6 + perpY * v, ink);
  }

  for (let u = -1.6; u <= 1.6; u += 0.8) {
    put(cosA * u + perpX * 1.2, sinA * u + perpY * 1.2, dark);
    put(cosA * u, sinA * u, mid);
    put(cosA * u - perpX * 1.2, sinA * u - perpY * 1.2, lit);
  }
}

export function renderSolvedSkeleton(
  compositor: DualBufferCompositor,
  frame: SolvedSkeletonFrame,
  options: SkeletonRenderOptions,
): void {
  const spec = frame.archetype;
  const pal = spec.palette;
  const compiled = buildCompiledRamps(frame, options);
  const isGhost = compiled.ghostAbgr !== 0;
  const renderAlpha = isGhost ? 1 : (options.renderAlpha ?? 1);

  if (!options.skipContactShadow && !isGhost) {
    renderSkeletonContactShadow(compositor, frame, {
      offsetX: options.offsetX,
      offsetY: options.offsetY,
      shadowScale: options.shadowScale,
    });
  }

  const liftPx = toPx(frame.airborneLiftPx);
  const paintBodyLayers = (): void => {
    const promoteBackForearm = shouldPromoteBackForearm(frame);
    resetScratch(liftPx);
    rasterizeArmUpper(frame, frame.backArmLocal, true);
    if (!promoteBackForearm) rasterizeArmFore(frame, frame.backArmLocal, true);
    flushScratchLayer(compositor, frame, compiled, false);
    options.callbacks?.onLayerDrawn?.('backArm');

    if (!promoteBackForearm) options.callbacks?.onDrawBackWeapon?.(compositor, frame.sockets);
    options.callbacks?.onLayerDrawn?.('backWeapon');

    resetScratch(liftPx);
    rasterizeTorsoGroup(frame, compiled, options.skipBackCape === true, options.skipStaticFrontStole === true);
    flushScratchLayer(compositor, frame, compiled, true);
    options.callbacks?.onLayerDrawn?.('torso');

    if (promoteBackForearm) {
      resetScratch(liftPx);
      rasterizeArmFore(frame, frame.backArmLocal, true);
      flushScratchLayer(compositor, frame, compiled, false);
      options.callbacks?.onDrawBackWeapon?.(compositor, frame.sockets);
    }

    resetScratch(liftPx);
    rasterizeHeadGroup(frame, compiled, options.skipStaticPlume === true);
    flushScratchLayer(compositor, frame, compiled, true);
    options.callbacks?.onLayerDrawn?.('head');

    const hasInlineWeapon = options.callbacks?.onDrawMainWeapon !== undefined;
    if (hasInlineWeapon) {
      options.callbacks?.onDrawMainWeapon?.(compositor, frame.sockets);
    }

    if (options.skipFrontArm !== true) {
      resetScratch(liftPx);
      rasterizeArm(frame, frame.frontArmLocal, false);
      flushScratchLayer(compositor, frame, compiled, true);
      if (options.showKnuckleWrap === true) {
        const fallbackAngle =
          frame.facing === 1 ? frame.sockets.hand_main.angleRad : Math.PI - frame.sockets.hand_main.angleRad;
        renderGauntletKnuckleWrap(compositor, frame, options.knuckleWrapAngleRad ?? fallbackAngle, options);
      }
    }
    options.callbacks?.onLayerDrawn?.('frontArm');
    options.callbacks?.onLayerDrawn?.('mainWeapon');
  };

  if (!isGhost && renderAlpha < 0.996) {
    withCompositorAlphaRegion(
      compositor,
      toPx(frame.rootX) + compiled.offsetPxX - compositor.bufferOriginX,
      toPx(frame.floorY - frame.airborneLiftPx) + compiled.offsetPxY - compositor.bufferOriginY,
      118,
      185,
      32,
      renderAlpha,
      paintBodyLayers,
    );
  } else {
    paintBodyLayers();
  }

  if (!isGhost && options.emitCharacterGlow !== false && pal.coreGlowHex) {
    const ox = compiled.offsetPxX;
    const oy = compiled.offsetPxY;
    if (spec.id === 'FloatingCaster') {
      compositor.drawQuantizedGlow(toPx(frame.sockets.muzzle.x) + ox, toPx(frame.sockets.muzzle.y) + oy, toSize(9), pal.coreGlowHex, 0.52 * renderAlpha, 2);
    } else if (spec.id === 'ClockworkConstruct') {
      compositor.drawQuantizedGlow(toPx(frame.sockets.torso.x + frame.facing * 2) + ox, toPx(frame.sockets.torso.y) + oy, toSize(12), pal.coreGlowHex, 0.58 * renderAlpha, 3);
    } else if (spec.id === 'ColossalPinnacle') {
      compositor.drawQuantizedGlow(toPx(frame.sockets.torso.x + frame.facing * 2) + ox, toPx(frame.sockets.torso.y - 2) + oy, toSize(15), pal.coreGlowHex, 0.55 * renderAlpha, 3);
      compositor.drawQuantizedGlow(toPx(frame.sockets.head.x) + ox, toPx(frame.sockets.head.y - 3) + oy, toSize(13), pal.eyeGlowHex, 0.38 * renderAlpha, 2);
    }
  }
}
