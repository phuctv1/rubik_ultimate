import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import {
  Axis,
  getStickerGeometry,
  notationFromAxisLayer,
  PuzzleType,
  WCA_COLORS,
} from '../cube-engine';
import { useCubeStore } from '../stores/useCubeStore';
import { useAppStore } from '../stores/useAppStore';
import { MegaminxScene } from './Megaminx3D';

interface DragSession {
  startX: number;
  startY: number;
  hitPoint: THREE.Vector3;
  normal: THREE.Vector3;
  cubie: { x: number; y: number; z: number };
  shiftKey: boolean;
  triggered: boolean;
}

const FACE_TANGENTS: Record<string, [THREE.Vector3, THREE.Vector3]> = {
  '1,0,0': [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)],
  '-1,0,0': [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)],
  '0,1,0': [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)],
  '0,-1,0': [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)],
  '0,0,1': [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)],
  '0,0,-1': [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)],
};

const BG_HEX: Record<string, string> = {
  obsidian: '#090b10',
  midnight: '#0c1222',
  slate: '#141923',
  studio: '#e2e8f0',
};

const CAMERA_PRESETS: Record<'iso' | 'top' | 'front', [number, number, number]> = {
  iso: [0.74, 0.62, 0.85],
  top: [0.05, 1.15, 0.45],
  front: [0.1, 0.2, 1.2],
};

function computeMoveFromPointer(
  drag: DragSession,
  dx: number,
  dy: number,
  camera: THREE.Camera,
  viewport: { width: number; height: number },
  puzzle: PuzzleType,
  N: number
): string | null {
  const normalKey = `${drag.normal.x},${drag.normal.y},${drag.normal.z}`;
  const tangents = FACE_TANGENTS[normalKey];
  if (!tangents) return null;

  const projectToScreen = (worldPos: THREE.Vector3) => {
    const v = worldPos.clone().project(camera);
    return new THREE.Vector2(
      ((v.x + 1) * viewport.width) / 2,
      ((-v.y + 1) * viewport.height) / 2
    );
  };

  const p0 = projectToScreen(drag.hitPoint);
  const p1 = projectToScreen(drag.hitPoint.clone().add(tangents[0]));
  const p2 = projectToScreen(drag.hitPoint.clone().add(tangents[1]));

  const s1 = p1.sub(p0).normalize();
  const s2 = p2.sub(p0).normalize();
  const pointerVec = new THREE.Vector2(dx, dy);

  const dot1 = pointerVec.dot(s1);
  const dot2 = pointerVec.dot(s2);

  const chosenDir =
    Math.abs(dot1) >= Math.abs(dot2)
      ? tangents[0].clone().multiplyScalar(dot1 >= 0 ? 1 : -1)
      : tangents[1].clone().multiplyScalar(dot2 >= 0 ? 1 : -1);

  const rotVec = new THREE.Vector3().crossVectors(drag.normal, chosenDir);
  let axis: Axis = 'x';
  let signedTurns: 1 | -1 = 1;

  if (Math.abs(rotVec.x) > 0.5) {
    axis = 'x';
    signedTurns = rotVec.x > 0 ? 1 : -1;
  } else if (Math.abs(rotVec.y) > 0.5) {
    axis = 'y';
    signedTurns = rotVec.y > 0 ? 1 : -1;
  } else {
    axis = 'z';
    signedTurns = rotVec.z > 0 ? 1 : -1;
  }

  const coord = drag.cubie[axis];
  let layers = [coord];
  if (drag.shiftKey && N >= 3) {
    if (coord === 0) layers = [0, 1];
    else if (coord === N - 1) layers = [N - 2, N - 1];
  }

  try {
    return notationFromAxisLayer(puzzle, axis, layers, signedTurns);
  } catch {
    return null;
  }
}

function CubeScene({
  orbitRef,
  interactive,
  cameraTargetRef,
  onPreviewMove,
}: {
  orbitRef: React.MutableRefObject<OrbitControlsImpl | null>;
  interactive: boolean;
  cameraTargetRef: React.MutableRefObject<[number, number, number] | null>;
  onPreviewMove: (move: string | null) => void;
}) {
  const puzzle = useCubeStore((s) => s.puzzle);
  const cubeState = useCubeStore((s) => s.cubeState);
  const animationQueue = useCubeStore((s) => s.animationQueue);
  const animationSpeedMs = useCubeStore((s) => s.animationSpeedMs);
  const isPlayingSolution = useCubeStore((s) => s.isPlayingSolution);
  const commitHeadAnimation = useCubeStore((s) => s.commitHeadAnimation);
  const enqueueMove = useCubeStore((s) => s.enqueueMove);

  const prefs = useAppStore((s) => s.preferences);
  const {
    colorScheme,
    plasticColor,
    cubeScale,
    stickerGap,
    bevelSize,
    renderQuality,
  } = prefs;

  const { camera, size: viewport } = useThree();
  const movingGroupRef = useRef<THREE.Group>(null);
  const dragRef = useRef<DragSession | null>(null);
  const activeMoveIdRef = useRef<number | null>(null);
  const progressRef = useRef(0);

  const N = cubeState.size;
  const spacing = N === 2 ? 1.035 : N === 3 ? 1.018 : N === 4 ? 1.01 : 1.006;
  const cubieSize = 0.94;
  const offset = (N - 1) / 2;
  const headMove = animationQueue[0] ?? null;

  // Shared memoized geometries (1 cubie geometry + 1 sticker geometry for the entire cube!)
  const { cubieGeom, stickerGeom } = useMemo(() => {
    const segs = renderQuality === 'high' ? 4 : renderQuality === 'standard' ? 2 : 1;
    const radius = Math.min(0.14, Math.max(0.01, bevelSize));
    const cGeom =
      renderQuality === 'performance'
        ? new THREE.BoxGeometry(cubieSize, cubieSize, cubieSize)
        : new RoundedBoxGeometry(cubieSize, cubieSize, cubieSize, segs, radius);

    const stickerSize = Math.max(0.6, cubieSize - Math.max(0.04, stickerGap) * 2);
    const sGeom = new THREE.PlaneGeometry(stickerSize, stickerSize);
    return { cubieGeom: cGeom, stickerGeom: sGeom };
  }, [bevelSize, renderQuality, stickerGap]);

  useEffect(() => {
    return () => {
      cubieGeom.dispose();
      stickerGeom.dispose();
    };
  }, [cubieGeom, stickerGeom]);

  // Shared memoized materials (1 plastic material + 6 sticker materials!)
  const { plasticMat, stickerMats } = useMemo(() => {
    const pMat =
      renderQuality === 'performance'
        ? new THREE.MeshLambertMaterial({ color: plasticColor })
        : new THREE.MeshStandardMaterial({
            color: plasticColor,
            roughness: 0.42,
            metalness: 0.14,
          });

    const sMats: Record<number, THREE.Material> = {};
    for (let f = 0; f < 6; f++) {
      const hex = colorScheme[f] ?? WCA_COLORS[f as 0 | 1 | 2 | 3 | 4 | 5];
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
  }, [colorScheme, plasticColor, renderQuality]);

  useEffect(() => {
    return () => {
      plasticMat.dispose();
      Object.values(stickerMats).forEach((m) => m.dispose());
    };
  }, [plasticMat, stickerMats]);

  useLayoutEffect(() => {
    if (movingGroupRef.current) {
      movingGroupRef.current.rotation.set(0, 0, 0);
    }
  }, [cubeState]);

  useFrame((_, delta) => {
    // Smooth camera preset transition if triggered
    if (cameraTargetRef.current) {
      const targetVec = new THREE.Vector3(...cameraTargetRef.current);
      camera.position.lerp(targetVec, Math.min(1, delta * 8));
      camera.lookAt(0, 0, 0);
      if (camera.position.distanceTo(targetVec) < 0.03) {
        camera.position.copy(targetVec);
        cameraTargetRef.current = null;
      }
    }

    if (!headMove || !movingGroupRef.current) {
      activeMoveIdRef.current = null;
      progressRef.current = 0;
      return;
    }

    if (activeMoveIdRef.current !== headMove.id) {
      activeMoveIdRef.current = headMove.id;
      progressRef.current = 0;
      movingGroupRef.current.rotation.set(0, 0, 0);
    }

    const durationSec = Math.max(0.03, animationSpeedMs / 1000);
    progressRef.current += delta / durationSec;

    const t = Math.min(1, progressRef.current);
    const eased = 1 - Math.pow(1 - t, 3);
    const targetAngle = headMove.move.signedTurns * (Math.PI / 2);

    movingGroupRef.current.rotation.set(0, 0, 0);
    const angle = eased * targetAngle;
    if (headMove.move.axis === 'x') movingGroupRef.current.rotation.x = angle;
    else if (headMove.move.axis === 'y') movingGroupRef.current.rotation.y = angle;
    else movingGroupRef.current.rotation.z = angle;

    if (progressRef.current >= 1) {
      movingGroupRef.current.rotation.set(0, 0, 0);
      activeMoveIdRef.current = null;
      progressRef.current = 0;
      commitHeadAnimation();
    }
  });

  useEffect(() => {
    if (!interactive || isPlayingSolution) return;

    const handlePointerMove = (ev: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.triggered) return;

      const dx = ev.clientX - drag.startX;
      const dy = ev.clientY - drag.startY;
      const dist = Math.hypot(dx, dy);

      if (dist >= 6 && dist < 13) {
        const preview = computeMoveFromPointer(drag, dx, dy, camera, viewport, puzzle, N);
        onPreviewMove(preview);
        return;
      }
      if (dist < 13) return;

      drag.triggered = true;
      if (orbitRef.current) orbitRef.current.enabled = true;
      const notation = computeMoveFromPointer(drag, dx, dy, camera, viewport, puzzle, N);
      onPreviewMove(null);
      if (notation) enqueueMove(notation);
    };

    const handlePointerUp = () => {
      if (dragRef.current) {
        dragRef.current = null;
        onPreviewMove(null);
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
  }, [
    camera,
    enqueueMove,
    interactive,
    isPlayingSolution,
    N,
    onPreviewMove,
    orbitRef,
    puzzle,
    viewport,
  ]);

  const cubies = useMemo(() => {
    const geom = getStickerGeometry(N);
    const stickerLookup = new Map<string, number>();
    for (let i = 0; i < geom.length; i++) {
      const g = geom[i];
      stickerLookup.set(`${g.x},${g.y},${g.z},${g.nx},${g.ny},${g.nz}`, cubeState.stickers[i]);
    }

    const list: {
      key: string;
      x: number;
      y: number;
      z: number;
      stickers: {
        normal: [number, number, number];
        colorIdx: number;
        pos: [number, number, number];
        rot: [number, number, number];
      }[];
    }[] = [];

    const stickerOffset = cubieSize / 2 + 0.005;
    const faceDirs: {
      n: [number, number, number];
      rot: [number, number, number];
    }[] = [
      { n: [0, 1, 0], rot: [-Math.PI / 2, 0, 0] },
      { n: [0, -1, 0], rot: [Math.PI / 2, 0, 0] },
      { n: [1, 0, 0], rot: [0, Math.PI / 2, 0] },
      { n: [-1, 0, 0], rot: [0, -Math.PI / 2, 0] },
      { n: [0, 0, 1], rot: [0, 0, 0] },
      { n: [0, 0, -1], rot: [0, Math.PI, 0] },
    ];

    for (let x = 0; x < N; x++) {
      for (let y = 0; y < N; y++) {
        for (let z = 0; z < N; z++) {
          if (x > 0 && x < N - 1 && y > 0 && y < N - 1 && z > 0 && z < N - 1) {
            continue;
          }
          const stickers: {
            normal: [number, number, number];
            colorIdx: number;
            pos: [number, number, number];
            rot: [number, number, number];
          }[] = [];

          for (const dir of faceDirs) {
            const colorIdx = stickerLookup.get(
              `${x},${y},${z},${dir.n[0]},${dir.n[1]},${dir.n[2]}`
            );
            if (colorIdx !== undefined) {
              stickers.push({
                normal: dir.n,
                colorIdx,
                pos: [
                  dir.n[0] * stickerOffset,
                  dir.n[1] * stickerOffset,
                  dir.n[2] * stickerOffset,
                ],
                rot: dir.rot,
              });
            }
          }

          list.push({ key: `${x}-${y}-${z}`, x, y, z, stickers });
        }
      }
    }
    return list;
  }, [N, cubeState]);

  const activeLayerSet = useMemo(() => {
    if (!headMove) return null;
    return new Set(headMove.move.layers);
  }, [headMove]);

  const renderCubie = (c: (typeof cubies)[number]) => {
    const px = (c.x - offset) * spacing;
    const py = (c.y - offset) * spacing;
    const pz = (c.z - offset) * spacing;

    return (
      <group key={c.key} position={[px, py, pz]}>
        <mesh geometry={cubieGeom} material={plasticMat} castShadow={renderQuality === 'high'} />
        {c.stickers.map((st, idx) => (
          <mesh
            key={idx}
            geometry={stickerGeom}
            material={stickerMats[st.colorIdx]}
            position={st.pos}
            rotation={st.rot}
            onPointerDown={(e: ThreeEvent<PointerEvent>) => {
              if (!interactive || isPlayingSolution || animationQueue.length > 0) return;
              e.stopPropagation();
              if (orbitRef.current) orbitRef.current.enabled = false;
              dragRef.current = {
                startX: e.nativeEvent.clientX,
                startY: e.nativeEvent.clientY,
                hitPoint: e.point.clone(),
                normal: new THREE.Vector3(...st.normal),
                cubie: { x: c.x, y: c.y, z: c.z },
                shiftKey: e.nativeEvent.shiftKey,
                triggered: false,
              };
            }}
          />
        ))}
      </group>
    );
  };

  const staticCubies: typeof cubies = [];
  const movingCubies: typeof cubies = [];

  for (const c of cubies) {
    if (headMove && activeLayerSet) {
      const coord = c[headMove.move.axis];
      if (activeLayerSet.has(coord)) {
        movingCubies.push(c);
        continue;
      }
    }
    staticCubies.push(c);
  }

  return (
    <group scale={cubeScale}>
      <group>{staticCubies.map(renderCubie)}</group>
      <group ref={movingGroupRef}>{movingCubies.map(renderCubie)}</group>
    </group>
  );
}

export const RubiksCube3D: React.FC<{
  className?: string;
  interactive?: boolean;
}> = ({ className = '', interactive = true }) => {
  const puzzle = useCubeStore((s) => s.puzzle);
  const animationQueue = useCubeStore((s) => s.animationQueue);
  const isPlayingSolution = useCubeStore((s) => s.isPlayingSolution);
  const prefs = useAppStore((s) => s.preferences);

  const orbitRef = useRef<OrbitControlsImpl | null>(null);
  const cameraTargetRef = useRef<[number, number, number] | null>(null);
  const [previewMove, setPreviewMove] = useState<string | null>(null);

  const camDist =
    puzzle === '2x2'
      ? 5.1
      : puzzle === '3x3'
      ? 6.3
      : puzzle === '4x4'
      ? 7.5
      : puzzle === '5x5'
      ? 8.8
      : 4.9;
  const bgColor = BG_HEX[prefs.bgPreset] ?? BG_HEX.obsidian;
  const dpr: [number, number] =
    prefs.renderQuality === 'performance'
      ? [1, 1]
      : prefs.renderQuality === 'standard'
      ? [1, 1.5]
      : [1, 2];

  const jumpCamera = (preset: 'iso' | 'top' | 'front') => {
    const dir = CAMERA_PRESETS[preset];
    cameraTargetRef.current = [dir[0] * camDist, dir[1] * camDist, dir[2] * camDist];
  };

  return (
    <div className={`relative w-full h-full touch-none select-none ${className}`}>
      <Canvas
        shadows={prefs.renderQuality === 'high'}
        camera={{ position: [camDist * 0.74, camDist * 0.62, camDist * 0.85], fov: 40 }}
        dpr={dpr}
      >
        <color attach="background" args={[bgColor]} />
        <ambientLight intensity={0.75 * prefs.lightingIntensity} />
        <directionalLight
          position={[8, 12, 10]}
          intensity={1.15 * prefs.lightingIntensity}
          castShadow={prefs.renderQuality === 'high'}
        />
        <directionalLight position={[-10, -8, -6]} intensity={0.5 * prefs.lightingIntensity} />
        <pointLight position={[0, 10, -10]} intensity={0.35 * prefs.lightingIntensity} />
        {puzzle === 'megaminx' ? (
          <MegaminxScene
            orbitRef={orbitRef}
            interactive={interactive}
            cameraTargetRef={cameraTargetRef}
            onPreviewMove={setPreviewMove}
          />
        ) : (
          <CubeScene
            orbitRef={orbitRef}
            interactive={interactive}
            cameraTargetRef={cameraTargetRef}
            onPreviewMove={setPreviewMove}
          />
        )}
        {prefs.renderQuality === 'high' && (
          <ContactShadows
            position={[
              0,
              -(puzzle === '5x5' ? 3.1 : puzzle === '4x4' ? 2.6 : puzzle === '3x3' ? 2.1 : puzzle === 'megaminx' ? 2.0 : 1.6),
              0,
            ]}
            opacity={0.35}
            scale={10}
            blur={2.2}
            far={5}
          />
        )}
        <OrbitControls
          ref={orbitRef}
          makeDefault
          enablePan={false}
          minDistance={3.2}
          maxDistance={15}
          enableDamping
          dampingFactor={0.08}
        />
      </Canvas>

      {/* Camera angle presets */}
      <div className="absolute top-3 right-3 flex items-center gap-1 bg-panel/85 border border-subtle rounded-lg p-1 backdrop-blur-xs">
        {(['iso', 'top', 'front'] as const).map((preset) => (
          <button
            key={preset}
            onClick={() => jumpCamera(preset)}
            className="px-2 py-0.5 rounded text-[11px] font-medium capitalize text-ink-secondary hover:text-ink-primary hover:bg-elevated"
          >
            {preset}
          </button>
        ))}
      </div>

      {/* Move Preview / Active Move HUD */}
      {(previewMove || animationQueue[0]) && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded-full bg-panel/90 border border-strong text-xs font-mono font-bold text-accent shadow-panel">
          {previewMove ? `Preview: ${previewMove}` : `Executing: ${animationQueue[0].move.notation}`}
        </div>
      )}

      {/* Optional Move Guide */}
      {prefs.showMoveGuide && (
        <div className="pointer-events-none absolute top-12 left-3 rounded-lg bg-panel/90 border border-subtle px-3 py-2 text-[11px] text-ink-secondary space-y-0.5 max-w-[245px]">
          <div className="font-semibold text-ink-primary">Notation Guide</div>
          {puzzle === 'megaminx' ? (
            <>
              <div><span className="font-mono text-accent">U/F/R/BR/BL/L</span>: Upper 72° turns</div>
              <div><span className="font-mono text-accent">DR/DBR/B/DBL/DL/D</span>: Lower turns</div>
              <div><span className="font-mono text-accent">' / 2 / 2'</span>: CCW 72° / 144° CW / 144° CCW</div>
              <div><span className="font-mono text-accent">R++ R-- D++ D--</span>: WCA Pochmann deep turns</div>
            </>
          ) : (
            <>
              <div><span className="font-mono text-accent">U/D/L/R/F/B</span>: Clockwise 90°</div>
              <div><span className="font-mono text-accent">'</span>: Counter-clockwise • <span className="font-mono text-accent">2</span>: 180°</div>
              {puzzle !== '2x2' && <div><span className="font-mono text-accent">Rw/Uw</span>: Wide 2-layer turn</div>}
              {(puzzle === '4x4' || puzzle === '5x5') && <div><span className="font-mono text-accent">2R/2U</span>: Inner slice turn</div>}
              {puzzle === '5x5' && <div><span className="font-mono text-accent">3Rw/3R</span>: 3-layer wide / mid slice</div>}
            </>
          )}
        </div>
      )}

      {interactive && !isPlayingSolution && (
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg bg-panel/85 px-2.5 py-1 text-[11px] text-ink-muted border border-subtle">
          {puzzle === 'megaminx'
            ? 'Drag face to turn (72°) • Shift on R/D for ++/-- • Drag bg to orbit'
            : <>Drag sticker to turn • <kbd className="text-ink-primary">Shift</kbd> wide • Drag bg to orbit</>}
        </div>
      )}
    </div>
  );
};
