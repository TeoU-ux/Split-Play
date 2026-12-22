import { useEffect, useRef, useState } from "react";
import { sfx } from "../../lib/audio";
import type { ClueItem, GameConfig, GameState } from "../../types";

interface Props {
  gameState: GameState;
  config: GameConfig;
  clues: ClueItem[];
  isDark: boolean;
  onHudUpdate: (hud: { score: number; nodes: number; speedMult: number; lastTerm: string }) => void;
  onFinish: (score: number, summary: string) => void;
}

interface Obstacle {
  lane: number;
  y: number;
  h: number;
  kind: "barrier" | "signal";
  label: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

const LANES = 4;

export function FocusDriftGame({ gameState, config, clues, isDark, onHudUpdate, onFinish }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(gameState);
  const onHudRef = useRef(onHudUpdate);
  const onFinishRef = useRef(onFinish);
  const cluesRef = useRef(clues);
  const darkRef = useRef(isDark);
  const [size, setSize] = useState({ w: 520, h: 480 });

  stateRef.current = gameState;
  onHudRef.current = onHudUpdate;
  onFinishRef.current = onFinish;
  cluesRef.current = clues;
  darkRef.current = isDark;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setSize({
        w: Math.max(280, Math.floor(rect.width)),
        h: Math.max(340, Math.floor(rect.height)),
      });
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
    const W = size.w;
    const H = size.h;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const trackW = Math.min(W - 32, 380);
    const trackX = (W - trackW) / 2;
    const laneW = trackW / LANES;
    const playerY = H - 72;

    const speedBase = 230 * (config.speed ?? 1);
    const spawnFactor = config.density ?? 1;
    const matchedTerms = cluesRef.current.map((c) => c.term);

    let px = trackX + laneW * 1.5;
    let score = 0;
    let distance = 0;
    let nodesCollected = 0;
    let lastTerm = "";
    let spawnTimer = 0.4;
    let scrollOffset = 0;
    let hitstop = 0;
    let shake = 0;
    let flash = 0;
    let termCursor = 0;
    let ended = false;
    const obstacles: Obstacle[] = [];
    const particles: Particle[] = [];

    const keys = { left: false, right: false, slow: false };

    const emit = (x: number, y: number, color: string, count: number) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 60 + Math.random() * 160;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          life: 0.3 + Math.random() * 0.25,
          maxLife: 0.55,
          color,
          size: 3 + Math.random() * 3,
        });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") {
        if (!keys.left && !e.repeat && stateRef.current === "PLAYING") sfx.click();
        keys.left = true;
      }
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") {
        if (!keys.right && !e.repeat && stateRef.current === "PLAYING") sfx.click();
        keys.right = true;
      }
      if (e.key === "Shift") keys.slow = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") keys.left = false;
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") keys.right = false;
      if (e.key === "Shift") keys.slow = false;
    };
    const onBlur = () => {
      keys.left = false;
      keys.right = false;
      keys.slow = false;
    };

    let dragging = false;
    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      const rect = canvas.getBoundingClientRect();
      px = Math.max(trackX + 16, Math.min(trackX + trackW - 16, e.clientX - rect.left));
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const rect = canvas.getBoundingClientRect();
      px = Math.max(trackX + 16, Math.min(trackX + trackW - 16, e.clientX - rect.left));
    };
    const onPointerUp = () => {
      dragging = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    let lastTime = performance.now();
    let rafId = 0;

    const pushHud = (speedMult: number) => {
      onHudRef.current({
        score: Math.floor(score),
        nodes: nodesCollected,
        speedMult,
        lastTerm,
      });
    };

    const tick = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);

      if (hitstop > 0) {
        hitstop -= dt;
      } else if (stateRef.current === "PLAYING" && !ended) {
        const ramp = 1 + Math.min(1.4, distance / 4200);
        const currentSpeed = speedBase * ramp * (keys.slow ? 0.65 : 1);
        distance += currentSpeed * dt;
        score += currentSpeed * dt * 0.06;
        scrollOffset = (scrollOffset + currentSpeed * dt) % 48;

        const moveSpeed = (keys.slow ? 200 : 380) * (1 + (ramp - 1) * 0.35);
        if (keys.left) px -= moveSpeed * dt;
        if (keys.right) px += moveSpeed * dt;
        px = Math.max(trackX + 16, Math.min(trackX + trackW - 16, px));

        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          spawnTimer = Math.max(0.32, (0.82 / ramp) / spawnFactor);
          const blockedLane = Math.floor(Math.random() * LANES);
          obstacles.push({
            lane: blockedLane,
            y: -30,
            h: 22,
            kind: "barrier",
            label: "",
          });
          if (Math.random() < 0.45) {
            const altLane = (blockedLane + 1 + Math.floor(Math.random() * (LANES - 1))) % LANES;
            if (Math.random() < 0.52) {
              const label =
                matchedTerms[termCursor++ % Math.max(1, matchedTerms.length)] || "SIGNAL";
              obstacles.push({
                lane: altLane,
                y: -36,
                h: 24,
                kind: "signal",
                label: label.slice(0, 10),
              });
            } else {
              obstacles.push({
                lane: altLane,
                y: -30,
                h: 22,
                kind: "barrier",
                label: "",
              });
            }
          }
        }

        for (let i = obstacles.length - 1; i >= 0; i--) {
          const ob = obstacles[i];
          ob.y += currentSpeed * dt;
          const ox = trackX + ob.lane * laneW;
          const cx = ox + laneW / 2;

          if (ob.kind === "signal") {
            const dy = ob.y - playerY;
            const dx = cx - px;
            if (Math.abs(dy) < 22 && Math.abs(dx) < Math.min(28, laneW * 0.42)) {
              nodesCollected += 1;
              score += 50;
              lastTerm = ob.label;
              emit(cx, ob.y, "#D92626", 12);
              sfx.chime(Math.min(5, nodesCollected));
              obstacles.splice(i, 1);
              pushHud(ramp);
              continue;
            }
          } else {
            const hitX = px + 9 > ox + 6 && px - 9 < ox + laneW - 6;
            const hitY = playerY + 12 > ob.y - ob.h / 2 && playerY - 12 < ob.y + ob.h / 2;
            if (hitX && hitY) {
              ended = true;
              hitstop = 0.06;
              shake = 10;
              flash = 1;
              emit(px, playerY, darkRef.current ? "#FFFFFF" : "#0A0A0A", 20);
              sfx.hit();
              const finalScore = Math.floor(score);
              setTimeout(() => {
                onFinishRef.current(
                  finalScore,
                  `Collected ${nodesCollected} page signal nodes · ${Math.round(distance / 10)}m travelled`
                );
              }, 380);
              break;
            }
          }

          if (ob.y > H + 50) obstacles.splice(i, 1);
        }

        pushHud(ramp);
      }

      flash = Math.max(0, flash - dt * 5);
      shake = Math.max(0, shake - dt * 28);
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.life <= 0) particles.splice(i, 1);
      }

      // Draw
      ctx.save();
      if (shake > 0.1) {
        ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      }

      const dark = darkRef.current;
      const outer = dark ? "#0A0A0A" : "#F5F5F5";
      const trackBg = dark ? "#000000" : "#FFFFFF";
      const ink = dark ? "#FFFFFF" : "#0A0A0A";
      const rule = dark ? "#262626" : "#E2E2E2";

      ctx.fillStyle = outer;
      ctx.fillRect(0, 0, W, H);

      // Track corridor
      ctx.fillStyle = trackBg;
      ctx.fillRect(trackX, 0, trackW, H);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(trackX, 0);
      ctx.lineTo(trackX, H);
      ctx.moveTo(trackX + trackW, 0);
      ctx.lineTo(trackX + trackW, H);
      ctx.stroke();

      // Scrolling lane guides
      ctx.strokeStyle = rule;
      ctx.lineWidth = 1;
      for (let l = 1; l < LANES; l++) {
        const lx = trackX + l * laneW;
        ctx.setLineDash([12, 36]);
        ctx.lineDashOffset = -scrollOffset;
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx, H);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Obstacles & matched signal nodes
      for (const ob of obstacles) {
        const ox = trackX + ob.lane * laneW;
        if (ob.kind === "barrier") {
          ctx.fillStyle = ink;
          ctx.fillRect(ox + 5, ob.y - ob.h / 2, laneW - 10, ob.h);
          ctx.fillStyle = trackBg;
          ctx.fillRect(ox + 10, ob.y - 2, laneW - 20, 4);
        } else {
          const cx = ox + laneW / 2;
          ctx.fillStyle = "#D92626";
          ctx.beginPath();
          ctx.arc(cx, ob.y, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#FFFFFF";
          ctx.font = '700 10px "IBM Plex Mono", monospace';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("+", cx, ob.y + 0.5);
          ctx.textBaseline = "alphabetic";
          if (ob.label) {
            ctx.fillStyle = "#D92626";
            ctx.font = '600 9px "IBM Plex Mono", monospace';
            ctx.fillText(ob.label.toUpperCase(), cx, ob.y - 16);
          }
        }
      }

      // Player cursor triangle
      ctx.fillStyle = flash > 0.2 ? "#D92626" : ink;
      ctx.beginPath();
      ctx.moveTo(px, playerY - 15);
      ctx.lineTo(px - 12, playerY + 12);
      ctx.lineTo(px + 12, playerY + 12);
      ctx.closePath();
      ctx.fill();

      // Subtle anchor tail
      ctx.fillStyle = "#D92626";
      ctx.fillRect(px - 2, playerY + 12, 4, 6);

      // Particles
      for (const p of particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;

      if (flash > 0.05) {
        ctx.fillStyle = `rgba(217,38,38,${flash * 0.2})`;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [size, config.speed, config.density, gameState === "TITLE_MENU"]);

  return (
    <div ref={containerRef} className="relative w-full h-full bg-[#F5F5F5] dark:bg-[#0A0A0A] overflow-hidden">
      <canvas
        ref={canvasRef}
        className={`block w-full h-full touch-none ${gameState === "PLAYING" ? "cursor-none" : "cursor-default"}`}
      />
    </div>
  );
}
