import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  doesStickerMoveInMegaminxMove,
  getMegaminxFaces,
  getMegaminxStickers,
  MEGAMINX_COLORS,
  MEGAMINX_FACE_NAMES,
  MegaminxStickerGeom,
} from '../cube-engine';
import { useCubeStore } from '../stores/useCubeStore';
import { useAppStore } from '../stores/useAppStore';

interface MegaDragSession {
  startX: number;
  startY: number;
  face: number;
  hitPoint: THREE.Vector3;
  normal: THREE.Vector3;
  shiftKey: boolean;
  triggered: boolean;
}

const MEGAMINX_SCALE = 1.48;

function buildPolygonGeometry(vertices: { x: number; y: number; z: number }[], offsetAlongNormal: { x: number; y: number; z: number }, offsetDist: number): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const n = vertices.length;
  const cx = vertices.reduce((a, v) => a + v.x, 0) / n + offsetAlongNormal.x * offsetDist;
  const cy = vertices.reduce((a, v) => a + v.y, 0) / n + offsetAlongNormal.y * offsetDist;
  const cz = vertices.reduce((a, v) => a + v.z, 0) / n + offsetAlongNormal.z * offsetDist;

  const pts = vertices.map((v) => [
    v.x + offsetAlongNormal.x * offsetDist,
    v.y + offsetAlongNormal.y * offsetDist,
    v.z + offsetAlongNormal.z * offsetDist,
  ]);

  const positions: number[] = [];
  const normals: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    positions.push(cx, cy, cz, a[0], a[1], a[2], b[0], b[1], b[2]);
    for (let k = 0; k < 3; k++) {
      normals.push(offsetAlongNormal.x, offsetAlongNormal.y, offsetAlongNormal.z);
    }
  }
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geom;
}

function computeMegaminxMoveFromDrag(
  drag: MegaDragSession,
  dx: number,
  dy: number,
  camera: THREE.Camera,
  viewport: { width: number; height: number }
): string | null {
  const faces = getMegaminxFaces();
  const fGeom = faces[drag.face];
  if (!fGeom) return null;

  const projectToScreen = (worldPos: THREE.Vector3) => {
    const v = worldPos.clone().project(camera);
    return new THREE.Vector2(
      ((v.x + 1) * viewport.width) / 2,
      ((-v.y + 1) * viewport.height) / 2
    );
  };

  const originW = drag.hitPoint.clone();
  const uVec = new THREE.Vector3(fGeom.uAxis.x, fGeom.uAxis.y, fGeom.uAxis.z);
  const vVec = new THREE.Vector3(fGeom.vAxis.x, fGeom.vAxis.y, fGeom.vAxis.z);

  const s0 = projectToScreen(originW);
  const sU = projectToScreen(originW.clone().add(uVec)).sub(s0);
  const sV = projectToScreen(originW.clone().add(vVec)).sub(s0);

  // Solve 2D screen pointer displacement (dx, dy) in tangent basis (sU, sV)
  const det = sU.x * sV.y - sU.y * sV.x;
  if (Math.abs(det) < 1e-3) return null;
  const aU = (dx * sV.y - dy * sV.x) / det;
  const aV = (sU.x * dy - sU.y * dx) / det;
  const worldDragDir = uVec.clone().multiplyScalar(aU).add(vVec.clone().multiplyScalar(aV)).normalize();

  // Tangential spin around the clicked face normal turns the clicked face directly
  const faceCenterWorld = drag.normal.clone().multiplyScalar(MEGAMINX_SCALE);
  const radial = drag.hitPoint.clone().sub(faceCenterWorld);
  radial.sub(drag.normal.clone().multiplyScalar(radial.dot(drag.normal)));

  if (radial.length() > 0.25) {
    const cwTangent = new THREE.Vector3().crossVectors(drag.normal, radial).normalize();
    const spinDot = worldDragDir.dot(cwTangent);
    if (Math.abs(spinDot) > 0.45) {
      if (drag.shiftKey && (drag.face === 2 || drag.face === 11)) {
        return `${MEGAMINX_FACE_NAMES[drag.face]}${spinDot > 0 ? '++' : '--'}`;
      }
      // Note: around +normal, cross(normal, radial) is CCW; CW around +normal is opposite
      return `${MEGAMINX_FACE_NAMES[drag.face]}${spinDot > 0 ? "'" : ''}`;
    }
  }

  // Otherwise drag across an adjacent slice edge -> turn the neighbor face whose normal aligns with cross(normal, dragDir)
  const rotAxis = new THREE.Vector3().crossVectors(drag.normal, worldDragDir).normalize();
  let bestFace = drag.face;
  let bestAbsDot = 0;
  let sign = 1;
  for (const nb of fGeom.neighbors) {
    const nVec = new THREE.Vector3(faces[nb].normal.x, faces[nb].normal.y, faces[nb].normal.z);
    const d = rotAxis.dot(nVec);
    if (Math.abs(d) > bestAbsDot) {
      bestAbsDot = Math.abs(d);
      bestFace = nb;
      sign = d >= 0 ? 1 : -1;
    }
  }

  const name = MEGAMINX_FACE_NAMES[bestFace];
  if (drag.shiftKey && (bestFace === 2 || bestFace === 11)) {
    return `${name}${sign > 0 ? '--' : '++'}`;
  }
  return `${name}${sign > 0 ? "'" : ''}`;
}

export const MegaminxScene: React.FC<{
  orbitRef: React.MutableRefObject<OrbitControlsImpl | null>;
  interactive: boolean;
  cameraTargetRef: React.MutableRefObject<[number, number, number] | null>;
  onPreviewMove: (notation: string | null) => void;
}> = ({ orbitRef, interactive, cameraTargetRef, onPreviewMove }) => {
  const cubeState = useCubeStore((s) => s.cubeState);
  const animationQueue = useCubeStore((s) => s.animationQueue);
  const animationSpeedMs = useCubeStore((s) => s.animationSpeedMs);
  const isPlayingSolution = useCubeStore((s) => s.isPlayingSolution);
  const commitHeadAnimation = useCubeStore((s) => s.commitHeadAnimation);
  const enqueueMove = useCubeStore((s) => s.enqueueMove);

  const prefs = useAppStore((s) => s.preferences);
  const { plasticColor, cubeScale, renderQuality } = prefs;

  const { camera, size: viewport } = useThree();
  const movingGroupRef = useRef<THREE.Group>(null);
  const dragRef = useRef<MegaDragSession | null>(null);
  const activeMoveIdRef = useRef<number | null>(null);
  const progressRef = useRef(0);

  const headMove = animationQueue[0] ?? null;

  const stickerMeshes = useMemo(() => {
    const rawStickers = getMegaminxStickers();
    return rawStickers.map((st) => ({
      meta: st,
      geom: buildPolygonGeometry(st.vertices, st.normal, 0.018),
      baseGeom: buildPolygonGeometry(
        st.vertices.map((v) => ({
          x: v.x + (v.x - st.centroid.x) * 0.08,
          y: v.y + (v.y - st.centroid.y) * 0.08,
          z: v.z + (v.z - st.centroid.z) * 0.08,
        })),
        st.normal,
        0.005
      ),
    }));
  }, []);

  const coreGeom = useMemo(() => {
    const faces = getMegaminxFaces();
    const positions: number[] = [];
    const normals: number[] = [];
    const s = 0.965;
    for (const f of faces) {
      const n = f.normal;
      for (let i = 0; i < 5; i++) {
        const a = f.outerVertices[i];
        const b = f.outerVertices[(i + 1) % 5];
        positions.push(
          n.x * s, n.y * s, n.z * s,
          a.x * s, a.y * s, a.z * s,
          b.x * s, b.y * s, b.z * s
        );
        for (let k = 0; k < 3; k++) normals.push(n.x, n.y, n.z);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return g;
  }, []);

  useEffect(() => {
    return () => {
      coreGeom.dispose();
      for (const s of stickerMeshes) {
        s.geom.dispose();
        s.baseGeom.dispose();
      }
    };
  }, [coreGeom, stickerMeshes]);

  const { plasticMat, stickerMats } = useMemo(() => {
    const pMat =
      renderQuality === 'performance'
        ? new THREE.MeshLambertMaterial({ color: plasticColor })
        : new THREE.MeshStandardMaterial({
            color: plasticColor,
            roughness: 0.44,
            metalness: 0.14,
          });
    const sMats: Record<number, THREE.Material> = {};
    for (let f = 0; f < 12; f++) {
      const hex = MEGAMINX_COLORS[f];
      if (renderQuality === 'performance') {
        sMats[f] = new THREE.MeshLambertMaterial({ color: hex });
      } else if (renderQuality === 'high') {
        sMats[f] = new THREE.MeshPhysicalMaterial({
          color: hex,
          roughness: 0.16,
          metalness: 0.02,
          clearcoat: 0.65,
          clearcoatRoughness: 0.12,
        });
      } else {
        sMats[f] = new THREE.MeshStandardMaterial({
          color: hex,
          roughness: 0.24,
          metalness: 0.04,
        });
      }
    }
    return { plasticMat: pMat, stickerMats: sMats };
  }, [plasticColor, renderQuality]);

  useEffect(() => {
    return () => {
      plasticMat.dispose();
      Object.values(stickerMats).forEach((m) => m.dispose());
    };
  }, [plasticMat, stickerMats]);

  useLayoutEffect(() => {
    if (movingGroupRef.current) {
      movingGroupRef.current.rotation.set(0, 0, 0);
      movingGroupRef.current.quaternion.identity();
    }
  }, [cubeState]);

  useEffect(() => {
    if (headMove && activeMoveIdRef.current !== headMove.id) {
      activeMoveIdRef.current = headMove.id;
      progressRef.current = 0;
      if (movingGroupRef.current) {
        movingGroupRef.current.quaternion.identity();
      }
    } else if (!headMove) {
      activeMoveIdRef.current = null;
      progressRef.current = 0;
    }
  }, [headMove]);

  useFrame((_, delta) => {
    if (cameraTargetRef.current && orbitRef.current) {
      const target = new THREE.Vector3(...cameraTargetRef.current);
      camera.position.lerp(target, Math.min(1, delta * 8));
      orbitRef.current.update();
      if (camera.position.distanceTo(target) < 0.05) {
        camera.position.copy(target);
        cameraTargetRef.current = null;
      }
    }

    if (!headMove || !movingGroupRef.current || !headMove.move.megaminx) return;

    const meta = headMove.move.megaminx;
    const faces = getMegaminxFaces();
    const n = faces[meta.face].normal;
    const axisVec = new THREE.Vector3(n.x, n.y, n.z);

    const deltaTurns = meta.ccwTurns > 2 ? meta.ccwTurns - 5 : meta.ccwTurns;
    const targetAngle = deltaTurns * ((2 * Math.PI) / 5);
    const durationSec = Math.max(0.05, (animationSpeedMs * (Math.abs(deltaTurns) === 2 ? 1.3 : 1)) / 1000);
    progressRef.current = Math.min(1, progressRef.current + delta / durationSec);

    const t = progressRef.current;
    const eased = 1 - Math.pow(1 - t, 3);
    movingGroupRef.current.quaternion.setFromAxisAngle(axisVec, targetAngle * eased);

    if (progressRef.current >= 1) {
      commitHeadAnimation();
    }
  });

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.triggered) return;
      if (isPlayingSolution) {
        dragRef.current = null;
        if (orbitRef.current) orbitRef.current.enabled = true;
        return;
      }
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.hypot(dx, dy) < 12) return;

      const moveNotation = computeMegaminxMoveFromDrag(drag, dx, dy, camera, viewport);
      if (moveNotation) {
        drag.triggered = true;
        onPreviewMove(moveNotation);
        setTimeout(() => onPreviewMove(null), 500);
        enqueueMove(moveNotation);
      } else {
        drag.triggered = true;
      }
    };

    const handlePointerUp = () => {
      if (dragRef.current) {
        dragRef.current = null;
        if (orbitRef.current) orbitRef.current.enabled = true;
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [camera, enqueueMove, isPlayingSolution, onPreviewMove, orbitRef, viewport]);

  const activeMeta = headMove?.move.megaminx ?? null;

  const staticStickers: typeof stickerMeshes = [];
  const movingStickers: typeof stickerMeshes = [];
  for (const sm of stickerMeshes) {
    if (activeMeta && doesStickerMoveInMegaminxMove(sm.meta, activeMeta)) {
      movingStickers.push(sm);
    } else {
      staticStickers.push(sm);
    }
  }

  const handlePointerDown = (st: MegaminxStickerGeom) => (e: ThreeEvent<PointerEvent>) => {
    if (!interactive || isPlayingSolution) return;
    e.stopPropagation();
    if (orbitRef.current) orbitRef.current.enabled = false;
    const fNormal = getMegaminxFaces()[st.face].normal;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      face: st.face,
      hitPoint: e.point.clone(),
      normal: new THREE.Vector3(fNormal.x, fNormal.y, fNormal.z),
      shiftKey: e.shiftKey,
      triggered: false,
    };
  };

  const renderStickerPiece = (sm: (typeof stickerMeshes)[number]) => {
    const colorIdx = cubeState.stickers[sm.meta.index] ?? sm.meta.face;
    return (
      <group key={sm.meta.index}>
        <mesh geometry={sm.baseGeom} material={plasticMat} />
        <mesh
          geometry={sm.geom}
          material={stickerMats[colorIdx] ?? stickerMats[0]}
          onPointerDown={handlePointerDown(sm.meta)}
          castShadow={renderQuality === 'high'}
        />
      </group>
    );
  };

  return (
    <group scale={MEGAMINX_SCALE * cubeScale}>
      <mesh geometry={coreGeom} material={plasticMat} />
      <group>{staticStickers.map(renderStickerPiece)}</group>
      <group ref={movingGroupRef}>{movingStickers.map(renderStickerPiece)}</group>
    </group>
  );
};
