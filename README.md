<div align="center">

# 🧊 Rubik Ultimate

### Your cube. Your method. Your next PB.

An all-in-one speedcubing playground: turn cubes in 3D, explore solutions, train algorithms, and track every solve.

<br>

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/Three.js-3D-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Vitest](https://img.shields.io/badge/Vitest-tests-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)](https://vitest.dev/)

<br>

**2×2 · 3×3 · 4×4 · 5×5 · Megaminx**

</div>

---

## Take a look

<p align="center">
  <img src="screenshots/01-simulator.png" alt="Rubik Ultimate 3D cube simulator" width="100%">
  <br><sub>Turn, inspect, and play back moves in the interactive 3D simulator.</sub>
</p>

<p align="center">
  <img src="screenshots/02-algorithm-library.png" alt="Rubik Ultimate algorithm library" width="100%">
  <br><sub>Browse algorithms and keep your favorite cases close.</sub>
</p>

<p align="center">
  <img src="screenshots/03-training.png" alt="Rubik Ultimate training screen" width="100%">
  <br><sub>Practice with focused training sessions and build consistency.</sub>
</p>

## One workspace. Every part of the solve.

| 🎮 Simulate | 🧠 Solve | ⏱️ Train |
|:--|:--|:--|
| Manipulate 2×2 through 5×5 cubes and Megaminx in a real-time 3D view. | Explore puzzle-specific solving methods and step through solutions. | Time solves, review statistics, and practice with the algorithm library and training modes. |

**Made for the details:** scramble and move history, undo/redo, playback controls, keyboard shortcuts, dark/light themes, and persistent solve data.

## Get started

### Requirements

- Node.js 18 or newer
- npm

### Install and run

```bash
git clone https://github.com/phuctv1/rubik_ultimate.git
cd rubik_ultimate
npm install
npm run dev
```

Open **http://localhost:5173**. The development command starts the Vite client and Express API; the API runs on **http://localhost:3001**.

## Commands

| Command | What it does |
|:--|:--|
| `npm run dev` | Start the client and API for local development |
| `npm run build` | Type-check and create production builds |
| `npm run typecheck` | Run the TypeScript checks |
| `npm test` | Run the Vitest suite |
| `npm run test:e2e` | Run the Playwright end-to-end suite |
| `npm run preview` | Preview the production client build |

## Under the hood

- **Client:** React, TypeScript, Vite, Tailwind CSS, Zustand
- **3D:** Three.js, React Three Fiber, Drei
- **API & storage:** Express, Drizzle ORM, SQLite
- **Testing:** Vitest, Playwright

The client, shared puzzle logic, and API are organized as:

```text
client/src/       UI, simulator, solvers, timer, training
shared/           Cube engines, notation, shared types
server/src/       Express API and SQLite database
tests/            Unit, integration, and end-to-end tests
docs/             Architecture notes
```

## Keyboard shortcuts

| Shortcut | Action |
|:--|:--|
| `Ctrl + K` | Open the command palette |
| `Ctrl + Z` / `Ctrl + Y` | Undo / redo in the simulator |
| `Space` | Start or stop the timer |
| `←` / `→` | Step through a solution |

---

<div align="center">

**Scramble. Solve. Repeat.**

</div>
