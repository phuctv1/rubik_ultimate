# Rubik Ultimate V1.0 — Architecture & Solver Design

## Overview
Rubik Ultimate V1.0 is a full-stack 3D Rubik's Cube simulator, multi-method solver, speedcubing timer, and trainer for **2×2×2 Pocket Cube**, **3×3×3 Rubik's Cube**, and **4×4×4 Rubik's Revenge**.

## Directory Structure
- `shared/` — Shared TypeScript types, WCA color constants, move notation parser, cube state permutation engine, state validator, and scramble engine.
- `client/` — React + TypeScript + Vite + Tailwind CSS + Zustand + Three.js (`@react-three/fiber` & `@react-three/drei`) frontend and Web Worker solvers (`client/src/solver/workers/solverWorker.ts`).
- `server/` — Node.js + Express.js + TypeScript REST API backed by SQLite via Drizzle ORM (`better-sqlite3`).
- `tests/` — Vitest unit/acceptance suites (`Test A` through `Test F`) and Playwright E2E suite.

## Mathematical & Solver Guarantees
1. **Cube State Engine (`shared/cube-engine/cubeEngine.ts`)**:
   - Uses exact 3D sticker coordinates & normals to precompute pull permutations (`next[i] = prev[perm[i]]`) for all outer, wide, slice (`M/E/S`, `2R/2L/2U/2D/2F/2B`), and whole-cube rotations (`x/y/z`).
   - Validates corner orientation sum `mod 3 = 0`, 3×3 edge orientation sum `mod 2 = 0`, 3×3 corner/edge permutation parity, and 4×4 24-wing chirality invariants.
2. **2×2 Solver (`client/src/solver/cube2/`)**:
   - **IDA* Optimal (`HTM` & `QTM`)** using exact `<U, R, F>` move & pruning tables (`perm` 5040, `ori` 729, 4-corner subset 68,040) with 24-orientation frame mapping.
   - **Ortega**, **CLL**, **EG-1**, **EG-2**, and **Beginner** phase-decomposed solvers.
3. **3×3 Solver (`client/src/solver/cube3/`)**:
   - **Kociemba Two-Phase** (`G0 -> G1 = <U, D, R2, L2, F2, B2> -> Solved`) with full pruning tables (`sliceTwist`, `sliceFlip`, `spCp`, `spEp`).
   - **Advanced CFOP & 2-Look CFOP**: IDA* White Cross (`≤ 8` moves), F2L slot-by-slot insertion + extraction, 57 OLL / 21 PLL recognition.
   - **Roux** (`FB -> SB -> CMLL -> LSE`) & **Beginner (LBL)**.
4. **4×4 Solver (`client/src/solver/cube4/`)**:
   - **Reduction / Yau**: Centers (`U -> D -> F -> R -> Last Two Centers`), Edge Pairing (slice-insert-slice + Last Two Edges), 3×3 reduction, **explicit OLL Parity & PLL Parity detection and correction**, and final solved verification.
