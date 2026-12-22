import { useEffect, useRef, useState } from "react";
import { getMusicFrequencyData, getMusicTimeDomainData } from "../lib/ambientMusic";
import { getSfxFrequencyData, getSfxTimeDomainData, sfx } from "../lib/audio";

export type VisualizerMode = "segments" | "mirror" | "wave";

const MODES: VisualizerMode[] = ["segments", "mirror", "wave"];
const BAR_COUNT = 16;

interface Props {
  isDark: boolean;
  muted?: boolean;
  className?: string;
}

export function AudioVisualizer({ isDark, muted = false, className = "" }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<VisualizerMode>("segments");

  const darkRef = useRef(isDark);
  const modeRef = useRef(mode);
  const mutedRef = useRef(muted);
  darkRef.current = isDark;
  modeRef.current = mode;
  mutedRef.current = muted;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = 104;
    const H = 26;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const musicFreq = new Uint8Array(new ArrayBuffer(32));
    const sfxFreq = new Uint8Array(new ArrayBuffer(32));
    const musicWave = new Uint8Array(new ArrayBuffer(64));
    const sfxWave = new Uint8Array(new ArrayBuffer(64));

    const levels = new Float32Array(BAR_COUNT);
    const peaks = new Float32Array(BAR_COUNT);
    let rafId = 0;

    const render = () => {
      const dark = darkRef.current;
      const curMode = modeRef.current;
      const isMuted = mutedRef.current;

      const bg = dark ? "#000000" : "#FFFFFF";
      const ink = dark ? "#FFFFFF" : "#0A0A0A";
      const subtle = dark ? "#262626" : "#E5E5E5";
      const signal = "#D92626";

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      const hasMusicFreq = !isMuted && getMusicFrequencyData(musicFreq);
      const hasSfxFreq = !isMuted && getSfxFrequencyData(sfxFreq);

      for (let i = 0; i < BAR_COUNT; i++) {
        // Sample lower-to-mid musical bins where chords & retro SFX live
        const binIdx = Math.min(28, Math.floor((i / BAR_COUNT) * 24));
        const mVal = hasMusicFreq ? musicFreq[binIdx] / 255 : 0;
        const sVal = hasSfxFreq ? sfxFreq[binIdx] / 255 : 0;
        // Slight boost to upper bins for balanced visual energy
        const tilt = 1 + (i / BAR_COUNT) * 0.45;
        const target = Math.min(1, Math.max(mVal * 1.15, sVal * 1.25) * tilt);

        if (target > levels[i]) {
          levels[i] = levels[i] + (target - levels[i]) * 0.55;
        } else {
          levels[i] = Math.max(0, levels[i] * 0.88 - 0.008);
        }

        if (levels[i] >= peaks[i]) {
          peaks[i] = levels[i];
        } else {
          peaks[i] = Math.max(0, peaks[i] - 0.015);
        }
      }

      if (curMode === "segments") {
        const gap = 2;
        const barW = (W - gap * (BAR_COUNT - 1) - 4) / BAR_COUNT;
        const segCount = 6;
        const segGap = 1.5;
        const segH = (H - 4 - segGap * (segCount - 1)) / segCount;

        for (let i = 0; i < BAR_COUNT; i++) {
          const x = 2 + i * (barW + gap);
          const lit = Math.round(levels[i] * segCount);
          const peakRow = Math.min(segCount - 1, Math.floor(peaks[i] * segCount));

          for (let s = 0; s < segCount; s++) {
            const y = H - 2 - (s + 1) * segH - s * segGap;
            if (s < lit) {
              ctx.fillStyle = s === segCount - 1 ? signal : ink;
            } else {
              ctx.fillStyle = subtle;
            }
            ctx.fillRect(x, y, barW, segH);
          }

          if (peaks[i] > 0.08) {
            const py = H - 2 - (peakRow + 1) * segH - peakRow * segGap;
            ctx.fillStyle = signal;
            ctx.fillRect(x, py, barW, Math.max(1.5, segH * 0.65));
          }
        }
      } else if (curMode === "mirror") {
        const gap = 2;
        const barW = (W - gap * (BAR_COUNT - 1) - 4) / BAR_COUNT;
        const midY = H / 2;

        ctx.fillStyle = subtle;
        ctx.fillRect(2, midY - 0.5, W - 4, 1);

        for (let i = 0; i < BAR_COUNT; i++) {
          const x = 2 + i * (barW + gap);
          const halfH = Math.max(1, levels[i] * (H * 0.44));
          ctx.fillStyle = levels[i] > 0.72 ? signal : ink;
          ctx.fillRect(x, midY - halfH, barW, halfH * 2);

          if (peaks[i] > 0.12) {
            const py = peaks[i] * (H * 0.44);
            ctx.fillStyle = signal;
            ctx.fillRect(x, midY - py - 1, barW, 1);
            ctx.fillRect(x, midY + py, barW, 1);
          }
        }
      } else {
        const hasMusicWave = !isMuted && getMusicTimeDomainData(musicWave);
        const hasSfxWave = !isMuted && getSfxTimeDomainData(sfxWave);

        ctx.strokeStyle = subtle;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(2, H / 2);
        ctx.lineTo(W - 2, H / 2);
        ctx.stroke();

        ctx.strokeStyle = hasMusicWave || hasSfxWave ? (hasSfxWave ? signal : ink) : subtle;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        const samples = 48;
        for (let i = 0; i < samples; i++) {
          const mS = hasMusicWave ? (musicWave[i] - 128) / 128 : 0;
          const sS = hasSfxWave ? (sfxWave[i] - 128) / 128 : 0;
          const combined = Math.max(-1, Math.min(1, (mS * 1.4 + sS * 1.15)));
          const x = 2 + (i / (samples - 1)) * (W - 4);
          const y = H / 2 + combined * (H * 0.42);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const cycleMode = () => {
    const next = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
    setMode(next);
    if (!muted) sfx.click();
  };

  return (
    <button
      type="button"
      onClick={cycleMode}
      aria-label={`Audio frequency visualizer (${mode} mode). Click to switch style.`}
      title={`Visualizer: ${mode.toUpperCase()} — click to switch`}
      className={`items-center px-1 py-1 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-black hover:border-[#0A0A0A] dark:hover:border-white transition-colors shrink-0 cursor-pointer ${
        className || "inline-flex"
      }`}
    >
      <canvas ref={canvasRef} className="block" />
    </button>
  );
}
