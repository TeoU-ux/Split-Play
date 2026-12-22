import { useEffect, useRef, useState } from "react";
import { sfx } from "../../lib/audio";
import type { ClueItem, GameConfig, GameState } from "../../types";

interface Props {
  gameState: GameState;
  config: GameConfig;
  clues: ClueItem[];
  isDark: boolean;
  onHudUpdate: (hud: { score: number; lives: number; bricksLeft: number; lastTerm: string }) => void;
  onFinish: (score: number, summary: string, victory?: boolean) => void;
}

interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  alive: boolean;
  matched: boolean;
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
}

export function GridBreakGame({ gameState, config, clues, isDark, onHudUpdate, onFinish }: Props) {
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

    const cols = W < 380 ? 4 : 6;
    const rows = Math.max(4, Math.min(6, Math.round(5 * (config.density ?? 1))));
    const gap = 6;
    const padX = 20;
    const topOffset = 56;
    const bw = (W - padX * 2 - gap * (cols - 1)) / cols;
    const bh = 24;

    const terms = cluesRef.current.map((c) => c.term);
    const bricks: Brick[] = [];
    let termIdx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const matched = (r + c) % 5 === 0;
        bricks.push({
          x: padX + c * (bw + gap),
          y: topOffset + r * (bh + gap),
          w: bw,
          h: bh,
          alive: true,
          matched,
          label: terms.length ? terms[termIdx++ % terms.length].slice(0, 9) : "",
        });
      }
    }

    const paddleW = Math.min(112, Math.max(76, W * 0.22));
    const paddleH = 10;
    const paddleY = H - 38;
    let paddleX = W / 2 - paddleW / 2;
    let launched = false;
    let bx = W / 2;
    let by = paddleY - 9;
    const speedBase = 270 * (config.speed ?? 1);
    let bvx = speedBase * 0.65;
    let bvy = -speedBase;
    let score = 0;
    let lives = Math.max(1, Math.min(5, Math.round(config.lives ?? 3)));
    let lastTerm = "";
    let shake = 0;
    let hitstop = 0;
    let finished = false;
    const particles: Particle[] = [];

    const keys = { left: false, right: false };

    const emit = (x: number, y: number, color: string, count: number) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 50 + Math.random() * 140;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          life: 0.35 + Math.random() * 0.2,
          maxLife: 0.55,
          color,
        });
      }
    };

    const pushHud = () => {
      onHudRef.current({
        score,
        lives,
        bricksLeft: bricks.filter((b) => b.alive).length,
        lastTerm,
      });
    };
    pushHud();

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      paddleX = Math.max(8, Math.min(W - paddleW - 8, e.clientX - rect.left - paddleW / 2));
    };
    const onPointerDown = () => {
      if (stateRef.current === "PLAYING" && !launched) {
        launched = true;
        sfx.jump();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") keys.left = true;
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") keys.right = true;
      if (e.key === " " && stateRef.current === "PLAYING" && !launched) {
        e.preventDefault();
        launched = true;
        sfx.jump();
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

      if (hitstop > 0) {
        hitstop -= dt;
      } else if (stateRef.current === "PLAYING" && !finished) {
        if (keys.left) paddleX = Math.max(8, paddleX - 420 * dt);
        if (keys.right) paddleX = Math.min(W - paddleW - 8, paddleX + 420 * dt);

        if (!launched) {
          bx = paddleX + paddleW / 2;
          by = paddleY - 9;
        } else {
          bx += bvx * dt;
          by += bvy * dt;

          if (bx < 7) {
            bx = 7;
            bvx = Math.abs(bvx);
            sfx.bounce(false);
          } else if (bx > W - 7) {
            bx = W - 7;
            bvx = -Math.abs(bvx);
            sfx.bounce(false);
          }
          if (by < 7) {
            by = 7;
            bvy = Math.abs(bvy);
            sfx.bounce(false);
          }

          // Paddle collision
          if (
            bvy > 0 &&
            by + 7 >= paddleY &&
            by - 7 <= paddleY + paddleH &&
            bx >= paddleX - 4 &&
            bx <= paddleX + paddleW + 4
          ) {
            const rel = (bx - (paddleX + paddleW / 2)) / (paddleW / 2);
            const speed = Math.min(speedBase * 1.45, Math.hypot(bvx, bvy) * 1.015);
            const angle = rel * 1.05;
            bvx = Math.sin(angle) * speed;
            bvy = -Math.abs(Math.cos(angle) * speed);
            by = paddleY - 8;
            sfx.bounce(false);
          }

          // Brick collision
          for (const br of bricks) {
            if (!br.alive) continue;
            if (bx + 7 > br.x && bx - 7 < br.x + br.w && by + 7 > br.y && by - 7 < br.y + br.h) {
              br.alive = false;
              const overlapX = Math.min(bx + 7 - br.x, br.x + br.w - (bx - 7));
              const overlapY = Math.min(by + 7 - br.y, br.y + br.h - (by - 7));
              if (overlapX < overlapY) bvx = -bvx;
              else bvy = -bvy;

              if (br.matched) {
                score += 60;
                lastTerm = br.label;
                shake = 5;
                hitstop = 0.035;
                emit(br.x + br.w / 2, br.y + br.h / 2, "#D92626", 12);
                sfx.chime();
              } else {
                score += 20;
                lastTerm = br.label;
                emit(br.x + br.w / 2, br.y + br.h / 2, darkRef.current ? "#FFFFFF" : "#0A0A0A", 6);
                sfx.bounce(false);
              }
              pushHud();
              break;
            }
          }

          if (bricks.every((b) => !b.alive) && !finished) {
            finished = true;
            setTimeout(() => {
              onFinishRef.current(score, `Cleared all ${bricks.length} concept blocks`, true);
            }, 300);
          }

          // Ball dropped
          if (by > H + 16) {
            lives -= 1;
            sfx.hit();
            shake = 6;
            if (lives <= 0) {
              finished = true;
              setTimeout(() => {
                const cleared = bricks.filter((b) => !b.alive).length;
                onFinishRef.current(score, `Cleared ${cleared} of ${bricks.length} concept blocks`, false);
              }, 300);
            } else {
              launched = false;
              bvx = speedBase * 0.65;
              bvy = -speedBase;
            }
            pushHud();
          }
        }
      }

      shake = Math.max(0, shake - dt * 20);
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
      const bg = dark ? "#000000" : "#FFFFFF";
      const ink = dark ? "#FFFFFF" : "#0A0A0A";
      const brickText = dark ? "#000000" : "#FFFFFF";
      const mutedText = dark ? "#A3A3A3" : "#525252";

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      for (const br of bricks) {
        if (!br.alive) continue;
        ctx.fillStyle = br.matched ? "#D92626" : ink;
        ctx.fillRect(br.x, br.y, br.w, br.h);
        if (br.label && br.w > 46) {
          ctx.fillStyle = br.matched ? "#FFFFFF" : brickText;
          ctx.font = '500 9px "IBM Plex Mono", monospace';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(br.label.toUpperCase(), br.x + br.w / 2, br.y + br.h / 2 + 0.5);
          ctx.textBaseline = "alphabetic";
        }
      }

      ctx.fillStyle = ink;
      ctx.fillRect(paddleX, paddleY, paddleW, paddleH);

      ctx.beginPath();
      ctx.arc(bx, by, 7, 0, Math.PI * 2);
      ctx.fillStyle = "#D92626";
      ctx.fill();

      for (const p of particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      }
      ctx.globalAlpha = 1;

      if (!launched && stateRef.current === "PLAYING") {
        ctx.fillStyle = mutedText;
        ctx.font = '500 11px "IBM Plex Mono", monospace';
        ctx.textAlign = "center";
        ctx.fillText("CLICK OR PRESS SPACE TO LAUNCH", W / 2, H - 72);
      }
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
  }, [size, config.speed, config.density, config.lives, gameState === "TITLE_MENU"]);

  return (
    <div ref={containerRef} className="relative w-full h-full bg-white dark:bg-black overflow-hidden">
      <canvas
        ref={canvasRef}
        className={`block w-full h-full touch-none ${gameState === "PLAYING" ? "cursor-none" : "cursor-default"}`}
      />
    </div>
  );
}
