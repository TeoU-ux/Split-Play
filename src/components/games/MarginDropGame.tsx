import { useEffect, useRef, useState } from "react";
import { sfx } from "../../lib/audio";
import type { ClueItem, GameConfig, GameState } from "../../types";

interface Props {
  gameState: GameState;
  config: GameConfig;
  clues: ClueItem[];
  isDark: boolean;
  onHudUpdate: (hud: { score: number; combo: number; remaining: number; matchedHits: number; lastTerm: string }) => void;
  onFinish: (score: number, summary: string) => void;
}

interface Peg {
  x: number;
  y: number;
  r: number;
  matched: boolean;
  label: string;
  flash: number;
}

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  multiplier: number;
  alive: boolean;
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

const SLOTS = [10, 25, 50, 100, 50, 25, 10];

export function MarginDropGame({ gameState, config, clues, isDark, onHudUpdate, onFinish }: Props) {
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

    const totalBalls = config.rounds ?? 12;
    const gravityScale = config.gravity ?? 1;
    const densityScale = config.density ?? 1;

    const rows = Math.max(5, Math.min(8, Math.round(6 * densityScale)));
    const cols = Math.max(6, Math.min(9, Math.round((W < 390 ? 6 : 8) * (densityScale > 1.1 ? 1.05 : 1))));
    const topY = 76;
    const bottomY = H - 64;
    const rowGap = (bottomY - topY - 26) / rows;
    const sidePad = Math.max(26, W * 0.08);
    const colGap = (W - sidePad * 2) / (cols - 1);

    const matchedTerms = cluesRef.current.slice(0, 6).map((c) => c.term);

    const pegs: Peg[] = [];
    let matchedIdx = 0;
    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 1 ? colGap * 0.5 : 0;
      const count = r % 2 === 1 ? cols - 1 : cols;
      for (let c = 0; c < count; c++) {
        const isMatched =
          matchedTerms.length > 0 &&
          ((r + c) % 4 === 1 || (r === 2 && c === Math.floor(count / 2)));
        const label = isMatched
          ? matchedTerms[matchedIdx++ % matchedTerms.length].slice(0, 10)
          : "";
        pegs.push({
          x: sidePad + c * colGap + offset,
          y: topY + r * rowGap,
          r: isMatched ? 7.5 : 4.2,
          matched: isMatched,
          label,
          flash: 0,
        });
      }
    }

    let aimX = W / 2;
    let remaining = totalBalls;
    let score = 0;
    let combo = 1;
    let matchedHits = 0;
    let lastTerm = "";
    let shake = 0;
    let finishQueued = false;
    let lastDropAt = 0;
    const balls: Ball[] = [];
    const particles: Particle[] = [];
    const slotFlash = SLOTS.map(() => 0);

    const emitParticles = (x: number, y: number, color: string, count: number) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 40 + Math.random() * 140;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 20,
          life: 0.35 + Math.random() * 0.25,
          maxLife: 0.6,
          color,
          size: 2 + Math.random() * 2.5,
        });
      }
    };

    const pushHud = () => {
      onHudRef.current({ score, combo, remaining, matchedHits, lastTerm });
    };
    pushHud();

    const dropBall = (targetX?: number) => {
      if (stateRef.current !== "PLAYING" || remaining <= 0) return;
      const now = performance.now();
      if (now - lastDropAt < 180) return;
      lastDropAt = now;
      if (typeof targetX === "number") {
        aimX = Math.max(sidePad, Math.min(W - sidePad, targetX));
      }
      remaining -= 1;
      balls.push({
        x: aimX + (Math.random() - 0.5) * 3,
        y: 34,
        vx: (Math.random() - 0.5) * 35,
        vy: 15,
        r: 7,
        multiplier: 1,
        alive: true,
      });
      sfx.jump(0.95);
      pushHud();
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      aimX = Math.max(sidePad, Math.min(W - sidePad, e.clientX - rect.left));
    };

    const onPointerDown = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      dropBall(e.clientX - rect.left);
    };

    const keys = { left: false, right: false };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") keys.left = true;
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") keys.right = true;
      if (e.key === " " && stateRef.current === "PLAYING") {
        e.preventDefault();
        dropBall();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") keys.left = false;
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") keys.right = false;
    };
    const onBlur = () => {
      keys.left = false;
      keys.right = false;
    };

    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    let lastTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);

      if (stateRef.current === "PLAYING") {
        if (keys.left) aimX = Math.max(sidePad, aimX - 280 * dt);
        if (keys.right) aimX = Math.min(W - sidePad, aimX + 280 * dt);

        const grav = 660 * gravityScale;
        for (const ball of balls) {
          if (!ball.alive) continue;
          ball.vy += grav * dt;
          ball.x += ball.vx * dt;
          ball.y += ball.vy * dt;

          // Wall bounce
          if (ball.x < ball.r + 8) {
            ball.x = ball.r + 8;
            ball.vx = Math.abs(ball.vx) * 0.72;
          } else if (ball.x > W - ball.r - 8) {
            ball.x = W - ball.r - 8;
            ball.vx = -Math.abs(ball.vx) * 0.72;
          }

          // Peg collision
          for (const peg of pegs) {
            const dx = ball.x - peg.x;
            const dy = ball.y - peg.y;
            const distSq = dx * dx + dy * dy;
            const minDist = ball.r + peg.r;
            if (distSq < minDist * minDist && distSq > 0.001) {
              const dist = Math.sqrt(distSq);
              const nx = dx / dist;
              const ny = dy / dist;
              ball.x = peg.x + nx * (minDist + 0.5);
              ball.y = peg.y + ny * (minDist + 0.5);

              const vn = ball.vx * nx + ball.vy * ny;
              const bounce = 0.62;
              ball.vx -= (1 + bounce) * vn * nx;
              ball.vy -= (1 + bounce) * vn * ny;
              // Slight horizontal jitter prevents dead vertical hangs
              ball.vx += (Math.random() - 0.5) * 42;

              peg.flash = 1;
              if (peg.matched) {
                ball.multiplier = Math.min(6, ball.multiplier + 1);
                combo = Math.max(combo, ball.multiplier);
                matchedHits += 1;
                score += 15;
                lastTerm = peg.label;
                shake = Math.min(4, shake + 2.2);
                emitParticles(peg.x, peg.y, "#D92626", 8);
                sfx.peg(true);
                pushHud();
              } else {
                emitParticles(peg.x, peg.y, darkRef.current ? "#FFFFFF" : "#0A0A0A", 3);
                sfx.peg(false);
              }
            }
          }

          // Bottom scoring slots
          if (ball.y > bottomY + 12) {
            ball.alive = false;
            const slotWidth = W / SLOTS.length;
            const slotIdx = Math.max(0, Math.min(SLOTS.length - 1, Math.floor(ball.x / slotWidth)));
            const basePts = SLOTS[slotIdx];
            score += basePts * ball.multiplier;
            slotFlash[slotIdx] = 1;
            emitParticles(ball.x, bottomY + 8, slotIdx === 3 ? "#D92626" : darkRef.current ? "#FFFFFF" : "#0A0A0A", 10);
            sfx.chime(ball.multiplier);
            pushHud();
          }
        }

        // Remove dead balls
        for (let i = balls.length - 1; i >= 0; i--) {
          if (!balls[i].alive) balls.splice(i, 1);
        }

        if (remaining === 0 && balls.length === 0 && !finishQueued) {
          finishQueued = true;
          setTimeout(() => {
            onFinishRef.current(
              score,
              `Dropped ${totalBalls} spheres · ${matchedHits} page-matched peg hits`
            );
          }, 320);
        }
      }

      // Decay flashes & particles
      for (const peg of pegs) peg.flash = Math.max(0, peg.flash - dt * 4);
      for (let i = 0; i < slotFlash.length; i++) slotFlash[i] = Math.max(0, slotFlash[i] - dt * 3);
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 240 * dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      shake = Math.max(0, shake - dt * 18);

      // Draw
      ctx.save();
      if (shake > 0.1) {
        ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
      }

      const dark = darkRef.current;
      const bg = dark ? "#000000" : "#FFFFFF";
      const ink = dark ? "#FFFFFF" : "#0A0A0A";
      const grid = dark ? "#1A1A1A" : "#F0F0F0";
      const rule = dark ? "#262626" : "#E2E2E2";
      const mutedText = dark ? "#A3A3A3" : "#525252";
      const guide = dark ? "#404040" : "#D4D4D4";

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle Swiss grid guidelines
      ctx.strokeStyle = grid;
      ctx.lineWidth = 1;
      for (let i = 1; i < SLOTS.length; i++) {
        const gx = (W / SLOTS.length) * i;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }

      // Aim drop guide
      if (remaining > 0 && stateRef.current === "PLAYING") {
        ctx.strokeStyle = guide;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(aimX, 34);
        ctx.lineTo(aimX, topY - 12);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(aimX, 34, 7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pegs
      for (const peg of pegs) {
        const drawR = peg.r + peg.flash * 3;
        ctx.beginPath();
        ctx.arc(peg.x, peg.y, drawR, 0, Math.PI * 2);
        if (peg.matched) {
          ctx.fillStyle = peg.flash > 0.15 ? ink : "#D92626";
          ctx.fill();
          if (peg.label) {
            ctx.fillStyle = mutedText;
            ctx.font = '500 9px "IBM Plex Mono", monospace';
            ctx.textAlign = "center";
            ctx.fillText(peg.label.toUpperCase(), peg.x, peg.y - drawR - 4);
          }
        } else {
          ctx.fillStyle = peg.flash > 0.15 ? "#D92626" : ink;
          ctx.fill();
        }
      }

      // Bottom slots
      const slotW = W / SLOTS.length;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, bottomY);
      ctx.lineTo(W, bottomY);
      ctx.stroke();

      SLOTS.forEach((pts, i) => {
        const sx = i * slotW;
        if (slotFlash[i] > 0.05) {
          ctx.fillStyle = i === 3
            ? `rgba(217,38,38,${slotFlash[i] * 0.3})`
            : dark
              ? `rgba(255,255,255,${slotFlash[i] * 0.14})`
              : `rgba(10,10,10,${slotFlash[i] * 0.12})`;
          ctx.fillRect(sx, bottomY, slotW, H - bottomY);
        }
        ctx.strokeStyle = rule;
        ctx.beginPath();
        ctx.moveTo(sx, bottomY);
        ctx.lineTo(sx, H);
        ctx.stroke();

        ctx.fillStyle = i === 3 ? "#D92626" : ink;
        ctx.font = '600 12px "IBM Plex Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillText(String(pts), sx + slotW / 2, bottomY + 34);
      });

      // Balls
      for (const ball of balls) {
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
        ctx.fillStyle = ball.multiplier > 1 ? "#D92626" : ink;
        ctx.fill();
        if (ball.multiplier > 1) {
          ctx.fillStyle = "#FFFFFF";
          ctx.font = '700 8px "IBM Plex Mono", monospace';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(`${ball.multiplier}`, ball.x, ball.y + 0.5);
          ctx.textBaseline = "alphabetic";
        }
      }

      // Particles
      for (const p of particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [size, config.rounds, config.gravity, config.density, gameState === "TITLE_MENU"]);

  return (
    <div ref={containerRef} className="relative w-full h-full bg-white dark:bg-black overflow-hidden">
      <canvas
        ref={canvasRef}
        className={`block w-full h-full touch-none ${gameState === "PLAYING" ? "cursor-none" : "cursor-default"}`}
      />
    </div>
  );
}
