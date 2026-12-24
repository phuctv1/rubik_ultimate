<div align="center">

# Rubik Ultimate 2.0

**Full-Stack 3D Speedcubing Platform, WebGL Simulator, Multi-Method Algorithmic Solver & Adaptive Trainer**

Supporting **2×2×2 Pocket Cube**, **3×3×3 Rubik's Cube**, **4×4×4 Rubik's Revenge**, **5×5×5 Professor's Cube**, and **Megaminx (12-Face Dodecahedron)**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18.3-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/Three.js-0.170-000000?style=flat-square&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Express](https://img.shields.io/badge/Express-4.21-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![SQLite](https://img.shields.io/badge/SQLite-Drizzle_ORM-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://orm.drizzle.team/)
[![Vitest](https://img.shields.io/badge/Vitest-29_Tests_Passing-6E9F18?style=flat-square&logo=vitest&logoColor=white)](https://vitest.dev/)
[![Playwright](https://img.shields.io/badge/Playwright-E2E_Verified-2EAD33?style=flat-square&logo=playwright&logoColor=white)](https://playwright.dev/)

</div>

---

## Overview

**Rubik Ultimate 2.0** is a production-oriented speedcubing web application built with **React + TypeScript + Three.js (`@react-three/fiber`)** on the frontend, non-blocking **Web Worker** solvers with pruning tables, and an **Express + SQLite (Drizzle ORM)** backend for persistent solve telemetry, spaced-repetition training, and JSON/CSV backup.

Every move, scramble, parity fix, and solution sequence is mathematically verified against an atomic permutation and state-integrity engine — zero hardcoded demo solutions.

---

## Screenshots

<p align="center">
  <img src="screenshots/01-simulator.png" alt="Interactive 3D simulator showing a scrambled 3×3 cube" width="100%">
  <br><em>Interactive 3D simulator with live move controls and a scrambled 3×3 cube.</em>
</p>

<p align="center">
  <img src="screenshots/02-algorithm-library.png" alt="Algorithm library showing cube moves as color-coded notation chips" width="100%">
  <br><em>Algorithm library with color-coded, easy-to-scan move notation.</em>
</p>

<p align="center">
  <img src="screenshots/03-training.png" alt="Adaptive training session for 4×4 center building" width="100%">
  <br><em>Adaptive training session with a live 4×4 center-building case.</em>
</p>

---

## Key Capabilities

### 1. Interactive 3D WebGL Simulator (`RubiksCube3D` & `Megaminx3D`)
- **All 5 Puzzles Rendered in Real Time**:
  - **2×2×2**, **3×3×3**, **4×4×4**, **5×5×5** (`RoundedBoxGeometry` / flat performance mode with shared memoized geometry & materials)
  - **Megaminx** (`12`-face regular dodecahedron core with `132` individually beveled polygonal stickers and 72° / 144° axis-angle animations)
- **Direct Layer Manipulation & Orbit**: Drag any sticker to turn its layer (`Shift` for wide moves on NxN cubes or Pochmann `R++` / `D--` on Megaminx), drag background to orbit 360°, zoom, or switch camera presets (`Iso`, `Top`, `Front`).
- **Atomic State Synchronization**: Move queue, animation lock during playback, state snapshots, full `Undo` / `Redo` (`Ctrl+Z` / `Ctrl+Y`), and custom notation runner.
- **Visual Customization**: Standard, High Quality (Clearcoat + `ContactShadows`), and Performance Mode presets; configurable sticker palette (WCA Standard, Color-Blind Friendly, High Contrast), plastic color, bevel, gap, cube scale, and viewport background.

### 2. Multi-Method Algorithmic Solver & Solution Optimizer
All heavy search runs inside a dedicated **Web Worker** (`client/src/solver/workers/solverWorker.ts`) with cancellation support and method comparison:

| Puzzle | Implemented Solvers | Highlights & Capabilities |
| :--- | :--- | :--- |
| **2×2×2** | `IDA* Optimal` (`HTM` / `QTM`), `Ortega`, `CLL`, `EG-1`, `EG-2`, `Beginner` | Proven-optimal IDA* via full permutation (`5,040`), orientation (`729`), and 4-corner (`68,040`) pruning tables across 24 orientations |
| **3×3×3** | `Kociemba Two-Phase`, `Advanced CFOP`, `2-Look CFOP`, `Roux`, `Beginner (LBL)` | Two-phase `G0 -> G1 -> Solved` IDA* search refined dynamically; IDA* White Cross (`≤ 8` moves), smart F2L slot selection, 57 OLL & 21 PLL |
| **4×4×4** | `Reduction`, `Yau` | Centers (`U → D → F → R → LTC`) → 3-2-3 style shortest-setup Edge Pairing → L2E → Explicit **OLL & PLL Parity** detection & resolution → 3×3 |
| **5×5×5** | `Reduction`, `Freeslice Reduction` | Center orbit + joint B/L commutator solver → Multi-wing pairing + L2E + **Pure Single-Edge Wing-Flip Parity** → Reduced 3×3 stage |
| **Megaminx** | `Westlund S2L`, `Layer-by-Layer (LBL)` | Center orientation → Shortest-path Dijkstra routing for D-Star, Lower Band & S2L → 4-Look Last Layer (`EO`, `EP`, `CP`, `CO`) |

- **4 Optimization Modes**: `Shortest` (`HTM` / `QTM` / `STM`), `Speedcubing` (penalizes B/D moves, regrips, and cube rotations), `Beginner`, and `Advanced CFOP`.
- **Method Comparison Table**: Side-by-side comparison of candidate methods on move counts (`HTM`/`QTM`/`STM`), estimated execution difficulty/time, regrips, rotations, compute duration, and optimality bounds.
- **Step-by-Step Playback**: Play, pause, resume, step next/previous, phase navigation, speed slider, keyboard controls (`Space`, `←`, `→`, `Home`), and click-to-jump on any move token.

### 3. Speed Timer 2.0 & Analytics Dashboard
- **High-Precision Timing**: Built on `performance.now()` (`requestAnimationFrame` display loop) with hold-to-prepare, configurable **15-second WCA inspection** with `+2` / `DNF` warnings, keyboard & mobile touch support, sound cues, and duplicate-save protection.
- **WCA Statistics Engine (`statsEngine.ts`)**: Accurate **Single**, **Mean**, **Ao5**, **Ao12**, **Ao50**, **Ao100**, Best results, exclusion inspection modal (view which best/worst solves were trimmed), trend charts, and data-backed insights.
- **Session Management & History**: Per-puzzle persistent sessions (`default-2x2` through `default-megaminx` + custom sessions), inline penalty/notes editing, search/sort/filter, replay scramble in 3D, and **JSON / CSV Export & JSON Restore**.

### 4. Adaptive Training 2.0 & Algorithm Library 2.0
- **18 Spaced-Repetition Training Modes**:
  - **2×2**: Ortega, CLL, EG (EG-1 & EG-2)
  - **3×3**: Cross, F2L, 2-Look OLL, Full OLL (57), 2-Look PLL, Full PLL (21)
  - **4×4**: Center Building, Edge Pairing, OLL Parity, PLL Parity
  - **5×5**: Center Building, Edge Pairing, Wing Parity & LTC
  - **Megaminx**: Last Layer (`EO`/`EP`/`CP`/`CO`), Full S2L Scramble Drill
- **Adaptive SRS Scheduling**: Prioritizes weak or overdue cases based on accuracy, mistake count, and response time across **Timed**, **Recognition Quiz**, and **Algorithm Recall** modes.
- **202 Verified Algorithms (`algDatabase.ts`)**: Searchable, filterable library with move counts, ergonomics comparison, favorites, learned toggle, personal notes, and 1-click **3D Preview**.

### 5. UX & Productivity
- **Dark / Light / System Themes** with unified design tokens.
- **Command Palette (`Ctrl+K`)**: Instant navigation, puzzle switching, random-state scrambles, undo/redo/reset, and theme toggles.
- **Beginner & Pro UI Modes** with collapsible responsive sidebar and interactive onboarding modal.

---

## System Architecture

```mermaid
flowchart LR
    UI["React 18 + Tailwind UI\n(Pages, Sidebar, Ctrl+K Palette)"] --> Stores["Zustand Stores\n(useCubeStore, useTimerStore, useAppStore)"]
    UI --> Three["3D WebGL Viewport\n(RubiksCube3D & Megaminx3D)"]
    Stores --> Engine["Shared Cube & Megaminx Engine\n(Permutations, Notation, Validator, Scramble)"]
    Stores --> Dispatcher["Solver Dispatcher"]
    Dispatcher --> Worker["Web Worker\n(2x2 / 3x3 / 4x4 / 5x5 / Megaminx + Optimizer)"]
    Worker --> Engine
    Stores <--> API["Express REST API (/api/*)"]
    API <--> DB[("SQLite Database\n(Drizzle ORM + WAL)")]
```

---

## Project Structure

```text
rubik_learner/
├── client/
│   └── src/
│       ├── algorithms/         # Verified algorithm database (202 cases across 2x2..Megaminx)
│       ├── components/         # Sidebar, CommandPalette, OnboardingModal, ToastContainer
│       ├── cube-engine/        # Re-exports of shared cube & megaminx engines
│       ├── pages/              # Dashboard, Simulator, Solver, Timer, Training, Algorithms, Statistics, Settings
│       ├── simulator/          # SimulatorPanel (move pads, custom notation, scramble history, snapshots)
│       ├── solver/
│       │   ├── cube2/          # 2x2 IDA* Optimal + Ortega/CLL/EG1/EG2/Beginner
│       │   ├── cube3/          # 3x3 Kociemba Two-Phase + CFOP + Roux + Beginner
│       │   ├── cube4/          # 4x4 Centers, 3-2-3 Edges, Yau, OLL/PLL Parity
│       │   ├── cube5/          # 5x5 Centers (Orbits + LTC), Wing+Midge Edges, Wing Parity
│       │   ├── megaminx/       # Megaminx Westlund S2L / LBL + 4-Look Last Layer
│       │   ├── optimizer/      # Multi-goal Solution Optimizer & Ergonomic Evaluator
│       │   └── workers/        # Off-thread Solver & Scramble Web Worker
│       ├── statistics/         # WCA trimmed averages, trend series & performance insights
│       ├── stores/             # Zustand state stores
│       ├── three/              # Three.js / R3F 3D NxN cube & Megaminx renderers
│       └── training/           # Adaptive SRS training generator & case scheduler
├── server/
│   └── src/
│       ├── database/           # Drizzle schema & SQLite safe-migration initialization
│       └── routes/             # Validated REST API routes (/api/*)
├── shared/
│   ├── constants/              # WCA colors, Megaminx 12-face palette & color-blind themes
│   ├── cube-engine/            # Permutation engine, Megaminx dodecahedron geometry, scramble & validator
│   ├── notation/               # NxN & Megaminx move parser, inverter, metric counter, simplifier
│   └── types/                  # Shared TypeScript interfaces
├── tests/
│   ├── cubeEngine.test.ts      # Move physics, 4-fold/5-fold identities, Test F inverses, corruption checks
│   ├── solver2And3.test.ts     # Alg DB verification, Test B (100 random 2x2), Test C (100 random 3x3 + CFOP/Roux)
│   ├── solver4.test.ts         # Test D (100 random 4x4) & Test E (OLL/PLL Parity)
│   ├── solver5AndMegaminx.test.ts # 5x5 centers/edges/wing parity & Megaminx Westlund/LBL acceptance tests
│   ├── optimizerAndTimer.test.ts  # Test A, comparison, store undo/redo lock, WCA stats & all 18 training modes
│   ├── serverApi.test.ts       # Express + SQLite persistence, input validation & JSON/CSV export
│   └── e2e/app.spec.ts         # Playwright browser E2E across views, puzzles, solver, timer & reload
└── docs/
    └── ARCHITECTURE.md
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18.3, TypeScript 5.7, Vite 6.0, Tailwind CSS 3.4, Zustand 5.0, Lucide React |
| **3D Graphics** | Three.js 0.170, `@react-three/fiber` 8.17, `@react-three/drei` 9.117 |
| **Backend** | Node.js, Express 4.21, Drizzle ORM 0.38, `better-sqlite3` 11.7, CORS |
| **Testing** | Vitest 2.1, Playwright 1.49 (Microsoft Edge channel), `tsx` |

---

## Quick Start

### Prerequisites
- **Node.js** `>= 18` (tested on Node `v24.14.0`) and **npm**

### Install & Run Development Server

```bash
npm install
npm run dev
```

This runs both servers concurrently via `concurrently`:
- **Frontend UI (Vite)**: `http://localhost:5173` (proxies `/api` to backend)
- **Backend API (Express + SQLite)**: `http://localhost:3001`

### Production Build & Preview

```bash
npm run build
npm run preview
```

`npm run build` runs `tsc --noEmit`, builds the Vite client + Web Worker bundle into `dist/client`, and compiles the Express server into `dist/server`.

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite dev client (`:5173`) and Express + `tsx watch` server (`:3001`) |
| `npm run build` | Full TypeScript check + Vite production client build + Server compilation |
| `npm run typecheck` | Run `tsc --noEmit` across shared, client, server, and tests |
| `npm run test` | Execute all Vitest unit, integration, and solver acceptance suites |
| `npm run test:watch` | Run Vitest in interactive watch mode |
| `npm run test:e2e` | Execute Playwright end-to-end tests against live dev servers |

---

## REST API Reference (`/api`)

All endpoints validate puzzle types (`2x2`, `3x3`, `4x4`, `5x5`, `megaminx`), penalties (`OK`, `+2`, `DNF`), and protect default sessions from accidental deletion.

| Resource | Endpoints |
| :--- | :--- |
| **Health** | `GET /api/health` |
| **Sessions** | `GET /api/sessions` · `POST /api/sessions` · `DELETE /api/sessions/:id` |
| **Solves** | `GET /api/solves` · `POST /api/solves` · `PATCH /api/solves/:id` · `DELETE /api/solves/:id` |
| **Scrambles** | `GET /api/scrambles` · `POST /api/scrambles` |
| **Preferences** | `GET /api/preferences` · `PUT /api/preferences` |
| **Algorithms** | `GET /api/favorites` · `POST /api/favorites` · `DELETE /api/favorites/:algId` · `GET /api/algorithms/meta` · `PUT /api/algorithms/meta/:algId` |
| **Training SRS** | `GET /api/training` · `POST /api/training` |
| **Backup / Export** | `GET /api/export/json` · `GET /api/export/csv` · `POST /api/import/json` |

---

## Testing & Verification

Run the full automated verification suite:

```bash
npm run test      # 6 test files · 29 unit, acceptance & API tests
npm run test:e2e  # Playwright browser E2E suite
```

### Verification Coverage
- **Test A (`optimizerAndTimer.test.ts`)**: `Solved → Scramble → Solver → Solved` across all supported puzzles and optimization modes.
- **Test B (`solver2And3.test.ts`)**: 100+ random legal **2×2** states across IDA\* Optimal (`HTM`/`QTM`), Ortega, CLL, EG-1, EG-2, and Beginner.
- **Test C (`solver2And3.test.ts`)**: 100 random legal **3×3** states via Kociemba Two-Phase plus CFOP, 2-Look CFOP, Beginner, and Roux phase verification.
- **Test D & E (`solver4.test.ts`)**: 100 random legal **4×4** states plus isolated **OLL Parity** and **PLL Parity** cases.
- **5×5 & Megaminx (`solver5AndMegaminx.test.ts`)**: 20 random legal **5×5** states (centers, edges, Reduction, Freeslice, and pure wing-flip parity) and 25 **Megaminx** states (20 random-state + 5 WCA Pochmann scrambles across Westlund S2L & LBL).
- **Test F (`cubeEngine.test.ts`)**: Random moves followed by exact inverse sequences restore the original solved state for all 5 puzzles, plus illegal-state validation (twisted corners, flipped edges, parity mismatches).
- **API & E2E (`serverApi.test.ts`, `tests/e2e/app.spec.ts`)**: SQLite persistence, input sanitization, `Ctrl+K` navigation, interactive solving, timing, and reload persistence.

---

## Keyboard Shortcuts

| Shortcut | Context | Action |
| :--- | :--- | :--- |
| `Ctrl + K` | Global | Open / Close Command Palette |
| `Ctrl + Z` / `Ctrl + Y` | Simulator | Undo / Redo move |
| `Shift + Drag Sticker` | 3D Viewport | Wide turn (`NxN`) or Deep Pochmann turn (`Megaminx R/D`) |
| `Space` (Hold / Tap) | Speed Timer | Arm & start/stop timer (and advance inspection) |
| `Space` / `←` / `→` / `Home` | Solver Playback | Play/Pause, Previous move, Next move, Jump to start |
