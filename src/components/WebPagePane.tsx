import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, FileText, Globe, RefreshCw, X } from "lucide-react";
import type { FocusStats, SemanticMatchState, WebPageContext } from "../types";
import { FocusTimerBar } from "./FocusTimerBar";

interface Props {
  activePage: WebPageContext;
  allPages: WebPageContext[];
  matchState: SemanticMatchState;
  activeTerm: string;
  focusStats: FocusStats;
  onSelectPage: (page: WebPageContext) => void;
  onFetchUrl: (url: string) => Promise<{ ok: boolean; error?: string }>;
  onCreatePastedPage: (title: string, text: string) => void;
  onResyncMatches: () => void;
  onCompleteFocusSession: () => void;
  onLaunchBreakGame: () => void;
  onHideBrowser?: () => void;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderHighlightedBody(text: string, term: string) {
  const clean = term.trim();
  if (clean.length < 3) return text;
  const regex = new RegExp(`(${escapeRegex(clean)})`, "gi");
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  const lower = clean.toLowerCase();
  return parts.map((part, i) =>
    part.toLowerCase() === lower ? (
      <mark
        key={i}
        className="bg-[#FFF0F0] dark:bg-[#2F0D0D] text-[#D92626] font-semibold px-0.5 border-b border-[#D92626]"
      >
        {part}
      </mark>
    ) : (
      <span key={i}>{part}</span>
    )
  );
}

export function WebPagePane({
  activePage,
  allPages,
  matchState,
  activeTerm,
  focusStats,
  onSelectPage,
  onFetchUrl,
  onCreatePastedPage,
  onResyncMatches,
  onCompleteFocusSession,
  onLaunchBreakGame,
  onHideBrowser,
}: Props) {
  const [urlInput, setUrlInput] = useState(activePage.url);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [showPaste, setShowPaste] = useState(false);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteBody, setPasteBody] = useState("");
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const pageStripRef = useRef<HTMLDivElement>(null);
  const [stripFade, setStripFade] = useState({ left: false, right: false });

  const updateStripFade = useCallback(() => {
    const el = pageStripRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setStripFade({
      left: el.scrollLeft > 2,
      right: maxScroll > 2 && el.scrollLeft < maxScroll - 2,
    });
  }, []);

  useEffect(() => {
    const el = pageStripRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        const atStart = el.scrollLeft <= 0 && e.deltaY < 0;
        const atEnd = el.scrollLeft >= el.scrollWidth - el.clientWidth - 1 && e.deltaY > 0;
        if (!atStart && !atEnd) {
          e.preventDefault();
          el.scrollLeft += e.deltaY;
        }
      }
    };
    updateStripFade();
    const ro = new ResizeObserver(updateStripFade);
    ro.observe(el);
    el.addEventListener("wheel", handleWheel, { passive: false });
    el.addEventListener("scroll", updateStripFade, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", handleWheel);
      el.removeEventListener("scroll", updateStripFade);
    };
  }, [updateStripFade, allPages.length]);

  useEffect(() => {
    setUrlInput(activePage.url);
  }, [activePage.url]);

  const activeSectionId = useMemo(() => {
    const clean = activeTerm.trim().toLowerCase();
    if (clean.length < 3) return null;
    const match = activePage.sections.find(
      (sec) =>
        sec.heading.toLowerCase().includes(clean) ||
        sec.body.toLowerCase().includes(clean)
    );
    if (match) return match.id;
    // Fallback token match for multi-word terms
    const words = clean.split(/\s+/).filter((w) => w.length >= 4);
    if (words.length > 0) {
      const partial = activePage.sections.find((sec) =>
        words.some((w) => sec.body.toLowerCase().includes(w))
      );
      return partial?.id ?? null;
    }
    return null;
  }, [activeTerm, activePage.sections]);

  useEffect(() => {
    if (!activeSectionId) return;
    const el = sectionRefs.current[activeSectionId];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeSectionId, activeTerm]);

  const handleLoadUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = urlInput.trim();
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    setFetching(true);
    setFetchError(null);
    const res = await onFetchUrl(normalized);
    setFetching(false);
    if (!res.ok) {
      setFetchError(res.error || "Could not fetch that URL.");
    } else {
      setUrlInput(normalized);
    }
  };

  const handleSubmitPaste = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteBody.trim()) return;
    onCreatePastedPage(pasteTitle.trim() || "Pasted Article", pasteBody.trim());
    setPasteTitle("");
    setPasteBody("");
    setShowPaste(false);
    setFetchError(null);
  };

  return (
    <div className="flex flex-col h-full bg-[#F5F5F5] dark:bg-[#0A0A0A] overflow-hidden">
      {/* Browser-style Address Bar */}
      <div className="px-3.5 sm:px-4 py-2.5 sm:py-3 bg-white dark:bg-black border-b border-[#E2E2E2] dark:border-[#262626] space-y-2.5 shrink-0">
        <form onSubmit={handleLoadUrl} className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Globe className="w-3.5 h-3.5 text-[#737373] dark:text-[#A3A3A3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Enter any public https:// URL to load in Reader view"
              className="w-full h-10 sm:h-9 pl-8 pr-3 bg-[#F5F5F5] dark:bg-[#0D0D0D] border border-[#D4D4D4] dark:border-[#333333] font-mono-num text-xs text-[#0A0A0A] dark:text-white focus:bg-white dark:focus:bg-black focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none transition-colors"
            />
          </div>
          <button
            type="submit"
            disabled={fetching}
            title="Fetch URL"
            aria-label="Fetch URL"
            className="h-10 sm:h-9 px-3 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {fetching ? "Loading…" : "Go"}
            {!fetching && <ArrowRight className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={() => setShowPaste((v) => !v)}
            className={`h-10 sm:h-9 px-2.5 border text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              showPaste
                ? "border-[#0A0A0A] dark:border-white bg-[#0A0A0A] dark:bg-white text-white dark:text-black"
                : "border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-black text-[#0A0A0A] dark:text-white hover:border-[#0A0A0A] dark:hover:border-white"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Paste
          </button>
          {onHideBrowser && (
            <button
              type="button"
              onClick={onHideBrowser}
              title="Hide browser pane"
              aria-label="Hide browser pane"
              className="h-10 w-10 sm:h-9 sm:w-9 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-black text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white hover:border-[#0A0A0A] dark:hover:border-white inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </form>

        {/* Quick Page Switcher Strip */}
        <div className="flex items-center justify-between gap-2">
          <div
            ref={pageStripRef}
            className={`flex items-center gap-1 overflow-x-auto no-scrollbar select-none min-w-0 ${
              stripFade.left && stripFade.right
                ? "scroll-fade-both"
                : stripFade.left
                ? "scroll-fade-left"
                : stripFade.right
                ? "scroll-fade-right"
                : ""
            }`}
          >
            {allPages.map((p) => {
              const active = p.id === activePage.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={(e) => {
                    onSelectPage(p);
                    setUrlInput(p.url);
                    setFetchError(null);
                    e.currentTarget.scrollIntoView({
                      behavior: "smooth",
                      inline: "nearest",
                      block: "nearest",
                    });
                  }}
                  className={`px-2.5 sm:px-2 py-1.5 sm:py-1 min-h-[36px] sm:min-h-0 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "bg-[#0A0A0A] dark:bg-white text-white dark:text-black"
                      : "text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white hover:bg-[#F5F5F5] dark:hover:bg-[#141414]"
                  }`}
                >
                  {p.category}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onResyncMatches}
            disabled={matchState.status === "loading"}
            title="Re-match games and clues to this page"
            className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-0 px-1.5 sm:px-0 text-[11px] font-mono-num text-[#525252] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3 h-3 ${matchState.status === "loading" ? "animate-spin" : ""}`}
            />
            Sync
          </button>
        </div>

        {fetchError && (
          <div className="text-xs text-[#D92626] leading-snug">{fetchError}</div>
        )}

        {showPaste && (
          <form onSubmit={handleSubmitPaste} className="pt-2 border-t border-[#E2E2E2] dark:border-[#262626] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#0A0A0A] dark:text-white">
                Paste article or notes
              </span>
              <button
                type="button"
                onClick={() => setShowPaste(false)}
                aria-label="Close paste drawer"
                className="min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 inline-flex items-center justify-center text-[#737373] dark:text-[#A3A3A3] hover:text-[#0A0A0A] dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="text"
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder="Page title"
              className="w-full h-9 sm:h-8 px-2.5 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-[#0D0D0D] text-xs text-[#0A0A0A] dark:text-white focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none"
            />
            <textarea
              rows={3}
              value={pasteBody}
              onChange={(e) => setPasteBody(e.target.value)}
              placeholder="Paste readable text from any open tab to immediately extract terms and match games..."
              className="w-full p-2.5 border border-[#D4D4D4] dark:border-[#333333] bg-white dark:bg-[#0D0D0D] text-xs text-[#0A0A0A] dark:text-white focus:border-[#0A0A0A] dark:focus:border-white focus:outline-none resize-none"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-3.5 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 bg-[#0A0A0A] dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-[#262626] dark:hover:bg-[#E5E5E5] cursor-pointer"
              >
                Load & Match
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Swiss Editorial Reading Canvas */}
      <div className="flex-1 overflow-y-auto swiss-scroll px-4 py-5 sm:px-9 sm:py-9">
        <article className="max-w-[65ch] mx-auto">
          <div className="flex items-center gap-2 text-xs font-mono-num text-[#737373] dark:text-[#A3A3A3] mb-3">
            <span>{activePage.domain}</span>
            <span aria-hidden="true">·</span>
            <span>{activePage.category}</span>
            <span aria-hidden="true">·</span>
            <span>{activePage.sourceMode === "sample" ? "Reader sample" : activePage.sourceMode}</span>
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0A0A0A] dark:text-white leading-tight [text-wrap:balance]">
            {activePage.title}
          </h1>

          <p className="text-[15px] text-[#525252] dark:text-[#A3A3A3] leading-relaxed mt-3 pb-6 border-b border-[#0A0A0A] dark:border-white">
            {activePage.excerpt}
          </p>

          {activePage.keywords.length > 0 && (
            <div className="py-3 border-b border-[#E2E2E2] dark:border-[#262626] text-xs font-mono-num text-[#525252] dark:text-[#A3A3A3] leading-relaxed">
              <span className="text-[#0A0A0A] dark:text-white font-semibold mr-2">Matched terms:</span>
              {activePage.keywords.slice(0, 8).map((kw, idx) => {
                const isLive = activeTerm && kw.toLowerCase() === activeTerm.trim().toLowerCase();
                return (
                  <span key={kw}>
                    {idx > 0 && <span aria-hidden="true"> · </span>}
                    <span className={isLive ? "text-[#D92626] font-semibold" : ""}>
                      {kw}
                    </span>
                  </span>
                );
              })}
            </div>
          )}

          <div className="mt-6 space-y-6">
            {activePage.sections.map((sec) => {
              const sim = matchState.sectionScores[sec.id];
              const isTop = typeof sim === "number" && sim >= 0.45;
              const isLiveMatch = activeSectionId === sec.id;
              return (
                <section
                  key={sec.id}
                  ref={(el) => {
                    sectionRefs.current[sec.id] = el;
                  }}
                  className={`transition-colors duration-200 pb-6 border-b border-[#E2E2E2] dark:border-[#262626] last:border-b-0 ${
                    isLiveMatch
                      ? "bg-white dark:bg-[#141414] px-4 py-4 border-l-2 border-l-[#D92626] border border-[#0A0A0A] dark:border-[#404040]"
                      : isTop
                        ? "bg-white dark:bg-[#121212] px-4 py-4 border border-[#D4D4D4] dark:border-[#333333]"
                        : ""
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-4 mb-2">
                    <h2 className="font-display text-base font-semibold text-[#0A0A0A] dark:text-white flex items-center gap-2 flex-wrap">
                      <span>{sec.heading}</span>
                      {isLiveMatch && (
                        <span className="font-mono-num text-[10px] font-semibold text-[#D92626]">
                          ACTIVE CLUE
                        </span>
                      )}
                    </h2>
                    {typeof sim === "number" && (
                      <span
                        className={`font-mono-num text-[11px] shrink-0 ${
                          isTop || isLiveMatch ? "text-[#D92626] font-semibold" : "text-[#737373] dark:text-[#A3A3A3]"
                        }`}
                      >
                        {sim.toFixed(2)}
                      </span>
                    )}
                  </div>
                  <p className="text-[15px] text-[#262626] dark:text-[#D4D4D4] leading-[1.68]">
                    {isLiveMatch ? renderHighlightedBody(sec.body, activeTerm) : sec.body}
                  </p>
                </section>
              );
            })}
          </div>

          <p className="mt-8 pt-4 border-t border-[#E2E2E2] dark:border-[#262626] text-xs text-[#737373] dark:text-[#A3A3A3] leading-relaxed">
            In this web simulator, pages load in Reader view so sites that block iframes still work.
            Download the Chrome Extension bundle to dock SplitPlay beside any live tab directly.
          </p>
        </article>
      </div>

      {/* Compact Focus Timer Loop */}
      <FocusTimerBar
        focusStats={focusStats}
        onCompleteSession={onCompleteFocusSession}
        onLaunchBreakGame={onLaunchBreakGame}
      />
    </div>
  );
}
