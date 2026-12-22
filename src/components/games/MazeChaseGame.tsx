import { useEffect, useRef, useState } from "react";
import { sfx } from "../../lib/audio";
import type { ClueItem, GameConfig, GameState } from "../../types";

interface Props {
  gameState: GameState;
  config: GameConfig;
  clues: ClueItem[];
  isDark: boolean;
  onHudUpdate: (hud: {
    score: number;
    dotsLeft: number;
    lives: number;
    frightened: number;
    lastTerm: string;
  }) => void;
  onFinish: (score: number, summary: string, victory?: boolean) => void;
}

// 19 x 18 classic symmetrical Pac-Man labyrinth with a true wrap-around tunnel on row 8
// # = wall, . = pellet, o = power pellet (page term), = = ghost gate, ' ' = empty
const PACMAN_MAZE = [
  "###################",
  "#o.......#.......o#",
  "#.##.###.#.###.##.#",
  "#.................#",
  "#.##.#.#####.#.##.#",
  "#....#...#...#....#",
  "####.### # ###.####",
  "   #.#       #.#   ",
  "     # ##=## #     ",
  "####.# #   # #.####",
  "#......#   #......#",
  "#.##.### # ###.##.#",
  "#o.#...........#.o#",
  "##.#.#.#####.#.#.##",
  "#....#...#...#....#",
  "#.######.#.######.#",
  "#.................#",
  "###################",
];

const COLS = 19;
const ROWS = PACMAN_MAZE.length;
const TUNNEL_ROW = 8;

interface Ghost {
  id: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  dirX: number;
  dirY: number;
  homeX: number;
  homeY: number;
  scatterX: number;
  scatterY: number;
  releaseAt: number;
  eaten: boolean;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  life: number;
  maxLife: number;
}

function wrapX(c: number): number {
  if (c < 0) return COLS - 1;
  if (c >= COLS) return 0;
  return c;
}

function isWall(c: number, r: number, allowGate = false): boolean {
  if (r < 0 || r >= ROWS) return true;
  if (c < 0 || c >= COLS) return r !== TUNNEL_ROW;
  const ch = PACMAN_MAZE[r][c];
  if (ch === "#") return true;
  if (ch === "=" && !allowGate) return true;
  return false;
}

export function MazeChaseGame({
  gameState,
  config,
  clues,
  isDark,
  onHudUpdate,
  onFinish,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 520, height: 520 });

  const sizeRef = useRef(size);
  const stateRef = useRef(gameState);
  const darkRef = useRef(isDark);
  const cluesRef = useRef(clues);
  const speedRef = useRef(config.speed ?? 1);
  const onHudRef = useRef(onHudUpdate);
  const onFinishRef = useRef(onFinish);

  sizeRef.current = size;
  stateRef.current = gameState;
  darkRef.current = isDark;
  cluesRef.current = clues;
  speedRef.current = config.speed ?? 1;
  onHudRef.current = onHudUpdate;
  onFinishRef.current = onFinish;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          setSize({ width: Math.floor(width), height: Math.floor(height) });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const terms = cluesRef.current.map((c) => c.term);
    const dots = new Set<string>();
    const powerNodes = new Map<string, string>();
    const popups: FloatingText[] = [];

    const populateBoard = () => {
      dots.clear();
      powerNodes.clear();
      let termIdx = 0;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const ch = PACMAN_MAZE[r][c];
          if (ch === ".") dots.add(`${c},${r}`);
          if (ch === "o") {
            powerNodes.set(
              `${c},${r}`,
              terms[termIdx++ % Math.max(1, terms.length)] || "POWER"
            );
          }
        }
      }
    };
    populateBoard();

    const initialLives = Math.max(1, Math.min(5, Math.round(config.lives ?? 3)));
    const maxLevels = Math.max(1, Math.min(5, Math.round(config.rounds ?? 3)));
    const powerSec = Math.max(3, Math.min(12, config.powerDuration ?? 8));
    const ghostAggression = Math.max(0.6, Math.min(1.5, config.density ?? 1));

    let level = 1;
    let px = 9;
    let py = 12;
    let prevPx = px;
    let prevPy = py;
    let dirX = 1;
    let dirY = 0;
    let nextDirX = 1;
    let nextDirY = 0;
    let moveAccum = 0;
    let ghostAccum = 0;
    let mouthPhase = 0;
    let frightened = 0;
    let ghostCombo = 0;
    let score = 0;
    let lives = initialLives;
    let elapsed = 0;
    let freezeTimer = 0;
    let lastTerm = "";
    let ended = false;
    let pointerStart: { x: number; y: number } | null = null;
    let bonus: { x: number; y: number; term: string; life: number } | null = null;
    let bonusSpawned = false;

    const createGhosts = (): Ghost[] => [
      { id: 0, x: 9, y: 7, prevX: 9, prevY: 7, dirX: -1, dirY: 0, homeX: 9, homeY: 9, scatterX: COLS - 2, scatterY: 1, releaseAt: 0, eaten: false },
      { id: 1, x: 8, y: 9, prevX: 8, prevY: 9, dirX: 1, dirY: 0, homeX: 8, homeY: 9, scatterX: 1, scatterY: 1, releaseAt: 2.2 / ghostAggression, eaten: false },
      { id: 2, x: 9, y: 9, prevX: 9, prevY: 9, dirX: 0, dirY: -1, homeX: 9, homeY: 9, scatterX: COLS - 2, scatterY: ROWS - 2, releaseAt: 4.5 / ghostAggression, eaten: false },
      { id: 3, x: 10, y: 9, prevX: 10, prevY: 9, dirX: -1, dirY: 0, homeX: 10, homeY: 9, scatterX: 1, scatterY: ROWS - 2, releaseAt: 6.8 / ghostAggression, eaten: false },
    ];
    let ghosts = createGhosts();

    const pushHud = () => {
      onHudRef.current({
        score,
        dotsLeft: dots.size + powerNodes.size,
        lives,
        frightened: Math.ceil(frightened),
        lastTerm,
      });
    };
    pushHud();

    const getLayout = () => {
      const { width: W, height: H } = sizeRef.current;
      const cell = Math.max(12, Math.floor(Math.min((W - 20) / COLS, (H - 28) / ROWS)));
      const gridW = cell * COLS;
      const gridH = cell * ROWS;
      return {
        W,
        H,
        cell,
        ox: Math.floor((W - gridW) / 2),
        oy: Math.floor((H - gridH) / 2),
      };
    };

    const setDir = (dx: number, dy: number) => {
      nextDirX = dx;
      nextDirY = dy;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "arrowleft" || k === "a") {
        e.preventDefault();
        setDir(-1, 0);
      } else if (k === "arrowright" || k === "d") {
        e.preventDefault();
        setDir(1, 0);
      } else if (k === "arrowup" || k === "w") {
        e.preventDefault();
        setDir(0, -1);
      } else if (k === "arrowdown" || k === "s") {
        e.preventDefault();
        setDir(0, 1);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (stateRef.current !== "PLAYING") return;
      const rect = canvas.getBoundingClientRect();
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      pointerStart = { x: lx, y: ly };
      const { cell, ox, oy } = getLayout();
      const pcx = ox + (px + 0.5) * cell;
      const pcy = oy + (py + 0.5) * cell;
      const dx = lx - pcx;
      const dy = ly - pcy;
      if (Math.abs(dx) > Math.abs(dy)) setDir(dx > 0 ? 1 : -1, 0);
      else setDir(0, dy > 0 ? 1 : -1);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!pointerStart || stateRef.current !== "PLAYING") return;
      const rect = canvas.getBoundingClientRect();
      const dx = e.clientX - rect.left - pointerStart.x;
      const dy = e.clientY - rect.top - pointerStart.y;
      if (Math.hypot(dx, dy) > 14) {
        if (Math.abs(dx) > Math.abs(dy)) setDir(dx > 0 ? 1 : -1, 0);
        else setDir(0, dy > 0 ? 1 : -1);
        pointerStart = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      }
    };

    const onPointerUp = () => {
      pointerStart = null;
    };

    window.addEventListener("keydown", onKeyDown, { passive: false });
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    const resetPositions = () => {
      px = 9;
      py = 12;
      prevPx = px;
      prevPy = py;
      dirX = 1;
      dirY = 0;
      nextDirX = 1;
      nextDirY = 0;
      moveAccum = 0;
      ghostAccum = 0;
      frightened = 0;
      ghostCombo = 0;
      elapsed = 0;
      freezeTimer = 0.65;
      ghosts = createGhosts();
    };

    const spawnPopup = (cx: number, cy: number, text: string) => {
      popups.push({ x: cx, y: cy, text, life: 0.9, maxLife: 0.9 });
    };

    const stepPlayer = () => {
      prevPx = px;
      prevPy = py;

      if (!isWall(px + nextDirX, py + nextDirY, false)) {
        dirX = nextDirX;
        dirY = nextDirY;
      }
      const nx = wrapX(px + dirX);
      const ny = py + dirY;
      if (!isWall(nx, ny, false)) {
        px = nx;
        py = ny;
      }

      const key = `${px},${py}`;
      if (dots.delete(key)) {
        score += 10;
        sfx.tick();
      }
      const powerTerm = powerNodes.get(key);
      if (powerTerm) {
        powerNodes.delete(key);
        frightened = Math.max(3, powerSec - (level - 1) * 0.5);
        ghostCombo = 0;
        score += 50;
        lastTerm = powerTerm;
        spawnPopup(px, py, powerTerm.slice(0, 10));
        sfx.chime(2);
      }

      if (bonus && bonus.x === px && bonus.y === py) {
        const pts = 300;
        score += pts;
        lastTerm = bonus.term;
        spawnPopup(px, py, `+${pts}`);
        bonus = null;
        sfx.victory();
      }

      if (!bonusSpawned && dots.size <= 70) {
        bonusSpawned = true;
        bonus = {
          x: 9,
          y: 10,
          term: terms[Math.floor(Math.random() * Math.max(1, terms.length))] || "BONUS",
          life: 12,
        };
      }

      if (dots.size === 0 && powerNodes.size === 0 && !ended) {
        if (level < maxLevels) {
          level++;
          score += 250;
          bonusSpawned = false;
          bonus = null;
          populateBoard();
          resetPositions();
          spawnPopup(9, 10, `LVL ${level}`);
          sfx.victory();
        } else {
          ended = true;
          onFinishRef.current(
            score + lives * 150,
            `Cleared all ${level} Pac-Man levels with ${lives} lives left`,
            true
          );
        }
      }
      pushHud();
    };

    const stepGhosts = () => {
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const g of ghosts) {
        g.prevX = g.x;
        g.prevY = g.y;

        if (!g.eaten && elapsed < g.releaseAt) continue;

        const inHouse = g.y >= 9 && g.y <= 10 && g.x >= 8 && g.x <= 10;
        if (g.eaten && g.x === g.homeX && g.y === g.homeY) {
          g.eaten = false;
        }

        const allowGate = inHouse || g.eaten;
        const options = dirs.filter(([dx, dy]) => !isWall(wrapX(g.x + dx), g.y + dy, allowGate));
        const noReverse = options.filter(([dx, dy]) => !(dx === -g.dirX && dy === -g.dirY));
        const pool = noReverse.length > 0 ? noReverse : options;
        if (pool.length === 0) continue;

        let targetX = px;
        let targetY = py;
        if (g.eaten) {
          targetX = g.homeX;
          targetY = g.homeY;
        } else if (inHouse) {
          targetX = 9;
          targetY = 6;
        } else if (elapsed % 24 < 6) {
          targetX = g.scatterX;
          targetY = g.scatterY;
        } else if (g.id === 1) {
          targetX = wrapX(px + dirX * 3);
          targetY = Math.max(0, Math.min(ROWS - 1, py + dirY * 3));
        } else if (g.id === 3 && Math.hypot(g.x - px, g.y - py) < 5) {
          targetX = g.scatterX;
          targetY = g.scatterY;
        }

        let chosen = pool[0];
        const chaseChance = Math.min(0.95, 0.72 * ghostAggression);
        if (frightened > 0 && !g.eaten && !inHouse) {
          chosen = pool[Math.floor(Math.random() * pool.length)];
        } else if (g.eaten || inHouse || Math.random() < chaseChance) {
          pool.sort((a, b) => {
            const da = Math.hypot(g.x + a[0] - targetX, g.y + a[1] - targetY);
            const db = Math.hypot(g.x + b[0] - targetX, g.y + b[1] - targetY);
            return da - db;
          });
          chosen = pool[0];
        } else {
          chosen = pool[Math.floor(Math.random() * pool.length)];
        }

        g.dirX = chosen[0];
        g.dirY = chosen[1];
        g.x = wrapX(g.x + g.dirX);
        g.y = g.y + g.dirY;
      }
    };

    const checkCollisions = () => {
      for (const g of ghosts) {
        if (g.eaten) continue;
        const hit =
          (g.x === px && g.y === py) ||
          (g.x === prevPx && g.y === prevPy && g.prevX === px && g.prevY === py);
        if (!hit) continue;

        if (frightened > 0) {
          ghostCombo++;
          const pts = 200 * Math.pow(2, Math.min(3, ghostCombo - 1));
          score += pts;
          g.eaten = true;
          spawnPopup(g.x, g.y, `+${pts}`);
          sfx.chime(ghostCombo + 1);
          pushHud();
        } else {
          lives -= 1;
          sfx.hit();
          if (lives <= 0 && !ended) {
            ended = true;
            onFinishRef.current(
              score,
              `Level ${level} · ${dots.size + powerNodes.size} pellets left`
            );
          } else {
            resetPositions();
            pushHud();
          }
          break;
        }
      }
    };

    let lastTime = performance.now();
    let rafId = 0;

    const interp = (a: number, b: number, t: number) => {
      if (Math.abs(b - a) > 2) return b; // skip tunnel teleport interpolation
      return a + (b - a) * t;
    };

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const playerInterval = 0.145 / (speedRef.current * (1 + (level - 1) * 0.08));
      const ghostInterval =
        (frightened > 0 ? 0.25 : 0.185) /
        (speedRef.current * ghostAggression * (1 + (level - 1) * 0.09));

      if (stateRef.current === "PLAYING" && !ended) {
        mouthPhase += dt * 13;
        if (freezeTimer > 0) {
          freezeTimer = Math.max(0, freezeTimer - dt);
        } else {
          elapsed += dt;
          if (frightened > 0) frightened = Math.max(0, frightened - dt);
          if (bonus) {
            bonus.life -= dt;
            if (bonus.life <= 0) bonus = null;
          }

          moveAccum += dt;
          if (moveAccum >= playerInterval) {
            moveAccum -= playerInterval;
            stepPlayer();
            checkCollisions();
          }

          ghostAccum += dt;
          if (ghostAccum >= ghostInterval) {
            ghostAccum -= ghostInterval;
            stepGhosts();
            checkCollisions();
          }
        }
      }

      for (let i = popups.length - 1; i >= 0; i--) {
        popups[i].life -= dt;
        if (popups[i].life <= 0) popups.splice(i, 1);
      }

      // Render
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const { W, H, cell, ox, oy } = getLayout();
      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
        canvas.style.width = `${W}px`;
        canvas.style.height = `${H}px`;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const dark = darkRef.current;
      const bg = dark ? "#000000" : "#FFFFFF";
      const wallFill = dark ? "#1A1A1A" : "#0A0A0A";
      const wallLine = dark ? "#FFFFFF" : "#0A0A0A";
      const ink = dark ? "#FFFFFF" : "#0A0A0A";
      const signal = "#D92626";

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Maze walls & ghost gate
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const ch = PACMAN_MAZE[r][c];
          const x = ox + c * cell;
          const y = oy + r * cell;
          if (ch === "#") {
            ctx.fillStyle = wallFill;
            ctx.fillRect(x, y, cell, cell);
            if (dark) {
              ctx.strokeStyle = wallLine;
              ctx.lineWidth = 1.25;
              if (r === 0 || PACMAN_MAZE[r - 1][c] !== "#") {
                ctx.beginPath(); ctx.moveTo(x, y + 0.6); ctx.lineTo(x + cell, y + 0.6); ctx.stroke();
              }
              if (r === ROWS - 1 || PACMAN_MAZE[r + 1][c] !== "#") {
                ctx.beginPath(); ctx.moveTo(x, y + cell - 0.6); ctx.lineTo(x + cell, y + cell - 0.6); ctx.stroke();
              }
              if (c === 0 || PACMAN_MAZE[r][c - 1] !== "#") {
                ctx.beginPath(); ctx.moveTo(x + 0.6, y); ctx.lineTo(x + 0.6, y + cell); ctx.stroke();
              }
              if (c === COLS - 1 || PACMAN_MAZE[r][c + 1] !== "#") {
                ctx.beginPath(); ctx.moveTo(x + cell - 0.6, y); ctx.lineTo(x + cell - 0.6, y + cell); ctx.stroke();
              }
            }
          } else if (ch === "=") {
            ctx.fillStyle = signal;
            ctx.fillRect(x, y + cell * 0.4, cell, Math.max(2, cell * 0.2));
          }
        }
      }

      // Pellets
      ctx.fillStyle = ink;
      for (const key of dots) {
        const [c, r] = key.split(",").map(Number);
        ctx.beginPath();
        ctx.arc(ox + (c + 0.5) * cell, oy + (r + 0.5) * cell, Math.max(1.8, cell * 0.1), 0, Math.PI * 2);
        ctx.fill();
      }

      // Pulsing Red Power Pellets (linked to page terms)
      const pulse = 1 + Math.sin(now * 0.008) * 0.2;
      for (const key of powerNodes.keys()) {
        const [c, r] = key.split(",").map(Number);
        ctx.fillStyle = signal;
        ctx.beginPath();
        ctx.arc(ox + (c + 0.5) * cell, oy + (r + 0.5) * cell, Math.max(4, cell * 0.24) * pulse, 0, Math.PI * 2);
        ctx.fill();
      }

      // Bonus Cherry / Term Node
      if (bonus) {
        const bx = ox + (bonus.x + 0.5) * cell;
        const by = oy + (bonus.y + 0.5) * cell;
        const br = cell * 0.26;
        ctx.fillStyle = signal;
        ctx.beginPath();
        ctx.arc(bx - br * 0.5, by + br * 0.25, br * 0.55, 0, Math.PI * 2);
        ctx.arc(bx + br * 0.5, by + br * 0.35, br * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(bx - br * 0.5, by - br * 0.2);
        ctx.lineTo(bx, by - br);
        ctx.lineTo(bx + br * 0.5, by - br * 0.1);
        ctx.stroke();
      }

      // Smoothly interpolated Pac-Man
      const pt = Math.min(1, moveAccum / playerInterval);
      const pcx = ox + (interp(prevPx, px, pt) + 0.5) * cell;
      const pcy = oy + (interp(prevPy, py, pt) + 0.5) * cell;
      const mouth = Math.abs(Math.sin(mouthPhase)) * 0.48 + 0.06;
      let angle = 0;
      if (dirX < 0) angle = Math.PI;
      else if (dirY < 0) angle = -Math.PI / 2;
      else if (dirY > 0) angle = Math.PI / 2;

      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(pcx, pcy);
      ctx.arc(pcx, pcy, cell * 0.41, angle + mouth, angle + Math.PI * 2 - mouth);
      ctx.closePath();
      ctx.fill();

      // Classic Scalloped Ghosts
      const gt = Math.min(1, ghostAccum / ghostInterval);
      const flash = frightened > 0 && frightened < 2.2 && Math.floor(now / 160) % 2 === 0;
      for (const g of ghosts) {
        const gx = ox + (interp(g.prevX, g.x, gt) + 0.5) * cell;
        const gy = oy + (interp(g.prevY, g.y, gt) + 0.5) * cell;
        const rad = cell * 0.39;

        if (!g.eaten) {
          const vuln = frightened > 0;
          ctx.fillStyle = vuln
            ? flash
              ? "#FFFFFF"
              : dark
                ? "#262626"
                : "#D4D4D4"
            : g.id === 0
              ? signal
              : ink;
          ctx.strokeStyle = vuln ? (flash ? signal : ink) : g.id === 0 ? signal : ink;
          ctx.lineWidth = 1.5;

          const topY = gy - rad * 0.1;
          const botY = gy + rad * 0.85;
          ctx.beginPath();
          ctx.arc(gx, topY, rad, Math.PI, 0, false);
          ctx.lineTo(gx + rad, botY);
          const waves = 3;
          const stepW = (rad * 2) / waves;
          for (let i = waves; i > 0; i--) {
            const rx = gx - rad + i * stepW;
            const waveDip = (i + Math.floor(now / 140)) % 2 === 0 ? rad * 0.28 : 0;
            ctx.lineTo(rx - stepW * 0.5, botY - waveDip);
            ctx.lineTo(rx - stepW, botY);
          }
          ctx.closePath();
          ctx.fill();
          if (vuln) ctx.stroke();
        }

        // Directional Eyes
        const eyeOffX = g.dirX * (rad * 0.16);
        const eyeOffY = g.dirY * (rad * 0.14);
        const eyeR = Math.max(2, rad * 0.24);
        ctx.fillStyle = g.eaten ? ink : "#FFFFFF";
        ctx.beginPath();
        ctx.arc(gx - rad * 0.34, gy - rad * 0.16, eyeR, 0, Math.PI * 2);
        ctx.arc(gx + rad * 0.34, gy - rad * 0.16, eyeR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = frightened > 0 && !g.eaten ? signal : dark && !g.eaten ? "#000000" : "#0A0A0A";
        ctx.beginPath();
        ctx.arc(gx - rad * 0.34 + eyeOffX, gy - rad * 0.16 + eyeOffY, eyeR * 0.5, 0, Math.PI * 2);
        ctx.arc(gx + rad * 0.34 + eyeOffX, gy - rad * 0.16 + eyeOffY, eyeR * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Floating Score / Term Popups
      ctx.font = `700 ${Math.max(10, Math.floor(cell * 0.45))}px ui-monospace, monospace`;
      ctx.textAlign = "center";
      for (const pop of popups) {
        const alpha = Math.max(0, pop.life / pop.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = signal;
        const lift = (1 - alpha) * cell * 0.85;
        ctx.fillText(pop.text, ox + (pop.x + 0.5) * cell, oy + pop.y * cell - lift);
      }
      ctx.globalAlpha = 1;

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [config.lives, config.rounds, config.powerDuration, config.density]);

  return (
    <div ref={containerRef} className="relative w-full h-full bg-white dark:bg-black overflow-hidden">
      <canvas
        ref={canvasRef}
        className={`block w-full h-full touch-none ${gameState === "PLAYING" ? "cursor-none" : "cursor-default"}`}
      />
    </div>
  );
}
