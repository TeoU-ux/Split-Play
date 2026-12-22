import { useEffect, useRef } from "react";
import { Music, Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import {
  SYNTH_PRESETS,
  setAudioSettings,
  sfx,
  type SynthPreset,
} from "../lib/audio";
import { MUSIC_MOODS, type MusicMood } from "../lib/ambientMusic";

interface Props {
  open: boolean;
  muted: boolean;
  volume: number;
  preset: SynthPreset;
  musicEnabled: boolean;
  musicVolume: number;
  musicMood: MusicMood;
  onClose: () => void;
  onToggleMute: () => void;
  onVolumeChange: (volume: number) => void;
  onPresetChange: (preset: SynthPreset) => void;
  onToggleMusic: () => void;
  onMusicVolumeChange: (volume: number) => void;
  onMusicMoodChange: (mood: MusicMood) => void;
}

const VOLUME_STEPS = [0, 0.5, 0.85, 1];

export function AudioSettingsModal({
  open,
  muted,
  volume,
  preset,
  musicEnabled,
  musicVolume,
  musicMood,
  onClose,
  onToggleMute,
  onVolumeChange,
  onPresetChange,
  onToggleMusic,
  onMusicVolumeChange,
  onMusicMoodChange,
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (panelRef.current && target && !panelRef.current.contains(target)) {
        const trigger = (target as HTMLElement)?.closest?.("[data-audio-trigger]");
        if (!trigger) onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const pct = muted ? 0 : Math.round(volume * 100);
  const musicPct = muted ? 0 : Math.round(musicVolume * 100);

  const handleSelectPreset = (next: SynthPreset) => {
    const nextVol = volume > 0 ? volume : 0.85;
    onPresetChange(next);
    if (muted || volume <= 0) onVolumeChange(nextVol);
    setAudioSettings({ muted: false, volume: nextVol, preset: next });
    sfx.chime(1);
  };

  const handleStepVolume = (next: number) => {
    onVolumeChange(next);
    setAudioSettings({ muted: next === 0, volume: next });
    if (next > 0) sfx.click();
  };

  const handleAudition = (kind: "click" | "jump" | "chime" | "hit") => {
    if (muted || volume <= 0) {
      onVolumeChange(volume > 0 ? volume : 0.85);
      setAudioSettings({ muted: false, volume: volume > 0 ? volume : 0.85 });
    }
    if (kind === "click") sfx.click();
    else if (kind === "jump") sfx.jump();
    else if (kind === "chime") sfx.chime(1);
    else sfx.hit();
  };

  return (
    <>
      <div
        onClick={onClose}
        className="sm:hidden fixed inset-0 z-40 bg-black/50"
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-label="Audio settings"
        className="fixed inset-x-0 bottom-0 sm:inset-auto sm:absolute sm:right-5 sm:top-[60px] z-50 w-full sm:w-[340px] max-h-[82dvh] sm:max-h-[calc(100vh-76px)] overflow-y-auto swiss-scroll border-t-2 sm:border border-[#0A0A0A] dark:border-white bg-white dark:bg-[#0A0A0A] text-[#0A0A0A] dark:text-white p-4 pb-6 sm:pb-4 pb-safe shadow-none"
      >
        <div className="sm:hidden w-10 h-1 bg-[#D4D4D4] dark:bg-[#333333] mx-auto mb-3" />
        <div className="flex items-center justify-between pb-3 border-b border-[#E2E2E2] dark:border-[#262626]">
          <div>
            <h2 className="font-display text-sm font-bold tracking-tight">Audio, Music & Synth</h2>
            <p className="text-[11px] font-mono-num text-[#737373] dark:text-[#A3A3A3]">
              {muted || volume === 0 ? "MUTED" : `${pct}% SFX`} ·{" "}
              {musicEnabled && !muted ? `${musicMood.toUpperCase()} ON` : "MUSIC OFF"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close audio settings"
            className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center p-1 text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

      {/* Chill Background Music */}
      <div className="py-3.5 border-b border-[#E2E2E2] dark:border-[#262626] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
            <Music className="w-3.5 h-3.5" />
            Chill Background Music
          </span>
          <button
            type="button"
            onClick={() => {
              if (muted && !musicEnabled) onToggleMute();
              onToggleMusic();
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 border text-[11px] font-mono-num font-semibold transition-colors cursor-pointer ${
              musicEnabled && !muted
                ? "border-[#D92626] bg-[#D92626] text-white"
                : "border-[#0A0A0A] dark:border-white bg-[#0A0A0A] dark:bg-white text-white dark:text-black"
            }`}
          >
            {musicEnabled && !muted ? <Pause className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
            {musicEnabled && !muted ? "Playing" : "Play"}
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={musicVolume}
            aria-label="Background music volume"
            onChange={(e) => onMusicVolumeChange(Number(e.target.value))}
            className="flex-1 accent-[#D92626] cursor-pointer"
          />
          <span className="font-mono-num text-[11px] w-9 text-right text-[#525252] dark:text-[#A3A3A3]">
            {musicPct}%
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {MUSIC_MOODS.map((item) => {
            const active = musicMood === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onMusicMoodChange(item.id);
                  if (!musicEnabled) onToggleMusic();
                  if (muted) onToggleMute();
                }}
                className={`p-2 border text-left transition-colors cursor-pointer ${
                  active
                    ? "border-[#D92626] bg-[#0A0A0A] dark:bg-white text-white dark:text-black"
                    : "border-[#E2E2E2] dark:border-[#262626] bg-[#F5F5F5] dark:bg-[#141414] text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white"
                }`}
              >
                <div className="text-xs font-semibold leading-tight flex items-center justify-between gap-1">
                  <span className="truncate">{item.label}</span>
                  {active && musicEnabled && !muted && (
                    <span className="w-1.5 h-1.5 bg-[#D92626] shrink-0" />
                  )}
                </div>
                <div
                  className={`text-[10px] mt-0.5 leading-tight ${
                    active ? "text-[#D4D4D4] dark:text-[#525252]" : "text-[#737373] dark:text-[#A3A3A3]"
                  }`}
                >
                  {item.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Master SFX Volume & Mute */}
      <div className="py-3.5 border-b border-[#E2E2E2] dark:border-[#262626] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold">SFX Volume</span>
          <button
            type="button"
            onClick={() => {
              const nextMuted = !muted;
              onToggleMute();
              if (!nextMuted) {
                setAudioSettings({ muted: false, volume: volume > 0 ? volume : 0.85 });
                sfx.click();
              }
            }}
            className={`inline-flex items-center gap-1.5 px-2 py-1 border text-[11px] font-mono-num font-semibold transition-colors cursor-pointer ${
              muted
                ? "border-[#D92626] text-[#D92626] bg-white dark:bg-black"
                : "border-[#0A0A0A] dark:border-white bg-[#0A0A0A] dark:bg-white text-white dark:text-black"
            }`}
          >
            {muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            {muted ? "Muted" : "Sound On"}
          </button>
        </div>

        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={muted ? 0 : volume}
          aria-label="SFX master volume"
          onChange={(e) => onVolumeChange(Number(e.target.value))}
          className="w-full accent-[#0A0A0A] dark:accent-white cursor-pointer"
        />

        <div className="grid grid-cols-4 gap-1.5">
          {VOLUME_STEPS.map((step) => {
            const active = (!muted && Math.abs(volume - step) < 0.02) || (muted && step === 0);
            return (
              <button
                key={step}
                type="button"
                onClick={() => handleStepVolume(step)}
                className={`py-1 border text-[11px] font-mono-num transition-colors cursor-pointer ${
                  active
                    ? "border-[#0A0A0A] dark:border-white bg-[#0A0A0A] dark:bg-white text-white dark:text-black font-semibold"
                    : "border-[#E2E2E2] dark:border-[#262626] text-[#525252] dark:text-[#A3A3A3] hover:border-[#0A0A0A] dark:hover:border-white hover:text-[#0A0A0A] dark:hover:text-white"
                }`}
              >
                {Math.round(step * 100)}%
              </button>
            );
          })}
        </div>
      </div>

      {/* Synth Preset Selector */}
      <div className="py-3.5 border-b border-[#E2E2E2] dark:border-[#262626]">
        <div className="text-xs font-semibold mb-2">Synthesizer Preset</div>
        <div className="grid grid-cols-2 gap-1.5">
          {SYNTH_PRESETS.map((item) => {
            const active = preset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectPreset(item.id)}
                className={`p-2 border text-left transition-colors cursor-pointer ${
                  active
                    ? "border-[#D92626] bg-[#0A0A0A] dark:bg-white text-white dark:text-black"
                    : "border-[#E2E2E2] dark:border-[#262626] bg-[#F5F5F5] dark:bg-[#141414] text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white"
                }`}
              >
                <div className="text-xs font-semibold leading-tight flex items-center justify-between">
                  <span>{item.label}</span>
                  {active && <span className="w-1.5 h-1.5 bg-[#D92626] shrink-0" />}
                </div>
                <div
                  className={`text-[10px] mt-0.5 leading-tight ${
                    active ? "text-[#D4D4D4] dark:text-[#525252]" : "text-[#737373] dark:text-[#A3A3A3]"
                  }`}
                >
                  {item.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Preview Strip */}
      <div className="pt-3">
        <div className="text-[11px] font-mono-num text-[#737373] dark:text-[#A3A3A3] mb-1.5">
          PREVIEW SFX
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {(["click", "jump", "chime", "hit"] as const).map((sound) => (
            <button
              key={sound}
              type="button"
              onClick={() => handleAudition(sound)}
              className="min-h-[40px] sm:min-h-0 py-1.5 border border-[#D4D4D4] dark:border-[#333333] text-[11px] font-medium capitalize text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white hover:bg-[#F5F5F5] dark:hover:bg-[#141414] transition-colors cursor-pointer"
            >
              {sound}
            </button>
          ))}
        </div>
      </div>
    </div>
    </>
  );
}
