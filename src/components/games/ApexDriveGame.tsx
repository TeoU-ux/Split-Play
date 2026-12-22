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
    speedKmh: number;
    distanceM: number;
    lastTerm: string;
  }) => void;
  onFinish: (score: number, summary: string, victory?: boolean) => void;
}

interface RoadObject {
  lane: number; // 0..3 continuous or discrete
  y: number;
  kind: "car" | "truck" | "term";
  speed: number;
  label: string;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

export function ApexDriveGame({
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

    const LANES = 4;
    const roadW = Math.min(W - 56, 360);
    const roadX = (W - roadW) / 2;
    const laneW = roadW / LANES;
    const playerY = H - 86;

    const speedMult = config.speed ?? 1;
    const densityMult = config.density ?? 1;
    const matchedTerms = cluesRef.current.map((c) => c.term);

    let px = W / 2;
    let targetPx = W / 2;
    let tilt = 0;
    let roadSpeed = 300 * speedMult;
    let distanceM = 0;
    let score = 0;
    let collected = 0;
    let lastTerm = "";
    let spawnTimer = 0.5;
    let stripeOffset = 0;
    let termCursor = 0;
    let shake = 0;
    let flash = 0;
    let ended = false;
    let useMouse = false;

    const objects: RoadObject[] = [];
    const sparks: Spark[] = [];
    const keys = { left: false, right: false, up: false, down: false };

    const emit = (x: number, y: number, color: string, count: number) => {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 60 + Math.random() * 190;
        sparks.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0.35 + Math.random() * 0.25,
          maxLife: 0.6,
          color,
        });
      }
    };

    const pushHud = () => {
      onHudRef.current({
        score: Math.floor(score),
        speedKmh: Math.round(roadSpeed * 0.42),
        distanceM: Math.round(distanceM),
        lastTerm,
      });
    };
    pushHud();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") {
        if (!keys.left && !e.repeat && stateRef.current === "PLAYING") sfx.click();
        keys.left = true;
        useMouse = false;
      }
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") {
        if (!keys.right && !e.repeat && stateRef.current === "PLAYING") sfx.click();
        keys.right = true;
        useMouse = false;
      }
      if (e.key === "ArrowUp" || e.key.toLowerCase() === "w") {
        keys.up = true;
      }
      if (e.key === "ArrowDown" || e.key.toLowerCase() === "s") {
        keys.down = true;
      }
      if (e.key === " " && stateRef.current === "PLAYING" && !ended) {
        e.preventDefault();
        roadSpeed = Math.min(620 * speedMult, roadSpeed + 70);
        sfx.jump(1.1);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") keys.left = false;
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") keys.right = false;
      if (e.key === "ArrowUp" || e.key.toLowerCase() === "w") keys.up = false;
      if (e.key === "ArrowDown" || e.key.toLowerCase() === "s") keys.down = false;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (stateRef.current !== "PLAYING") return;
      const rect = canvas.getBoundingClientRect();
      useMouse = true;
      targetPx = Math.max(
        roadX + 20,
        Math.min(roadX + roadW - 20, e.clientX - rect.left)
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      if (stateRef.current !== "PLAYING" || ended) return;
      const rect = canvas.getBoundingClientRect();
      useMouse = true;
      targetPx = Math.max(
        roadX + 20,
        Math.min(roadX + roadW - 20, e.clientX - rect.left)
      );
      roadSpeed = Math.min(600 * speedMult, roadSpeed + 55);
      sfx.jump(1.05);
    };

    const onBlur = () => {
      keys.left = false;
      keys.right = false;
      keys.up = false;
      keys.down = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerdown", onPointerDown);

    let lastTime = performance.now();
    let hudTimer = 0;
    let rafId = 0;

    const tick = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);

      if (stateRef.current === "PLAYING" && !ended) {
        const cruiseMax = (340 + Math.min(240, distanceM * 0.14)) * speedMult;
        if (keys.up) roadSpeed = Math.min(cruiseMax * 1.32, roadSpeed + 260 * dt);
        else if (keys.down) roadSpeed = Math.max(150 * speedMult, roadSpeed - 340 * dt);
        else roadSpeed += (cruiseMax - roadSpeed) * Math.min(1, dt * 1.8);

        const prevPx = px;
        if (useMouse) {
          px += (targetPx - px) * Math.min(1, dt * 14);
        } else {
          const steerSpeed = 380;
          if (keys.left) px -= steerSpeed * dt;
          if (keys.right) px += steerSpeed * dt;
          px = Math.max(roadX + 20, Math.min(roadX + roadW - 20, px));
          targetPx = px;
        }
        const vx = (px - prevPx) / Math.max(0.001, dt);
        tilt += (Math.max(-0.22, Math.min(0.22, vx * 0.0005)) - tilt) * Math.min(1, dt * 12);

        distanceM += roadSpeed * dt * 0.12;
        score += roadSpeed * dt * 0.045;
        stripeOffset = (stripeOffset + roadSpeed * dt) % 64;

        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          const interval = Math.max(0.36, 0.92 / densityMult - distanceM * 0.00025);
          spawnTimer = interval;
          const busyLanes = new Set(objects.filter((o) => o.y < 110).map((o) => o.lane));
          const freeLanes = [0, 1, 2, 3].filter((l) => !busyLanes.has(l));
          if (freeLanes.length > 0) {
            const lane = freeLanes[Math.floor(Math.random() * freeLanes.length)];
            const roll = Math.random();
            if (roll < 0.34) {
              const label =
                matchedTerms[termCursor++ % Math.max(1, matchedTerms.length)] || "APEX";
              objects.push({
                lane,
                y: -44,
                kind: "term",
                speed: 0,
                label: label.slice(0, 10),
              });
            } else if (roll < 0.72) {
              objects.push({
                lane,
                y: -58,
                kind: "car",
                speed: (120 + Math.random() * 80) * speedMult,
                label: "",
              });
            } else {
              objects.push({
                lane,
                y: -86,
                kind: "truck",
                speed: (85 + Math.random() * 45) * speedMult,
                label: "",
              });
            }
          }
        }

        for (let i = objects.length - 1; i >= 0; i--) {
          const ob = objects[i];
          const relSpeed = roadSpeed - ob.speed;
          ob.y += relSpeed * dt;
          const cx = roadX + ob.lane * laneW + laneW / 2;

          if (ob.kind === "term") {
            if (Math.abs(ob.y - playerY) < 30 && Math.abs(cx - px) < 28) {
              collected += 1;
              score += 75;
              lastTerm = ob.label;
              emit(cx, ob.y, "#D92626", 12);
              sfx.chime(Math.min(5, collected));
              objects.splice(i, 1);
              pushHud();
              continue;
            }
          } else {
            const carHalfW = Math.min(20, laneW * 0.31);
            const carHalfH = ob.kind === "truck" ? 32 : 22;
            const hitX = Math.abs(cx - px) < carHalfW + 13;
            const hitY = Math.abs(ob.y - playerY) < carHalfH + 18;
            if (hitX && hitY) {
              ended = true;
              shake = 12;
              flash = 1;
              emit(px, playerY, darkRef.current ? "#FFFFFF" : "#0A0A0A", 22);
              sfx.hit();
              const finalScore = Math.floor(score);
              setTimeout(() => {
                onFinishRef.current(
                  finalScore,
                  `${Math.round(distanceM)}m driven · ${collected} checkpoints cleared`
                );
              }, 380);
              break;
            }
          }

          if (ob.y > H + 110) objects.splice(i, 1);
        }

        hudTimer += dt;
        if (hudTimer > 0.1) {
          hudTimer = 0;
          pushHud();
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.life -= dt;
        if (sp.life <= 0) sparks.splice(i, 1);
      }
      shake = Math.max(0, shake - dt * 28);
      flash = Math.max(0, flash - dt * 3);

      // Draw
      const dark = darkRef.current;
      const shoulder = dark ? "#050505" : "#EBEBEB";
      const asphalt = dark ? "#0F0F0F" : "#FFFFFF";
      const ink = dark ? "#FFFFFF" : "#0A0A0A";
      const laneLine = dark ? "#2E2E2E" : "#D4D4D4";
      const carFill = dark ? "#D4D4D4" : "#171717";
      const carGlass = dark ? "#0A0A0A" : "#FFFFFF";

      ctx.save();
      if (shake > 0.3) {
        ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      }

      // Shoulders
      ctx.fillStyle = shoulder;
      ctx.fillRect(0, 0, W, H);

      // Asphalt highway
      ctx.fillStyle = asphalt;
      ctx.fillRect(roadX, 0, roadW, H);

      // Rumble kerbs
      const kerbH = 32;
      for (let y = (stripeOffset % (kerbH * 2)) - kerbH * 2; y < H + kerbH; y += kerbH) {
        const hot = Math.floor((y - stripeOffset) / kerbH) % 2 === 0;
        ctx.fillStyle = hot ? "#D92626" : ink;
        ctx.fillRect(roadX - 6, y, 6, kerbH);
        ctx.fillRect(roadX + roadW, y, 6, kerbH);
      }

      // Dashed lane dividers
      ctx.fillStyle = laneLine;
      for (let l = 1; l < LANES; l++) {
        const lx = roadX + l * laneW - 1;
        for (let y = stripeOffset - 64; y < H + 64; y += 64) {
          ctx.fillRect(lx, y, 2, 30);
        }
      }

      // Road objects
      for (const ob of objects) {
        const cx = roadX + ob.lane * laneW + laneW / 2;
        if (ob.kind === "term") {
          ctx.fillStyle = "#D92626";
          ctx.fillRect(cx - 24, ob.y - 12, 48, 24);
          ctx.fillStyle = "#FFFFFF";
          ctx.font = '700 9px "IBM Plex Mono", monospace';
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(ob.label.toUpperCase(), cx, ob.y + 0.5);
          ctx.textBaseline = "alphabetic";
        } else if (ob.kind === "truck") {
          const w = Math.min(38, laneW * 0.62);
          ctx.fillStyle = carFill;
          ctx.fillRect(cx - w / 2, ob.y - 32, w, 64);
          ctx.fillStyle = carGlass;
          ctx.fillRect(cx - w / 2 + 4, ob.y + 18, w - 8, 8);
          ctx.fillStyle = "#D92626";
          ctx.fillRect(cx - w / 2 + 3, ob.y - 32, 6, 3);
          ctx.fillRect(cx + w / 2 - 9, ob.y - 32, 6, 3);
        } else {
          const w = Math.min(34, laneW * 0.56);
          ctx.fillStyle = carFill;
          ctx.fillRect(cx - w / 2, ob.y - 22, w, 44);
          ctx.fillStyle = carGlass;
          ctx.fillRect(cx - w / 2 + 4, ob.y - 10, w - 8, 12);
          ctx.fillStyle = "#D92626";
          ctx.fillRect(cx - w / 2 + 3, ob.y + 19, 6, 3);
          ctx.fillRect(cx + w / 2 - 9, ob.y + 19, 6, 3);
        }
      }

      // Player car with slight steering tilt
      ctx.save();
      ctx.translate(px, playerY);
      ctx.rotate(tilt);
      // subtle reticle / nose guide
      ctx.fillStyle = "rgba(217,38,38,0.35)";
      ctx.fillRect(-1, -46, 2, 18);
      // chassis
      ctx.fillStyle = ink;
      ctx.fillRect(-15, -24, 30, 48);
      // racing stripe
      ctx.fillStyle = "#D92626";
      ctx.fillRect(-2, -24, 4, 48);
      // windshield
      ctx.fillStyle = asphalt;
      ctx.fillRect(-11, -11, 22, 11);
      // rear taillights
      ctx.fillStyle = "#D92626";
      ctx.fillRect(-12, 21, 7, 3);
      ctx.fillRect(5, 21, 7, 3);
      ctx.restore();

      // Sparks
      for (const sp of sparks) {
        ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
        ctx.fillStyle = sp.color;
        ctx.fillRect(sp.x - 2, sp.y - 2, 4, 4);
      }
      ctx.globalAlpha = 1;

      if (flash > 0.05) {
        ctx.fillStyle = `rgba(217,38,38,${flash * 0.22})`;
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
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerdown", onPointerDown);
    };
  }, [size, config.speed, config.density, gameState === "TITLE_MENU"]);

  return (
    <div ref={containerRef} className="relative w-full h-full bg-[#EBEBEB] dark:bg-[#050505] overflow-hidden">
      <canvas
        ref={canvasRef}
        className={`block w-full h-full touch-none ${gameState === "PLAYING" ? "cursor-none" : "cursor-default"}`}
      />
    </div>
  );
}
