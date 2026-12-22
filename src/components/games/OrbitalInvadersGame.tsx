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
    wave: number;
    lives: number;
    lastTerm: string;
  }) => void;
  onFinish: (score: number, summary: string, victory?: boolean) => void;
}

interface Invader {
  x: number;
  y: number;
  w: number;
  h: number;
  alive: boolean;
  matched: boolean;
  label: string;
}

interface Bullet {
  x: number;
  y: number;
  vy: number;
  fromPlayer: boolean;
}

export function OrbitalInvadersGame({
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

    const speedMult = config.speed ?? 1;
    const fireDensity = Math.max(0.6, Math.min(1.5, config.density ?? 1));
    const terms = cluesRef.current.map((c) => c.term);
    let px = W / 2;
    const py = H - 46;
    let score = 0;
    let wave = 1;
    let lives = Math.max(1, Math.min(5, Math.round(config.lives ?? 3)));
    let lastTerm = "";
    let ended = false;
    let shootCooldown = 0;
    let enemyFireTimer = 1.1 / fireDensity;
    let fleetDir = 1;
    let fleetOffsetY = 0;
    let shake = 0;

    const keys = { left: false, right: false, fire: false };
    const bullets: Bullet[] = [];
    let invaders: Invader[] = [];

    const spawnWave = (waveNum: number) => {
      invaders = [];
      fleetDir = 1;
      fleetOffsetY = 0;
      const cols = Math.min(7, Math.max(5, Math.floor((W - 80) / 62)));
      const rows = Math.min(4, 2 + Math.floor((waveNum + 1) / 2));
      const invW = 36;
      const invH = 20;
      const gapX = 16;
      const gapY = 16;
      const totalW = cols * invW + (cols - 1) * gapX;
      const startX = (W - totalW) / 2;
      let termIdx = 0;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const matched = r === 0 || (r === 1 && c % 2 === 0);
          invaders.push({
            x: startX + c * (invW + gapX),
            y: 54 + r * (invH + gapY),
            w: invW,
            h: invH,
            alive: true,
            matched,
            label: terms[termIdx++ % Math.max(1, terms.length)] || "NODE",
          });
        }
      }
    };

    spawnWave(wave);

    const pushHud = () => {
      onHudRef.current({ score, wave, lives, lastTerm });
    };
    pushHud();

    const firePlayer = () => {
      if (shootCooldown > 0 || ended || stateRef.current !== "PLAYING") return;
      shootCooldown = 0.24;
      bullets.push({ x: px, y: py - 14, vy: -460, fromPlayer: true });
      sfx.jump(1.3);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") keys.left = true;
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") keys.right = true;
      if (e.key === " " || e.key === "ArrowUp" || e.key.toLowerCase() === "w") {
        e.preventDefault();
        keys.fire = true;
        firePlayer();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") keys.left = false;
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") keys.right = false;
      if (e.key === " " || e.key === "ArrowUp" || e.key.toLowerCase() === "w") keys.fire = false;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (stateRef.current !== "PLAYING") return;
      const rect = canvas.getBoundingClientRect();
      px = Math.max(24, Math.min(W - 24, e.clientX - rect.left));
    };
    const onPointerDown = (e: PointerEvent) => {
      if (stateRef.current !== "PLAYING") return;
      const rect = canvas.getBoundingClientRect();
      px = Math.max(24, Math.min(W - 24, e.clientX - rect.left));
      firePlayer();
    };
    const onBlur = () => {
      keys.left = false;
      keys.right = false;
      keys.fire = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerdown", onPointerDown);

    let lastTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (stateRef.current === "PLAYING" && !ended) {
        if (keys.left) px = Math.max(24, px - 360 * dt);
        if (keys.right) px = Math.min(W - 24, px + 360 * dt);
        shootCooldown = Math.max(0, shootCooldown - dt);
        if (keys.fire) firePlayer();

        const alive = invaders.filter((i) => i.alive);
        const fleetSpeed = (40 + wave * 12 + (invaders.length - alive.length) * 3.2) * speedMult;
        let hitEdge = false;
        for (const inv of alive) {
          inv.x += fleetDir * fleetSpeed * dt;
          if (inv.x < 16 || inv.x + inv.w > W - 16) hitEdge = true;
        }
        if (hitEdge) {
          fleetDir *= -1;
          fleetOffsetY += 16;
          for (const inv of alive) {
            inv.x = Math.max(16, Math.min(W - 16 - inv.w, inv.x));
            inv.y += 16;
            if (inv.y + inv.h >= py - 12 && !ended) {
              ended = true;
              sfx.hit();
              onFinishRef.current(score, `Fleet breached defenses on Wave ${wave}`);
            }
          }
        }

        // Enemy fire
        enemyFireTimer -= dt;
        if (enemyFireTimer <= 0 && alive.length > 0) {
          enemyFireTimer = Math.max(0.35, (1.25 - wave * 0.12) / fireDensity);
          const shooter = alive[Math.floor(Math.random() * alive.length)];
          bullets.push({
            x: shooter.x + shooter.w / 2,
            y: shooter.y + shooter.h + 4,
            vy: (190 + wave * 20) * speedMult,
            fromPlayer: false,
          });
        }

        // Bullets
        for (let i = bullets.length - 1; i >= 0; i--) {
          const b = bullets[i];
          b.y += b.vy * dt;
          if (b.y < -12 || b.y > H + 12) {
            bullets.splice(i, 1);
            continue;
          }
          if (b.fromPlayer) {
            let hit = false;
            for (const inv of invaders) {
              if (!inv.alive) continue;
              if (b.x > inv.x && b.x < inv.x + inv.w && b.y > inv.y && b.y < inv.y + inv.h) {
                inv.alive = false;
                hit = true;
                score += inv.matched ? 60 : 25;
                lastTerm = inv.label;
                shake = inv.matched ? 4 : 0;
                if (inv.matched) sfx.chime();
                else sfx.peg(false);
                pushHud();
                break;
              }
            }
            if (hit) bullets.splice(i, 1);
          } else if (Math.abs(b.x - px) < 16 && Math.abs(b.y - py) < 12) {
            bullets.splice(i, 1);
            lives -= 1;
            shake = 9;
            sfx.hit();
            if (lives <= 0 && !ended) {
              ended = true;
              onFinishRef.current(score, `Survived to Wave ${wave} · ${score} points`);
            } else {
              pushHud();
            }
          }
        }

        if (invaders.every((inv) => !inv.alive) && !ended) {
          wave += 1;
          score += 150;
          bullets.length = 0;
          sfx.victory();
          spawnWave(wave);
          pushHud();
        }
      }

      shake = Math.max(0, shake - dt * 24);

      const dark = darkRef.current;
      const bg = dark ? "#000000" : "#FFFFFF";
      const ink = dark ? "#FFFFFF" : "#0A0A0A";
      const rule = dark ? "#262626" : "#E5E5E5";

      ctx.save();
      if (shake > 0.3) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Defense line
      ctx.strokeStyle = rule;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(16, py + 18);
      ctx.lineTo(W - 16, py + 18);
      ctx.stroke();

      // Invaders
      for (const inv of invaders) {
        if (!inv.alive) continue;
        ctx.fillStyle = inv.matched ? "#D92626" : ink;
        ctx.fillRect(inv.x, inv.y, inv.w, inv.h);
        // Retro cut-out eyes
        ctx.fillStyle = bg;
        ctx.fillRect(inv.x + 7, inv.y + 6, 5, 4);
        ctx.fillRect(inv.x + inv.w - 12, inv.y + 6, 5, 4);
        // Antennae
        ctx.fillStyle = inv.matched ? "#D92626" : ink;
        ctx.fillRect(inv.x + 6, inv.y - 3, 4, 3);
        ctx.fillRect(inv.x + inv.w - 10, inv.y - 3, 4, 3);
      }

      // Bullets
      for (const b of bullets) {
        ctx.fillStyle = b.fromPlayer ? ink : "#D92626";
        ctx.fillRect(b.x - 1.5, b.y - 7, 3, 14);
      }

      // Player ship
      ctx.fillStyle = ink;
      ctx.fillRect(px - 16, py, 32, 8);
      ctx.fillRect(px - 6, py - 8, 12, 8);
      ctx.fillStyle = "#D92626";
      ctx.fillRect(px - 1, py - 14, 2, 6);

      // Subtle vertical laser guide when mouse is hidden
      ctx.fillStyle = "rgba(217,38,38,0.16)";
      ctx.fillRect(px - 0.5, 44, 1, py - 62);

      // Suppress unused warning on fleetOffsetY
      void fleetOffsetY;

      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerdown", onPointerDown);
    };
  }, [size, config.speed, config.lives, config.density, gameState === "TITLE_MENU"]);

  return (
    <div ref={containerRef} className="relative w-full h-full bg-white dark:bg-black overflow-hidden">
      <canvas
        ref={canvasRef}
        className={`block w-full h-full touch-none ${gameState === "PLAYING" ? "cursor-none" : "cursor-default"}`}
      />
    </div>
  );
}
