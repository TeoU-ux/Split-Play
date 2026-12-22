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
    length: number;
    streak: number;
    lastTerm: string;
  }) => void;
  onFinish: (score: number, summary: string, victory?: boolean) => void;
}

const GRID = 18;

export function VectorSnakeGame({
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

  const stateRef = useRef(gameState);
  const darkRef = useRef(isDark);
  const cluesRef = useRef(clues);
  const onHudRef = useRef(onHudUpdate);
  const onFinishRef = useRef(onFinish);

  stateRef.current = gameState;
  darkRef.current = isDark;
  cluesRef.current = clues;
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

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = size.width;
    const H = size.height;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cell = Math.floor(Math.min((W - 24) / GRID, (H - 32) / GRID));
    const boardW = cell * GRID;
    const boardH = cell * GRID;
    const ox = Math.floor((W - boardW) / 2);
    const oy = Math.floor((H - boardH) / 2);

    const speedMult = config.speed ?? 1;
    const terms = cluesRef.current.map((c) => c.term);
    let termCursor = 0;

    const snake: Array<{ x: number; y: number }> = [
      { x: 9, y: 9 },
      { x: 8, y: 9 },
      { x: 7, y: 9 },
    ];
    let dirX = 1;
    let dirY = 0;
    let nextDirX = 1;
    let nextDirY = 0;
    let score = 0;
    let eaten = 0;
    let lastTerm = "";
    let stepAccum = 0;
    let ended = false;

    const spawnFood = () => {
      const occupied = new Set(snake.map((s) => `${s.x},${s.y}`));
      for (let i = 0; i < 120; i++) {
        const fx = Math.floor(Math.random() * GRID);
        const fy = Math.floor(Math.random() * GRID);
        if (!occupied.has(`${fx},${fy}`)) {
          return { x: fx, y: fy, label: terms[termCursor++ % Math.max(1, terms.length)] || "NODE" };
        }
      }
      return { x: 2, y: 2, label: "NODE" };
    };

    let food = spawnFood();

    const pushHud = () => {
      onHudRef.current({
        score,
        length: snake.length,
        streak: eaten,
        lastTerm,
      });
    };
    pushHud();

    const setDir = (dx: number, dy: number) => {
      if (dx === -dirX && dy === -dirY) return;
      nextDirX = dx;
      nextDirY = dy;
      if (stateRef.current === "PLAYING") sfx.click();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") setDir(-1, 0);
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") setDir(1, 0);
      if (e.key === "ArrowUp" || e.key.toLowerCase() === "w") setDir(0, -1);
      if (e.key === "ArrowDown" || e.key.toLowerCase() === "s") setDir(0, 1);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (stateRef.current !== "PLAYING") return;
      const rect = canvas.getBoundingClientRect();
      const head = snake[0];
      const hx = ox + (head.x + 0.5) * cell;
      const hy = oy + (head.y + 0.5) * cell;
      const dx = e.clientX - rect.left - hx;
      const dy = e.clientY - rect.top - hy;
      if (Math.abs(dx) > Math.abs(dy)) setDir(dx > 0 ? 1 : -1, 0);
      else setDir(0, dy > 0 ? 1 : -1);
    };

    window.addEventListener("keydown", onKeyDown);
    canvas.addEventListener("pointerdown", onPointerDown);

    let lastTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (stateRef.current === "PLAYING" && !ended) {
        stepAccum += dt;
        const interval = Math.max(0.075, 0.145 / speedMult - eaten * 0.0025);
        if (stepAccum >= interval) {
          stepAccum = 0;
          dirX = nextDirX;
          dirY = nextDirY;
          const head = { x: snake[0].x + dirX, y: snake[0].y + dirY };

          const hitWall = head.x < 0 || head.x >= GRID || head.y < 0 || head.y >= GRID;
          const hitSelf = snake.some((seg) => seg.x === head.x && seg.y === head.y);

          if (hitWall || hitSelf) {
            ended = true;
            sfx.hit();
            onFinishRef.current(score, `Reached length ${snake.length} · ${eaten} nodes collected`);
          } else {
            snake.unshift(head);
            if (head.x === food.x && head.y === food.y) {
              eaten += 1;
              score += 50 + Math.min(100, eaten * 10);
              lastTerm = food.label;
              sfx.chime(Math.min(5, eaten));
              food = spawnFood();
              pushHud();
            } else {
              snake.pop();
            }
          }
        }
      }

      const dark = darkRef.current;
      const bg = dark ? "#000000" : "#FFFFFF";
      const gridLine = dark ? "#141414" : "#F0F0F0";
      const border = dark ? "#FFFFFF" : "#0A0A0A";
      const ink = dark ? "#FFFFFF" : "#0A0A0A";

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Hairline grid
      ctx.strokeStyle = gridLine;
      ctx.lineWidth = 1;
      for (let i = 0; i <= GRID; i++) {
        ctx.beginPath();
        ctx.moveTo(ox + i * cell + 0.5, oy);
        ctx.lineTo(ox + i * cell + 0.5, oy + boardH);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ox, oy + i * cell + 0.5);
        ctx.lineTo(ox + boardW, oy + i * cell + 0.5);
        ctx.stroke();
      }

      ctx.strokeStyle = border;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ox, oy, boardW, boardH);

      // Food node
      ctx.fillStyle = "#D92626";
      ctx.fillRect(ox + food.x * cell + 2, oy + food.y * cell + 2, cell - 4, cell - 4);
      ctx.fillStyle = dark ? "#A3A3A3" : "#525252";
      ctx.font = '600 9px "IBM Plex Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillText(food.label.toUpperCase().slice(0, 10), ox + (food.x + 0.5) * cell, Math.max(oy + 10, oy + food.y * cell - 4));

      // Snake body
      snake.forEach((seg, idx) => {
        ctx.fillStyle = idx === 0 ? ink : dark ? "#A3A3A3" : "#404040";
        ctx.fillRect(ox + seg.x * cell + 1.5, oy + seg.y * cell + 1.5, cell - 3, cell - 3);
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("pointerdown", onPointerDown);
    };
  }, [size, config.speed, gameState === "TITLE_MENU"]);

  return (
    <div ref={containerRef} className="relative w-full h-full bg-white dark:bg-black overflow-hidden">
      <canvas
        ref={canvasRef}
        className={`block w-full h-full touch-none ${gameState === "PLAYING" ? "cursor-none" : "cursor-default"}`}
      />
    </div>
  );
}
