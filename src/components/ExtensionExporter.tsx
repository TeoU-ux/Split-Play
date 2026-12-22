import { useEffect, useMemo, useState } from "react";
import { Check, Download, FileCode2, Image as ImageIcon } from "lucide-react";
import { buildExtensionFiles, downloadExtensionZip } from "../lib/extensionExporter";
import { generateIconDataUrl } from "../lib/extensionIcons";
import type { GameRecord } from "../types";

interface Props {
  games: GameRecord[];
  isDark: boolean;
}

export function ExtensionExporter({ games, isDark }: Props) {
  const theme = isDark ? "dark" : "light";
  const files = useMemo(() => buildExtensionFiles(games, theme), [games, theme]);
  const [selectedName, setSelectedName] = useState(files[0].name);
  const [downloaded, setDownloaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [icon128, setIcon128] = useState("");
  const [icon48, setIcon48] = useState("");
  const [icon32, setIcon32] = useState("");
  const [icon16, setIcon16] = useState("");

  useEffect(() => {
    setIcon128(generateIconDataUrl(128));
    setIcon48(generateIconDataUrl(48));
    setIcon32(generateIconDataUrl(32));
    setIcon16(generateIconDataUrl(16));
  }, []);

  const selectedFile = files.find((f) => f.name === selectedName) || files[0];
  const userGameCount = games.filter((g) => g.source === "user").length;

  const iconPreviewMap: Record<string, string> = {
    "icons/icon128.png": icon128,
    "icons/icon48.png": icon48,
    "icons/icon32.png": icon32,
    "icons/icon16.png": icon16,
  };

  const handleDownload = async () => {
    setBusy(true);
    try {
      await downloadExtensionZip(games, theme);
      setDownloaded(true);
      setTimeout(() => setDownloaded(false), 3000);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-black overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#E2E2E2] dark:border-[#262626] flex flex-wrap items-center justify-between gap-3 sm:gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {icon48 && (
            <img
              src={icon48}
              alt="SplitPlay extension icon"
              className="w-9 h-9 shrink-0 border border-[#E2E2E2] dark:border-[#262626]"
            />
          )}
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#0A0A0A] dark:text-white">
              Real Browser Extension
            </h1>
            <p className="text-xs text-[#525252] dark:text-[#A3A3A3] mt-0.5 truncate">
              Manifest V3 v3.0 · {isDark ? "Black" : "Light"} theme · {games.length} games ({userGameCount} custom) · PNG icons included
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownload}
          disabled={busy}
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] sm:min-h-0 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {downloaded ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
          {downloaded ? "Downloaded ZIP" : busy ? "Packing…" : "Download ZIP"}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto swiss-scroll p-4 sm:p-5 space-y-5 sm:space-y-6">
        {/* 3-Step Install Guide */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-5 border-b border-[#E2E2E2] dark:border-[#262626]">
          <div>
            <div className="font-mono-num text-xs text-[#737373] dark:text-[#A3A3A3] mb-1">01. Extract ZIP</div>
            <p className="text-xs text-[#0A0A0A] dark:text-white leading-relaxed">
              Unzip <strong>splitplay-chrome-extension.zip</strong> to a permanent folder on your computer.
            </p>
          </div>
          <div>
            <div className="font-mono-num text-xs text-[#737373] dark:text-[#A3A3A3] mb-1">02. Developer Mode</div>
            <p className="text-xs text-[#0A0A0A] dark:text-white leading-relaxed">
              Open <span className="font-mono-num">chrome://extensions</span> (also Edge, Brave, or Arc) and turn on Developer mode.
            </p>
          </div>
          <div>
            <div className="font-mono-num text-xs text-[#737373] dark:text-[#A3A3A3] mb-1">03. Load Unpacked</div>
            <p className="text-xs text-[#0A0A0A] dark:text-white leading-relaxed">
              Select the folder, then click SplitPlay in your toolbar or press <span className="font-mono-num">Alt+Shift+S</span>.
            </p>
          </div>
        </section>

        {/* Native MV3 Capabilities */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 pb-5 border-b border-[#E2E2E2] dark:border-[#262626]">
          <div>
            <div className="text-xs font-semibold text-[#0A0A0A] dark:text-white">Live Page Highlight</div>
            <p className="text-[11px] text-[#525252] dark:text-[#A3A3A3] mt-0.5 leading-snug">
              Scrolls and marks matched terms directly inside the open webpage.
            </p>
          </div>
          <div>
            <div className="text-xs font-semibold text-[#0A0A0A] dark:text-white">Context Menu Launch</div>
            <p className="text-[11px] text-[#525252] dark:text-[#A3A3A3] mt-0.5 leading-snug">
              Right-click any selected text to play games from that exact passage.
            </p>
          </div>
          <div>
            <div className="text-xs font-semibold text-[#0A0A0A] dark:text-white">Saved Progress & Timer</div>
            <p className="text-[11px] text-[#525252] dark:text-[#A3A3A3] mt-0.5 leading-snug">
              Stores high scores, streaks, favorites, theme, and focus sprints locally.
            </p>
          </div>
          <div>
            <div className="text-xs font-semibold text-[#0A0A0A] dark:text-white">Custom JSON Import</div>
            <p className="text-[11px] text-[#525252] dark:text-[#A3A3A3] mt-0.5 leading-snug">
              Add games exported from Creator Studio straight into the side panel.
            </p>
          </div>
        </section>

        {/* Bundle Inspector */}
        <section className="grid grid-cols-1 md:grid-cols-[210px_1fr] gap-4 min-h-[300px]">
          <div className="border border-[#E2E2E2] dark:border-[#262626] divide-y divide-[#E2E2E2] dark:divide-[#262626] self-start max-h-[380px] overflow-y-auto swiss-scroll">
            {files.map((file) => {
              const active = file.name === selectedFile.name;
              const Icon = file.isBinary ? ImageIcon : FileCode2;
              return (
                <button
                  key={file.name}
                  type="button"
                  onClick={() => setSelectedName(file.name)}
                  className={`w-full px-3 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 text-left transition-colors cursor-pointer ${
                    active
                      ? "bg-[#0A0A0A] dark:bg-white text-white dark:text-black"
                      : "bg-white dark:bg-black text-[#0A0A0A] dark:text-white hover:bg-[#F5F5F5] dark:hover:bg-[#141414]"
                  }`}
                >
                  <div className="flex items-center gap-2 font-mono-num text-xs font-medium truncate">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{file.name}</span>
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 truncate ${
                      active ? "text-[#D4D4D4] dark:text-[#525252]" : "text-[#737373] dark:text-[#A3A3A3]"
                    }`}
                  >
                    {file.role}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="border border-[#0A0A0A] dark:border-white bg-[#F5F5F5] dark:bg-[#0D0D0D] flex flex-col min-w-0 overflow-hidden">
            <div className="px-3.5 py-2 border-b border-[#E2E2E2] dark:border-[#262626] bg-white dark:bg-black flex items-center justify-between text-xs font-mono-num">
              <span className="font-semibold text-[#0A0A0A] dark:text-white">{selectedFile.name}</span>
              <span className="text-[#737373] dark:text-[#A3A3A3]">
                {selectedFile.isBinary ? "PNG asset" : `${selectedFile.content.length} bytes`}
              </span>
            </div>
            {selectedFile.isBinary ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 gap-3">
                {iconPreviewMap[selectedFile.name] && (
                  <img
                    src={iconPreviewMap[selectedFile.name]}
                    alt={selectedFile.name}
                    className="border border-[#E2E2E2] dark:border-[#262626]"
                    style={{ imageRendering: "pixelated" }}
                  />
                )}
                <p className="text-xs font-mono-num text-[#525252] dark:text-[#A3A3A3] text-center">
                  {selectedFile.content}
                </p>
              </div>
            ) : (
              <pre className="p-3.5 text-[11px] font-mono-num text-[#0A0A0A] dark:text-[#E5E5E5] overflow-auto max-h-[340px] leading-relaxed whitespace-pre-wrap break-words">
                {selectedFile.content}
              </pre>
            )}
          </div>
        </section>

        <p className="text-xs text-[#525252] dark:text-[#A3A3A3] leading-relaxed">
          Zero embedded API keys or tracking scripts. Auto-syncs across tab switches, plays all
          12 engines with Web Audio sound effects and hidden mouse cursors during active play, and
          keeps all scores and custom games safely on your device.
        </p>
      </div>
    </div>
  );
}
