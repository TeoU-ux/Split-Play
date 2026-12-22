import JSZip from "jszip";
import type { GameRecord } from "../types";
import { EXTENSION_ICON_SIZES, generateExtensionIconBlobs } from "./extensionIcons";

export interface ExtensionFilePreview {
  name: string;
  role: string;
  content: string;
  isBinary?: boolean;
}

export function buildExtensionFiles(
  games: GameRecord[],
  initialTheme: "light" | "dark" = "dark"
): ExtensionFilePreview[] {
  const exportedGames = games.map((g) => ({
    id: g.id,
    title: g.title,
    subtitle: g.subtitle,
    category: g.category,
    engine: g.engine,
    difficulty: g.difficulty,
    semanticProfile: g.semanticProfile,
    controlsHint: g.controlsHint,
    customClues: g.customClues.slice(0, 8),
    sandboxHtml: g.sandboxHtml ?? null,
    author: g.author,
  }));

  const manifest = JSON.stringify(
    {
      manifest_version: 3,
      name: "SplitPlay — Split-Screen Arcade",
      short_name: "SplitPlay",
      version: "3.0.0",
      minimum_chrome_version: "114",
      description:
        "Real split-screen side panel with 12 arcade, puzzle, typing, and driving mini-games synced live to your active browser tab.",
      permissions: ["sidePanel", "activeTab", "scripting", "storage", "contextMenus", "tabs"],
      icons: {
        "16": "icons/icon16.png",
        "32": "icons/icon32.png",
        "48": "icons/icon48.png",
        "128": "icons/icon128.png",
      },
      background: {
        service_worker: "background.js",
      },
      action: {
        default_title: "Open SplitPlay Side Panel (Alt+Shift+S)",
        default_icon: {
          "16": "icons/icon16.png",
          "32": "icons/icon32.png",
          "48": "icons/icon48.png",
          "128": "icons/icon128.png",
        },
      },
      commands: {
        "open-splitplay": {
          suggested_key: {
            default: "Alt+Shift+S",
            mac: "Alt+Shift+S",
          },
          description: "Open SplitPlay beside the current tab",
        },
      },
      side_panel: {
        default_path: "sidepanel.html",
      },
      content_scripts: [
        {
          matches: ["http://*/*", "https://*/*"],
          js: ["content.js"],
          run_at: "document_idle",
        },
      ],
    },
    null,
    2
  );

  const backgroundJs = `const MENU_ID = "splitplay-selection";

function setupExtension() {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
  if (chrome.contextMenus) {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: MENU_ID,
        title: "Play SplitPlay with selection",
        contexts: ["selection"],
      });
    });
  }
}

chrome.runtime.onInstalled.addListener(setupExtension);
chrome.runtime.onStartup.addListener(setupExtension);

if (chrome.contextMenus) {
  chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId !== MENU_ID || !tab?.id) return;
    const text = (info.selectionText || "").trim().slice(0, 2400);
    if (text) {
      await chrome.storage.local.set({
        pendingSelection: {
          text,
          title: tab.title || "Selected Passage",
          url: tab.url || "",
          ts: Date.now(),
        },
      });
    }
    if (chrome.sidePanel && chrome.sidePanel.open && tab.windowId) {
      chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
    }
    chrome.runtime.sendMessage({ type: "PENDING_SELECTION_READY" }).catch(() => {});
  });
}

if (chrome.commands) {
  chrome.commands.onCommand.addListener(async (command) => {
    if (command !== "open-splitplay") return;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.windowId && chrome.sidePanel && chrome.sidePanel.open) {
      chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
    }
  });
}

function notifyTabChanged(tabId) {
  chrome.runtime.sendMessage({ type: "ACTIVE_TAB_UPDATED", tabId }).catch(() => {});
}

chrome.tabs.onActivated.addListener((info) => {
  notifyTabChanged(info.tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab.active) {
    notifyTabChanged(tabId);
  }
});

function isRestrictedUrl(url) {
  if (!url) return true;
  return /^(chrome|chrome-extension|edge|brave|about|moz-extension|view-source|devtools):/i.test(url);
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

function inlineExtractContext() {
  const stop = new Set([
    "about","above","after","again","against","their","there","these","those","which",
    "while","using","could","would","should","other","first","between","through","where",
    "before","being","because","under","until","within","without","people","world","years",
    "state","states","modern","include","including","however","important","often","several",
  ]);
  const title = document.title || location.hostname;
  const headings = Array.from(document.querySelectorAll("h1, h2, h3"))
    .slice(0, 10)
    .map((el) => (el.textContent || "").trim())
    .filter(Boolean);
  const paragraphs = Array.from(document.querySelectorAll("article p, main p, p"))
    .map((el) => (el.textContent || "").trim())
    .filter((t) => t.length > 42)
    .slice(0, 14);
  const selectedText = (window.getSelection ? window.getSelection().toString() : "").trim().slice(0, 1200);
  const combined = [title, ...headings, ...paragraphs].join(" ").slice(0, 6000);
  const counts = new Map();
  for (const w of combined.toLowerCase().match(/[a-z][a-z-]{4,20}/g) || []) {
    if (stop.has(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  const keywords = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map(([w]) => w.charAt(0).toUpperCase() + w.slice(1));
  return {
    title,
    url: location.href,
    domain: location.hostname,
    headings,
    paragraphs,
    selectedText,
    keywords,
    text: combined,
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "GET_ACTIVE_PAGE_CONTEXT") {
    getActiveTab().then(async (tab) => {
      if (!tab?.id || isRestrictedUrl(tab.url)) {
        sendResponse({
          ok: false,
          restricted: true,
          error: "Open any standard webpage (http/https) to sync SplitPlay.",
        });
        return;
      }
      try {
        const res = await chrome.tabs.sendMessage(tab.id, { type: "EXTRACT_PAGE_CONTEXT" });
        if (res && res.title) {
          sendResponse({ ok: true, page: res });
          return;
        }
      } catch {
        // Content script wasn't attached yet (e.g. tab existed prior to install).
      }
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: inlineExtractContext,
        });
        sendResponse({ ok: true, page: results?.[0]?.result || null });
      } catch {
        sendResponse({
          ok: false,
          error: "This page blocks extension reading. Try a standard article or tab.",
        });
      }
    });
    return true;
  }

  if (message?.type === "HIGHLIGHT_TERM") {
    getActiveTab().then(async (tab) => {
      if (!tab?.id || isRestrictedUrl(tab.url)) {
        sendResponse({ ok: false });
        return;
      }
      try {
        const res = await chrome.tabs.sendMessage(tab.id, {
          type: "HIGHLIGHT_TERM",
          term: String(message.term || ""),
        });
        sendResponse(res || { ok: false });
      } catch {
        sendResponse({ ok: false });
      }
    });
    return true;
  }

  if (message?.type === "CLEAR_HIGHLIGHTS") {
    getActiveTab().then(async (tab) => {
      if (!tab?.id || isRestrictedUrl(tab.url)) {
        sendResponse({ ok: false });
        return;
      }
      try {
        await chrome.tabs.sendMessage(tab.id, { type: "CLEAR_HIGHLIGHTS" });
        sendResponse({ ok: true });
      } catch {
        sendResponse({ ok: false });
      }
    });
    return true;
  }
});
`;

  const contentJs = `(() => {
  if (window.__splitplayContentReady) return;
  window.__splitplayContentReady = true;

  const MARK_ATTR = "data-splitplay-mark";
  const STYLE_ID = "splitplay-highlight-style";

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = \`
      mark[\${MARK_ATTR}] {
        background: #d92626 !important;
        color: #ffffff !important;
        padding: 1px 4px !important;
        border-radius: 0 !important;
        outline: 2px solid #0a0a0a !important;
        box-shadow: 0 0 0 4px rgba(217, 38, 38, 0.22) !important;
        transition: outline-color 180ms ease;
      }
    \`;
    (document.head || document.documentElement).appendChild(style);
  }

  function clearHighlights() {
    const marks = document.querySelectorAll("mark[" + MARK_ATTR + "]");
    for (const mark of marks) {
      const parent = mark.parentNode;
      if (!parent) continue;
      while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
      parent.removeChild(mark);
      parent.normalize();
    }
  }

  function highlightTerm(rawTerm) {
    clearHighlights();
    const term = String(rawTerm || "").trim();
    if (term.length < 3) return { ok: false };
    ensureStyle();

    const lower = term.toLowerCase();
    const root = document.querySelector("article, main") || document.body;
    if (!root) return { ok: false };

    const skipTags = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT", "SVG", "CODE", "PRE", "MARK"]);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent || skipTags.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
        if (!node.nodeValue || node.nodeValue.length < term.length) return NodeFilter.FILTER_SKIP;
        const rect = parent.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return NodeFilter.FILTER_SKIP;
        return node.nodeValue.toLowerCase().includes(lower)
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP;
      },
    });

    const target = walker.nextNode();
    if (!target || !target.nodeValue) return { ok: false };

    const idx = target.nodeValue.toLowerCase().indexOf(lower);
    if (idx < 0) return { ok: false };

    const matchNode = target.splitText(idx);
    matchNode.splitText(term.length);

    const mark = document.createElement("mark");
    mark.setAttribute(MARK_ATTR, "true");
    mark.textContent = matchNode.nodeValue;
    matchNode.parentNode.replaceChild(mark, matchNode);
    mark.scrollIntoView({ behavior: "smooth", block: "center" });
    return { ok: true, term };
  }

  function extractContext() {
    const stop = new Set([
      "about","above","after","again","against","their","there","these","those","which",
      "while","using","could","would","should","other","first","between","through","where",
      "before","being","because","under","until","within","without","people","world","years",
      "state","states","modern","include","including","however","important","often","several",
      "every","found","given","great","large","later","level","might","small","something",
    ]);
    const title = document.title || location.hostname;
    const headings = Array.from(document.querySelectorAll("h1, h2, h3"))
      .slice(0, 10)
      .map((el) => (el.textContent || "").trim())
      .filter(Boolean);
    const paragraphs = Array.from(document.querySelectorAll("article p, main p, p"))
      .map((el) => (el.textContent || "").trim())
      .filter((t) => t.length > 42)
      .slice(0, 14);
    const selectedText = (window.getSelection ? window.getSelection().toString() : "").trim().slice(0, 1200);
    const combined = [title, ...headings, ...paragraphs].join(" ").slice(0, 6000);
    const counts = new Map();
    for (const w of combined.toLowerCase().match(/[a-z][a-z-]{4,20}/g) || []) {
      if (stop.has(w)) continue;
      counts.set(w, (counts.get(w) || 0) + 1);
    }
    const keywords = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14)
      .map(([w]) => w.charAt(0).toUpperCase() + w.slice(1));
    return {
      title,
      url: location.href,
      domain: location.hostname,
      headings,
      paragraphs,
      selectedText,
      keywords,
      text: combined,
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "EXTRACT_PAGE_CONTEXT" || msg.type === "EXTRACT_TERMS") {
      sendResponse(extractContext());
    } else if (msg.type === "HIGHLIGHT_TERM") {
      sendResponse(highlightTerm(msg.term));
    } else if (msg.type === "CLEAR_HIGHLIGHTS") {
      clearHighlights();
      sendResponse({ ok: true });
    }
  });
})();
`;

  const sidepanelCss = `:root {
  --bg: #ffffff;
  --surface: #f5f5f5;
  --ink: #0a0a0a;
  --muted: #525252;
  --subtle: #737373;
  --rule: #e2e2e2;
  --signal: #d92626;
}
html.dark {
  --bg: #000000;
  --surface: #0d0d0d;
  --ink: #ffffff;
  --muted: #a3a3a3;
  --subtle: #737373;
  --rule: #262626;
  --signal: #d92626;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
  background: var(--bg);
  color: var(--ink);
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--ink);
  flex-shrink: 0;
}
.brand-wrap { display: flex; align-items: center; gap: 7px; }
.brand-mark { width: 16px; height: 16px; display: block; }
.brand { font-weight: 800; font-size: 13px; letter-spacing: -0.02em; }
.actions { display: flex; gap: 4px; align-items: center; }
button {
  background: var(--ink);
  color: var(--bg);
  border: 1px solid var(--ink);
  padding: 5px 9px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
button.secondary { background: var(--bg); color: var(--ink); border-color: var(--rule); }
button.secondary:hover { border-color: var(--ink); }
button.secondary.active { background: var(--ink); color: var(--bg); border-color: var(--ink); }
button.ghost { background: transparent; color: var(--muted); border-color: transparent; padding: 4px 6px; }
button.ghost:hover { color: var(--ink); }
button.danger { color: var(--signal); border-color: var(--signal); background: var(--bg); }
button:hover { opacity: 0.9; }

.timer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 12px;
  border-bottom: 1px solid var(--rule);
  background: var(--surface);
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 11px;
  flex-shrink: 0;
}
.timer-left { display: flex; align-items: center; gap: 8px; }
.timer-clock { font-weight: 700; font-variant-numeric: tabular-nums; }
.timer-streak { color: var(--signal); font-weight: 600; }

main { flex: 1; overflow-y: auto; padding: 12px; }
.meta { font-size: 12px; color: var(--muted); margin-bottom: 10px; border-bottom: 1px solid var(--rule); padding-bottom: 10px; }
.meta strong { color: var(--ink); font-size: 13px; display: block; line-height: 1.3; }
.meta-domain { font-family: ui-monospace, monospace; font-size: 10px; color: var(--subtle); margin-top: 2px; }
.meta-notice { font-family: ui-monospace, monospace; font-size: 10px; color: var(--signal); margin-top: 4px; }
.keywords { font-family: ui-monospace, monospace; font-size: 10px; color: var(--muted); margin-top: 6px; line-height: 1.45; }

.filter-row { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 10px; }
.game-row {
  padding: 10px 0;
  border-bottom: 1px solid var(--rule);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.game-info { min-width: 0; flex: 1; }
.game-title { font-size: 13px; font-weight: 700; color: var(--ink); }
.game-sub { font-size: 11px; color: var(--muted); margin-top: 1px; }
.score-line { font-family: ui-monospace, monospace; font-size: 10px; color: var(--subtle); margin-top: 3px; }
.score-line .match { color: var(--signal); font-weight: 600; }
.row-actions { display: flex; gap: 4px; align-items: center; flex-shrink: 0; }
.fav-btn { padding: 5px 7px; font-size: 12px; line-height: 1; }
.fav-btn.on { color: var(--signal); border-color: var(--signal); }

.footer-tools {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--rule);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.hint-text { font-size: 10px; color: var(--subtle); font-family: ui-monospace, monospace; }

.game-hud {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 8px;
  margin-bottom: 8px;
  border-bottom: 1px solid var(--rule);
  font-family: ui-monospace, monospace;
  font-size: 11px;
}
.hud-left { display: flex; align-items: center; gap: 8px; min-width: 0; flex-wrap: wrap; }
.hud-term { color: var(--signal); font-weight: 700; }
.game-title-lg { font-size: 16px; font-weight: 800; letter-spacing: -0.02em; margin-bottom: 2px; }
.game-controls { font-family: ui-monospace, monospace; font-size: 10px; color: var(--subtle); margin-top: 8px; }

.panel-box { border: 1px solid var(--ink); padding: 12px; margin-top: 6px; background: var(--bg); }
.status-bar { font-family: ui-monospace, monospace; font-size: 11px; color: var(--muted); margin-bottom: 8px; display: flex; justify-content: space-between; }
.choice-btn {
  display: block;
  width: 100%;
  text-align: left;
  margin-top: 7px;
  background: var(--surface);
  color: var(--ink);
  border: 1px solid var(--rule);
  padding: 9px 10px;
  font-size: 12px;
}
.choice-btn.selected { background: var(--ink); color: var(--bg); border-color: var(--ink); }
.choice-btn.matched { background: var(--surface); color: var(--muted); border-color: var(--signal); text-decoration: line-through; }
.choice-btn.wrong { border-color: var(--signal); color: var(--signal); }

.mem-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 8px; }
.mem-card {
  min-height: 66px;
  padding: 7px;
  font-size: 11px;
  border: 1px solid var(--ink);
  background: var(--ink);
  color: var(--bg);
  text-align: left;
  white-space: normal;
  word-break: break-word;
}
.mem-card.open { background: var(--bg); color: var(--ink); }
.mem-card.done { background: var(--surface); color: var(--muted); border-color: var(--signal); }

.ws-grid { display: grid; grid-template-columns: repeat(8, 1fr); gap: 2px; background: var(--rule); padding: 2px; border: 1px solid var(--ink); margin-top: 8px; }
.ws-cell {
  aspect-ratio: 1;
  background: var(--bg);
  color: var(--ink);
  border: 0;
  font-family: ui-monospace, monospace;
  font-size: 12px;
  font-weight: 700;
  padding: 0;
}
.ws-cell.anchor { background: var(--ink); color: var(--bg); }
.ws-cell.found { background: var(--signal); color: #ffffff; }
.ws-words { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; font-family: ui-monospace, monospace; font-size: 11px; }
.ws-words span.done { color: var(--muted); text-decoration: line-through; }

.type-prompt { font-family: ui-monospace, monospace; font-size: 12px; line-height: 1.55; margin-bottom: 10px; color: var(--muted); }
.type-prompt .ok { color: var(--ink); font-weight: 700; }
.type-prompt .bad { color: var(--signal); text-decoration: underline; }
.type-input { width: 100%; padding: 9px 10px; border: 1px solid var(--ink); background: var(--surface); color: var(--ink); font-family: ui-monospace, monospace; font-size: 12px; }

.canvas-wrap { position: relative; margin-top: 6px; }
canvas { display: block; width: 100%; border: 1px solid var(--ink); background: var(--surface); }
canvas.playing { cursor: none; }
.overlay-card {
  border: 1px solid var(--ink);
  background: var(--bg);
  padding: 16px;
  margin-top: 10px;
  text-align: center;
}
.overlay-kicker { font-family: ui-monospace, monospace; font-size: 10px; color: var(--signal); font-weight: 700; }
.overlay-score { font-family: ui-monospace, monospace; font-size: 28px; font-weight: 800; margin: 4px 0; }
.overlay-desc { font-size: 12px; color: var(--muted); margin-bottom: 12px; }
.overlay-btns { display: flex; justify-content: center; gap: 8px; }
iframe { width: 100%; height: 400px; border: 1px solid var(--ink); margin-top: 6px; background: #ffffff; }
`;

  const sidepanelHtml = `<!doctype html>
<html lang="en"${initialTheme === "dark" ? ' class="dark"' : ""}>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>SplitPlay Side Panel</title>
    <link rel="stylesheet" href="sidepanel.css" />
  </head>
  <body>
    <header>
      <div class="brand-wrap">
        <img src="icons/icon32.png" alt="SplitPlay" class="brand-mark" />
        <div class="brand">SplitPlay</div>
      </div>
      <div class="actions">
        <button class="secondary" id="soundBtn" title="Toggle retro SFX">SFX</button>
        <button class="secondary" id="themeBtn">${initialTheme === "dark" ? "Light" : "Black"}</button>
        <button class="secondary" id="refreshBtn" title="Sync active tab">Sync</button>
        <button class="secondary" id="homeBtn" style="display:none;">Games</button>
      </div>
    </header>
    <div class="timer-bar">
      <div class="timer-left">
        <span class="timer-clock" id="timerClock">15:00</span>
        <span class="timer-streak" id="streakLabel">0D</span>
      </div>
      <div class="actions">
        <button class="ghost" id="timerToggleBtn">Start</button>
        <button class="ghost" id="timerCycleBtn">15m</button>
      </div>
    </div>
    <main id="app"></main>
    <input type="file" id="importInput" accept=".json,application/json" style="display:none;" />
    <script src="sidepanel.js"></script>
  </body>
</html>
`;

  const sidepanelJs = `const BUNDLED_GAMES = ${JSON.stringify(exportedGames, null, 2)};
const DEFAULT_THEME = ${JSON.stringify(initialTheme)};

const store = {
  theme: DEFAULT_THEME,
  muted: false,
  highScores: {},
  favorites: {},
  customGames: [],
  streak: 0,
  lastPlayedDate: "",
};

let activeFilter = "All";
let activePage = {
  title: "Open any webpage",
  domain: "ready",
  url: "",
  keywords: ["Grid", "Signal", "Focus", "Vector", "Margin", "Matrix", "Orbit", "Craft"],
  paragraphs: ["Consistent proportion and sharp contrast help readers parse complex pages beside SplitPlay."],
  selectedText: "",
  text: "",
  restricted: false,
};
let activeRaf = 0;
let activeCleanup = null;
let currentGame = null;
let lastHighlighted = "";

const app = document.getElementById("app");
const homeBtn = document.getElementById("homeBtn");
const refreshBtn = document.getElementById("refreshBtn");
const themeBtn = document.getElementById("themeBtn");
const soundBtn = document.getElementById("soundBtn");
const importInput = document.getElementById("importInput");
const timerClock = document.getElementById("timerClock");
const streakLabel = document.getElementById("streakLabel");
const timerToggleBtn = document.getElementById("timerToggleBtn");
const timerCycleBtn = document.getElementById("timerCycleBtn");

// ── Web Audio API retro SFX synthesizer ────────────────────────────────────────
let audioCtx = null;
function ensureAudio() {
  if (store.muted) return null;
  if (!audioCtx && typeof AudioContext !== "undefined") audioCtx = new AudioContext();
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  return audioCtx;
}
function playTone(freq, endFreq, dur, type, gainVal) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type || "triangle";
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
  gain.gain.setValueAtTime(gainVal || 0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}
const sfx = {
  click: () => playTone(720, 420, 0.045, "square", 0.04),
  jump: () => playTone(260, 620, 0.11, "triangle", 0.07),
  chime: () => {
    playTone(587, 587, 0.09, "sine", 0.06);
    setTimeout(() => playTone(880, 880, 0.16, "sine", 0.07), 70);
  },
  hit: () => playTone(180, 68, 0.14, "sawtooth", 0.08),
  victory: () => {
    playTone(523, 523, 0.1, "triangle", 0.07);
    setTimeout(() => playTone(659, 659, 0.1, "triangle", 0.07), 85);
    setTimeout(() => playTone(784, 1046, 0.22, "triangle", 0.08), 170);
  },
  gameOver: () => {
    playTone(300, 140, 0.18, "sawtooth", 0.07);
    setTimeout(() => playTone(160, 64, 0.28, "sawtooth", 0.07), 120);
  },
};

// ── Persistence (chrome.storage.local + localStorage fallback) ─────────────────
function loadStore() {
  return new Promise((resolve) => {
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(
        ["theme", "muted", "highScores", "favorites", "customGames", "streak", "lastPlayedDate"],
        (data) => {
          if (data.theme === "dark" || data.theme === "light") store.theme = data.theme;
          if (typeof data.muted === "boolean") store.muted = data.muted;
          if (data.highScores && typeof data.highScores === "object") store.highScores = data.highScores;
          if (data.favorites && typeof data.favorites === "object") store.favorites = data.favorites;
          if (Array.isArray(data.customGames)) store.customGames = data.customGames;
          if (typeof data.streak === "number") store.streak = data.streak;
          if (typeof data.lastPlayedDate === "string") store.lastPlayedDate = data.lastPlayedDate;
          resolve();
        }
      );
      return;
    }
    try {
      const raw = localStorage.getItem("splitplay.ext.state");
      if (raw) Object.assign(store, JSON.parse(raw));
    } catch {}
    resolve();
  });
}

function persistStore() {
  const payload = {
    theme: store.theme,
    muted: store.muted,
    highScores: store.highScores,
    favorites: store.favorites,
    customGames: store.customGames,
    streak: store.streak,
    lastPlayedDate: store.lastPlayedDate,
  };
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    chrome.storage.local.set(payload).catch(() => {});
  } else {
    try { localStorage.setItem("splitplay.ext.state", JSON.stringify(payload)); } catch {}
  }
}

function applyTheme(next) {
  store.theme = next === "dark" ? "dark" : "light";
  document.documentElement.classList.toggle("dark", store.theme === "dark");
  themeBtn.textContent = store.theme === "dark" ? "Light" : "Black";
  persistStore();
}

function applyMute(next) {
  store.muted = Boolean(next);
  soundBtn.textContent = store.muted ? "Mute" : "SFX";
  soundBtn.classList.toggle("active", store.muted);
  persistStore();
}

function getPalette() {
  return store.theme === "dark"
    ? { bg: "#0d0d0d", ink: "#ffffff", muted: "#525252", rule: "#262626", signal: "#d92626" }
    : { bg: "#f5f5f5", ink: "#0a0a0a", muted: "#a3a3a3", rule: "#e2e2e2", signal: "#d92626" };
}

function getAllGames() {
  return [...store.customGames, ...BUNDLED_GAMES];
}

function recordScore(gameId, score) {
  const clean = Math.max(0, Math.round(score));
  const prev = Number(store.highScores[gameId] || 0);
  if (clean > prev) store.highScores[gameId] = clean;

  const today = new Date().toISOString().slice(0, 10);
  if (store.lastPlayedDate !== today) {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    store.streak = store.lastPlayedDate === yesterday ? store.streak + 1 : 1;
    store.lastPlayedDate = today;
    streakLabel.textContent = store.streak + "D";
  }
  persistStore();
}

// ── Live webpage highlighting ──────────────────────────────────────────────────
function highlightTerm(term) {
  const clean = String(term || "").trim();
  if (!clean || clean === lastHighlighted) return;
  lastHighlighted = clean;
  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
    chrome.runtime.sendMessage({ type: "HIGHLIGHT_TERM", term: clean }).catch(() => {});
  }
}

function clearHighlights() {
  lastHighlighted = "";
  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
    chrome.runtime.sendMessage({ type: "CLEAR_HIGHLIGHTS" }).catch(() => {});
  }
}

// ── Focus timer bar ────────────────────────────────────────────────────────────
const PRESETS = [5, 15, 25];
let presetIdx = 1;
let remainingSec = PRESETS[presetIdx] * 60;
let timerHandle = 0;

function renderTimer() {
  const m = Math.floor(remainingSec / 60);
  const s = remainingSec % 60;
  timerClock.textContent = String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  timerCycleBtn.textContent = PRESETS[presetIdx] + "m";
  timerToggleBtn.textContent = timerHandle ? "Pause" : "Start";
  streakLabel.textContent = store.streak + "D";
}

timerToggleBtn.onclick = () => {
  sfx.click();
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = 0;
  } else {
    if (remainingSec <= 0) remainingSec = PRESETS[presetIdx] * 60;
    timerHandle = setInterval(() => {
      remainingSec--;
      if (remainingSec <= 0) {
        remainingSec = 0;
        clearInterval(timerHandle);
        timerHandle = 0;
        sfx.victory();
      }
      renderTimer();
    }, 1000);
  }
  renderTimer();
};

timerCycleBtn.onclick = () => {
  sfx.click();
  if (timerHandle) { clearInterval(timerHandle); timerHandle = 0; }
  presetIdx = (presetIdx + 1) % PRESETS.length;
  remainingSec = PRESETS[presetIdx] * 60;
  renderTimer();
};

// ── Text matching & clues ──────────────────────────────────────────────────────
function scoreOverlap(text, query) {
  const qWords = new Set((query || "").toLowerCase().match(/[a-z]{4,}/g) || []);
  const tWords = (text || "").toLowerCase().match(/[a-z]{4,}/g) || [];
  if (!qWords.size || !tWords.length) return 0;
  let hits = 0;
  for (const w of tWords) if (qWords.has(w)) hits++;
  return Math.min(0.99, Math.round((hits / Math.max(4, Math.sqrt(tWords.length * 4))) * 100) / 100);
}

function extractKeywords(text) {
  const stop = new Set(["about","their","there","these","those","which","while","using","would","should","could","other","first","between","through","where","after","before"]);
  const counts = new Map();
  for (const w of (text || "").toLowerCase().match(/[a-z][a-z-]{4,18}/g) || []) {
    if (stop.has(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([w]) => w.charAt(0).toUpperCase() + w.slice(1));
}

function getDeck(game) {
  if (game.customClues && game.customClues.length >= 3) return game.customClues.slice(0, 6);
  const kws = activePage.keywords.length ? activePage.keywords : ["Grid", "Signal", "Focus", "Vector", "Margin", "Orbit"];
  const paras = activePage.paragraphs || [];
  return kws.slice(0, 6).map((kw, i, arr) => {
    const matchPara = paras.find((p) => p.toLowerCase().includes(kw.toLowerCase()));
    const clue = matchPara
      ? matchPara.replace(new RegExp(kw, "ig"), "_____").slice(0, 130)
      : "Key term #" + (i + 1) + " from " + (activePage.domain || "this tab") + ".";
    return {
      id: "kw-" + i,
      term: kw,
      clue,
      distractors: arr.filter((x) => x !== kw).slice(0, 3),
    };
  });
}

function stopLoop() {
  if (activeRaf) { cancelAnimationFrame(activeRaf); activeRaf = 0; }
  if (activeCleanup) { activeCleanup(); activeCleanup = null; }
}

function clearApp() {
  stopLoop();
  clearHighlights();
  app.textContent = "";
}

function consumePendingSelection() {
  return new Promise((resolve) => {
    if (!(typeof chrome !== "undefined" && chrome.storage && chrome.storage.local)) {
      resolve(false);
      return;
    }
    chrome.storage.local.get(["pendingSelection"], (data) => {
      const sel = data.pendingSelection;
      if (!sel || !sel.text || Date.now() - (sel.ts || 0) > 120000) {
        resolve(false);
        return;
      }
      chrome.storage.local.remove("pendingSelection");
      activePage = {
        title: sel.title || "Selected Passage",
        domain: "selection",
        url: sel.url || "",
        keywords: extractKeywords(sel.text),
        paragraphs: [sel.text],
        selectedText: sel.text,
        text: sel.text,
        restricted: false,
      };
      resolve(true);
    });
  });
}

async function syncActiveTab() {
  const usedSel = await consumePendingSelection();
  if (usedSel) {
    if (!currentGame) renderCatalog();
    return;
  }
  if (!(typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage)) {
    if (!currentGame) renderCatalog();
    return;
  }
  chrome.runtime.sendMessage({ type: "GET_ACTIVE_PAGE_CONTEXT" }, (res) => {
    if (res?.ok && res.page) {
      const sourceText = res.page.selectedText || res.page.text || "";
      activePage = {
        ...res.page,
        keywords: res.page.selectedText
          ? extractKeywords(res.page.selectedText)
          : (res.page.keywords && res.page.keywords.length ? res.page.keywords : extractKeywords(sourceText)),
        restricted: false,
      };
    } else if (res?.restricted) {
      activePage = {
        ...activePage,
        title: "Open any webpage",
        domain: "browser tab",
        restricted: true,
      };
    }
    if (!currentGame) renderCatalog();
  });
}

// ── Catalog View ───────────────────────────────────────────────────────────────
function renderCatalog() {
  currentGame = null;
  clearApp();
  homeBtn.style.display = "none";

  const meta = document.createElement("div");
  meta.className = "meta";
  const metaTitle = document.createElement("strong");
  metaTitle.textContent = activePage.title;
  const metaDomain = document.createElement("div");
  metaDomain.className = "meta-domain";
  metaDomain.textContent = activePage.restricted
    ? "Restricted browser page — switch to any http/https article to auto-sync"
    : (activePage.domain || "active tab") + (activePage.selectedText ? " · Using selected text" : "");
  const metaKeywords = document.createElement("div");
  metaKeywords.className = "keywords";
  metaKeywords.textContent = activePage.keywords.slice(0, 8).join(" · ") || "No terms extracted yet";
  meta.appendChild(metaTitle);
  meta.appendChild(metaDomain);
  meta.appendChild(metaKeywords);
  app.appendChild(meta);

  // Filters
  const filters = ["All", "Arcade", "Puzzle", "Favorites", "Custom"];
  const filterRow = document.createElement("div");
  filterRow.className = "filter-row";
  for (const f of filters) {
    const b = document.createElement("button");
    b.className = "secondary" + (activeFilter === f ? " active" : "");
    b.textContent = f;
    b.onclick = () => { sfx.click(); activeFilter = f; renderCatalog(); };
    filterRow.appendChild(b);
  }
  app.appendChild(filterRow);

  const ranked = getAllGames()
    .map((g) => ({
      game: g,
      match: scoreOverlap((g.semanticProfile || "") + " " + g.title, activePage.text),
    }))
    .filter(({ game }) => {
      if (activeFilter === "All") return true;
      if (activeFilter === "Arcade") return game.category === "Arcade" || game.category === "Physics";
      if (activeFilter === "Puzzle") return ["Puzzle", "Quiz", "Memory", "Typing"].includes(game.category);
      if (activeFilter === "Favorites") return Boolean(store.favorites[game.id]);
      if (activeFilter === "Custom") return Boolean(game.isImported || game.category === "Custom");
      return true;
    })
    .sort((a, b) => Number(Boolean(store.favorites[b.game.id])) - Number(Boolean(store.favorites[a.game.id])) || b.match - a.match);

  if (ranked.length === 0) {
    const empty = document.createElement("div");
    empty.className = "meta";
    empty.textContent = activeFilter === "Custom"
      ? "No imported custom games yet. Use Import JSON below to add one exported from Creator Studio."
      : "No games match this filter.";
    app.appendChild(empty);
  }

  for (const item of ranked) {
    const g = item.game;
    const row = document.createElement("div");
    row.className = "game-row";

    const info = document.createElement("div");
    info.className = "game-info";
    const t = document.createElement("div");
    t.className = "game-title";
    t.textContent = g.title;
    const sub = document.createElement("div");
    sub.className = "game-sub";
    sub.textContent = g.category + " · " + (g.subtitle || g.engine);
    const sc = document.createElement("div");
    sc.className = "score-line";
    const mSpan = document.createElement("span");
    mSpan.className = "match";
    mSpan.textContent = "Match " + item.match.toFixed(2);
    const best = Number(store.highScores[g.id] || 0);
    sc.appendChild(mSpan);
    if (best > 0) sc.appendChild(document.createTextNode(" · Best " + best));
    info.appendChild(t);
    info.appendChild(sub);
    info.appendChild(sc);

    const actions = document.createElement("div");
    actions.className = "row-actions";

    const fav = document.createElement("button");
    const isFav = Boolean(store.favorites[g.id]);
    fav.className = "secondary fav-btn" + (isFav ? " on" : "");
    fav.textContent = isFav ? "♥" : "♡";
    fav.title = "Favorite";
    fav.onclick = () => {
      sfx.click();
      store.favorites[g.id] = !store.favorites[g.id];
      persistStore();
      renderCatalog();
    };
    actions.appendChild(fav);

    if (g.isImported) {
      const del = document.createElement("button");
      del.className = "secondary danger";
      del.textContent = "×";
      del.title = "Remove imported game";
      del.onclick = () => {
        sfx.click();
        store.customGames = store.customGames.filter((x) => x.id !== g.id);
        persistStore();
        renderCatalog();
      };
      actions.appendChild(del);
    }

    const play = document.createElement("button");
    play.textContent = "Play";
    play.onclick = () => { sfx.jump(); launchGame(g); };
    actions.appendChild(play);

    row.appendChild(info);
    row.appendChild(actions);
    app.appendChild(row);
  }

  const footer = document.createElement("div");
  footer.className = "footer-tools";
  const hint = document.createElement("span");
  hint.className = "hint-text";
  hint.textContent = "Shortcut: Alt+Shift+S";
  const importBtn = document.createElement("button");
  importBtn.className = "secondary";
  importBtn.textContent = "Import JSON";
  importBtn.onclick = () => { sfx.click(); importInput.click(); };
  footer.appendChild(hint);
  footer.appendChild(importBtn);
  app.appendChild(footer);
}

importInput.onchange = async (e) => {
  const file = e.target.files?.[0];
  importInput.value = "";
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || typeof parsed.title !== "string" || typeof parsed.engine !== "string") return;
    const entry = {
      id: parsed.id || "imp-" + Date.now(),
      title: parsed.title.slice(0, 60),
      subtitle: (parsed.subtitle || "Imported game").slice(0, 60),
      category: parsed.category || "Custom",
      engine: parsed.engine,
      difficulty: parsed.difficulty || "normal",
      semanticProfile: parsed.semanticProfile || parsed.title,
      controlsHint: parsed.controlsHint || "",
      customClues: Array.isArray(parsed.customClues) ? parsed.customClues.slice(0, 8) : [],
      sandboxHtml: typeof parsed.sandboxHtml === "string" ? parsed.sandboxHtml : null,
      author: parsed.author || "Imported",
      isImported: true,
    };
    store.customGames = [entry, ...store.customGames.filter((x) => x.id !== entry.id)];
    persistStore();
    sfx.chime();
    activeFilter = "Custom";
    renderCatalog();
  } catch {
    sfx.hit();
  }
};

// ── Game Shell Helpers ─────────────────────────────────────────────────────────
function createHud(game) {
  const heading = document.createElement("div");
  heading.className = "game-title-lg";
  heading.textContent = game.title;
  app.appendChild(heading);

  const hud = document.createElement("div");
  hud.className = "game-hud";
  const left = document.createElement("div");
  left.className = "hud-left";
  const scoreEl = document.createElement("span");
  scoreEl.textContent = "SCORE 0";
  const extraEl = document.createElement("span");
  extraEl.style.color = "var(--muted)";
  const termEl = document.createElement("span");
  termEl.className = "hud-term";
  left.appendChild(scoreEl);
  left.appendChild(extraEl);
  left.appendChild(termEl);
  const restartBtn = document.createElement("button");
  restartBtn.className = "secondary";
  restartBtn.textContent = "Restart";
  restartBtn.onclick = () => { sfx.click(); launchGame(game); };
  hud.appendChild(left);
  hud.appendChild(restartBtn);
  app.appendChild(hud);

  return {
    update(score, extra, term) {
      scoreEl.textContent = "SCORE " + Math.round(score);
      extraEl.textContent = extra ? "· " + extra : "";
      if (term) {
        termEl.textContent = "· " + term;
        highlightTerm(term);
      }
    },
  };
}

function showFinishCard(game, score, summary, victory, onReplay) {
  recordScore(game.id, score);
  if (victory) sfx.victory(); else sfx.gameOver();
  const existing = app.querySelector(".overlay-card");
  if (existing) existing.remove();
  const card = document.createElement("div");
  card.className = "overlay-card";
  const kicker = document.createElement("div");
  kicker.className = "overlay-kicker";
  kicker.textContent = victory ? "ROUND COMPLETE" : "GAME OVER";
  const num = document.createElement("div");
  num.className = "overlay-score";
  num.textContent = String(Math.round(score));
  const desc = document.createElement("div");
  desc.className = "overlay-desc";
  desc.textContent = summary + " · Best " + (store.highScores[game.id] || Math.round(score));
  const btns = document.createElement("div");
  btns.className = "overlay-btns";
  const replay = document.createElement("button");
  replay.textContent = "Play Again";
  replay.onclick = () => { card.remove(); sfx.jump(); onReplay(); };
  const back = document.createElement("button");
  back.className = "secondary";
  back.textContent = "All Games";
  back.onclick = () => { sfx.click(); renderCatalog(); };
  btns.appendChild(replay);
  btns.appendChild(back);
  card.appendChild(kicker);
  card.appendChild(num);
  card.appendChild(desc);
  card.appendChild(btns);
  app.appendChild(card);
}

function launchGame(game) {
  currentGame = game;
  clearApp();
  homeBtn.style.display = "inline-block";

  if (game.engine === "custom-sandbox" && game.sandboxHtml) {
    const heading = document.createElement("div");
    heading.className = "game-title-lg";
    heading.textContent = game.title;
    app.appendChild(heading);
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.srcdoc = game.sandboxHtml;
    app.appendChild(frame);
    return;
  }

  const hud = createHud(game);
  if (game.engine === "context-quiz") { runQuiz(game, hud); return; }
  if (game.engine === "term-match") { runTermMatch(game, hud); return; }
  if (game.engine === "signal-memory") { runMemory(game, hud); return; }
  if (game.engine === "typing-sprint") { runTyping(game, hud); return; }
  if (game.engine === "word-search") { runWordSearch(game, hud); return; }
  if (game.engine === "margin-drop") { runMarginDrop(game, hud); return; }
  if (game.engine === "grid-break") { runGridBreak(game, hud); return; }
  if (game.engine === "apex-drive") { runApexDrive(game, hud); return; }
  if (game.engine === "maze-chase") { runMazeChase(game, hud); return; }
  if (game.engine === "vector-snake") { runVectorSnake(game, hud); return; }
  if (game.engine === "orbital-invaders") { runOrbitalInvaders(game, hud); return; }
  runFocusDrift(game, hud);
}

function runQuiz(game, hud) {
  const deck = getDeck(game);
  let idx = 0; let score = 0; let streak = 0;
  const box = document.createElement("div"); box.className = "panel-box"; app.appendChild(box);
  const render = () => {
    box.textContent = "";
    const q = deck[idx];
    if (!q) {
      showFinishCard(game, score, streak + " final streak", true, () => launchGame(game));
      return;
    }
    hud.update(score, "Q " + (idx + 1) + "/" + deck.length, q.term);
    const p = document.createElement("div"); p.textContent = q.clue; p.style.fontSize = "13px"; p.style.lineHeight = "1.45";
    box.appendChild(p);
    const choices = [q.term, ...(q.distractors || []).slice(0, 3)].sort(() => Math.random() - 0.5);
    for (const ch of choices) {
      const b = document.createElement("button");
      b.className = "choice-btn";
      b.textContent = ch;
      b.onclick = () => {
        if (ch === q.term) {
          streak++;
          score += 100 * streak;
          b.classList.add("selected");
          sfx.chime();
        } else {
          streak = 0;
          b.classList.add("wrong");
          sfx.hit();
        }
        setTimeout(() => { idx++; render(); }, 380);
      };
      box.appendChild(b);
    }
  };
  render();
}

function runTermMatch(game, hud) {
  const deck = getDeck(game).slice(0, 5);
  const clues = [...deck].sort(() => Math.random() - 0.5);
  let pickedTerm = null; const done = new Set(); let score = 0;
  const box = document.createElement("div"); box.className = "panel-box"; app.appendChild(box);
  const render = () => {
    box.textContent = "";
    hud.update(score, done.size + "/" + deck.length + " PAIRED", pickedTerm || "");
    if (done.size === deck.length) {
      showFinishCard(game, score, "All terms paired", true, () => launchGame(game));
      return;
    }
    for (const item of deck) {
      const b = document.createElement("button");
      b.className = "choice-btn" + (done.has(item.term) ? " matched" : pickedTerm === item.term ? " selected" : "");
      b.textContent = item.term;
      b.onclick = () => { if (!done.has(item.term)) { sfx.click(); pickedTerm = item.term; render(); } };
      box.appendChild(b);
    }
    const sep = document.createElement("div"); sep.className = "keywords"; sep.textContent = "CLUES"; sep.style.marginTop = "10px";
    box.appendChild(sep);
    for (const c of clues) {
      const b = document.createElement("button");
      b.className = "choice-btn" + (done.has(c.term) ? " matched" : "");
      b.textContent = c.clue;
      b.onclick = () => {
        if (!pickedTerm || done.has(c.term)) return;
        if (pickedTerm === c.term) {
          done.add(c.term);
          score += 120;
          highlightTerm(c.term);
          pickedTerm = null;
          sfx.chime();
          render();
        } else {
          score = Math.max(0, score - 20);
          sfx.hit();
          b.classList.add("wrong");
          setTimeout(() => b.classList.remove("wrong"), 350);
        }
      };
      box.appendChild(b);
    }
  };
  render();
}

function runMemory(game, hud) {
  const base = getDeck(game).slice(0, 4);
  const cards = [];
  for (const b of base) {
    cards.push({ id: b.term + "-t", pair: b.term, text: b.term });
    cards.push({ id: b.term + "-c", pair: b.term, text: b.clue.slice(0, 38) });
  }
  cards.sort(() => Math.random() - 0.5);
  let open = []; const matched = new Set(); let moves = 0; let lock = false; let score = 0;
  const grid = document.createElement("div"); grid.className = "mem-grid"; app.appendChild(grid);
  const render = () => {
    hud.update(score, "MOVES " + moves + " · " + matched.size + "/" + base.length);
    grid.textContent = "";
    if (matched.size === base.length) {
      showFinishCard(game, Math.max(100, 900 - moves * 45), moves + " moves", true, () => launchGame(game));
      return;
    }
    cards.forEach((card, i) => {
      const btn = document.createElement("button");
      const isDone = matched.has(card.pair);
      const isOpen = isDone || open.includes(card.id);
      btn.className = "mem-card" + (isDone ? " done" : isOpen ? " open" : "");
      btn.textContent = isOpen ? card.text : String(i + 1).padStart(2, "0");
      btn.onclick = () => {
        if (lock || isOpen) return;
        sfx.click();
        open.push(card.id); render();
        if (open.length === 2) {
          moves++; lock = true;
          const a = cards.find((c) => c.id === open[0]);
          const b = cards.find((c) => c.id === open[1]);
          setTimeout(() => {
            if (a && b && a.pair === b.pair) {
              matched.add(a.pair);
              score += 150;
              highlightTerm(a.pair);
              sfx.chime();
            } else {
              sfx.hit();
            }
            open = []; lock = false; render();
          }, 420);
        }
      };
      grid.appendChild(btn);
    });
  };
  render();
}

function runTyping(game, hud) {
  const pool = (activePage.paragraphs && activePage.paragraphs.length ? activePage.paragraphs : ["Consistent proportion and sharp contrast help readers parse complex articles effortlessly beside SplitPlay."]);
  const text = pool[0].slice(0, 120).trim();
  let start = 0;
  const box = document.createElement("div"); box.className = "panel-box"; app.appendChild(box);
  const prompt = document.createElement("div"); prompt.className = "type-prompt";
  const input = document.createElement("input"); input.className = "type-input"; input.placeholder = "Start typing the passage above…";
  box.appendChild(prompt); box.appendChild(input);

  const renderPrompt = (val) => {
    prompt.textContent = "";
    for (let i = 0; i < text.length; i++) {
      const sp = document.createElement("span");
      sp.textContent = text[i];
      if (i < val.length) sp.className = val[i] === text[i] ? "ok" : "bad";
      prompt.appendChild(sp);
    }
  };
  renderPrompt("");
  if (activePage.keywords[0]) highlightTerm(activePage.keywords[0]);

  input.oninput = () => {
    if (!start) start = Date.now();
    const val = input.value;
    renderPrompt(val);
    let ok = 0;
    for (let i = 0; i < val.length; i++) if (val[i] === text[i]) ok++;
    const acc = val.length ? Math.round((ok / val.length) * 100) : 100;
    const mins = Math.max(1 / 60, (Date.now() - start) / 60000);
    const wpm = Math.round((ok / 5) / mins);
    hud.update(wpm * 10 + acc, wpm + " WPM · " + acc + "%");
    if (val === text) {
      input.disabled = true;
      showFinishCard(game, wpm * 10 + acc, wpm + " WPM at " + acc + "% accuracy", true, () => launchGame(game));
    }
  };
  input.focus();
}

function runWordSearch(game, hud) {
  const words = (activePage.keywords.length ? activePage.keywords : getDeck(game).map((c) => c.term))
    .map((w) => w.toUpperCase().replace(/[^A-Z]/g, ""))
    .filter((w) => w.length >= 4 && w.length <= 7)
    .slice(0, 5);
  const size = 8;
  const grid = Array.from({ length: size }, () => Array.from({ length: size }, () => ""));
  const placed = [];
  words.forEach((word, rowIdx) => {
    const r = (rowIdx * 2) % size;
    const c = Math.floor(Math.random() * Math.max(1, size - word.length));
    let canPlace = true;
    for (let i = 0; i < word.length; i++) if (grid[r][c + i] && grid[r][c + i] !== word[i]) canPlace = false;
    if (!canPlace) return;
    for (let i = 0; i < word.length; i++) grid[r][c + i] = word[i];
    placed.push({ word });
  });
  const alpha = "ABCDEFGHILMNOPRSTUVY";
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) if (!grid[r][c]) grid[r][c] = alpha[Math.floor(Math.random() * alpha.length)];
  }
  let anchor = null; const found = new Set(); const foundCells = new Set(); let score = 0;
  const el = document.createElement("div"); el.className = "ws-grid"; app.appendChild(el);
  const list = document.createElement("div"); list.className = "ws-words"; app.appendChild(list);
  const render = () => {
    hud.update(score, found.size + "/" + placed.length + " FOUND");
    el.textContent = "";
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const key = r + "-" + c;
        const b = document.createElement("button");
        b.className = "ws-cell" + (anchor === key ? " anchor" : foundCells.has(key) ? " found" : "");
        b.textContent = grid[r][c];
        b.onclick = () => {
          if (!anchor) { sfx.click(); anchor = key; render(); return; }
          const [r1, c1] = anchor.split("-").map(Number);
          anchor = null;
          if (r1 === r) {
            const minC = Math.min(c1, c); const maxC = Math.max(c1, c);
            let s = ""; const ks = [];
            for (let cc = minC; cc <= maxC; cc++) { s += grid[r][cc]; ks.push(r + "-" + cc); }
            const rev = s.split("").reverse().join("");
            const hit = placed.find((p) => !found.has(p.word) && (p.word === s || p.word === rev));
            if (hit) {
              found.add(hit.word);
              ks.forEach((k) => foundCells.add(k));
              score += 150;
              hud.update(score, found.size + "/" + placed.length + " FOUND", hit.word);
              sfx.chime();
              if (found.size === placed.length) {
                showFinishCard(game, score, "All words found", true, () => launchGame(game));
                return;
              }
            }
          }
          render();
        };
        el.appendChild(b);
      }
    }
    list.textContent = "";
    for (const p of placed) {
      const sp = document.createElement("span");
      sp.textContent = p.word;
      if (found.has(p.word)) sp.className = "done";
      list.appendChild(sp);
    }
  };
  render();
}

function addControlsNote(text) {
  const p = document.createElement("div");
  p.className = "game-controls";
  p.textContent = text;
  app.appendChild(p);
}

function runMarginDrop(game, hud) {
  const canvas = document.createElement("canvas");
  canvas.className = "playing";
  canvas.width = 300; canvas.height = 380; app.appendChild(canvas);
  addControlsNote("Move mouse to aim · Click to drop sphere");
  const ctx = canvas.getContext("2d");
  const kws = activePage.keywords.length ? activePage.keywords : ["Signal"];
  const pegs = [];
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const hot = (r + c) % 4 === 0;
      pegs.push({ x: 35 + c * 46 + (r % 2) * 18, y: 74 + r * 44, hot, term: kws[(r * 6 + c) % kws.length] });
    }
  }
  const balls = []; let aimX = 150; let score = 0; let left = 10; let ended = false;
  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    aimX = Math.max(20, Math.min(280, ((e.clientX - r.left) / r.width) * 300));
  });
  canvas.addEventListener("click", () => {
    if (left <= 0 || ended) return;
    left--; sfx.jump();
    balls.push({ x: aimX, y: 24, vx: (Math.random() - 0.5) * 0.9, vy: 0 });
  });
  const loop = () => {
    if (!document.body.contains(canvas)) return;
    const pal = getPalette();
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, 300, 380);
    if (left > 0) {
      ctx.fillStyle = pal.ink; ctx.beginPath(); ctx.arc(aimX, 24, 5, 0, Math.PI * 2); ctx.fill();
    }
    for (const p of pegs) {
      ctx.fillStyle = p.hot ? pal.signal : pal.ink;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.hot ? 5 : 3, 0, Math.PI * 2); ctx.fill();
    }
    let termHit = "";
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i]; b.vy += 0.16; b.x += b.vx; b.y += b.vy;
      if (b.x < 8 || b.x > 292) b.vx *= -0.8;
      for (const p of pegs) {
        const dx = b.x - p.x; const dy = b.y - p.y; const d = Math.hypot(dx, dy);
        if (d < 10 && d > 0) {
          b.vx = (dx / d) * 2.2; b.vy = (dy / d) * 2.0;
          score += p.hot ? 30 : 5;
          if (p.hot) { termHit = p.term; sfx.chime(); } else sfx.click();
        }
      }
      ctx.fillStyle = pal.ink; ctx.beginPath(); ctx.arc(b.x, b.y, 5, 0, Math.PI * 2); ctx.fill();
      if (b.y > 388) balls.splice(i, 1);
    }
    hud.update(score, "BALLS " + left, termHit);
    if (!ended && left === 0 && balls.length === 0) {
      ended = true;
      canvas.className = "";
      showFinishCard(game, score, "10 spheres dropped", true, () => launchGame(game));
      return;
    }
    activeRaf = requestAnimationFrame(loop);
  };
  loop();
}

function runGridBreak(game, hud) {
  const canvas = document.createElement("canvas");
  canvas.className = "playing";
  canvas.width = 300; canvas.height = 380; app.appendChild(canvas);
  addControlsNote("Move mouse to steer paddle");
  const ctx = canvas.getContext("2d");
  const kws = activePage.keywords.length ? activePage.keywords : ["Grid"];
  const bricks = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 6; c++) {
      bricks.push({
        x: 12 + c * 46, y: 34 + r * 20, w: 42, h: 14,
        hot: (r === 1 && c % 2 === 0), alive: true,
        term: kws[(r * 6 + c) % kws.length],
      });
    }
  }
  let px = 150; let bx = 150; let by = 220; let vx = 2.2; let vy = -2.6;
  let score = 0; let lives = 3; let ended = false;
  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    px = Math.max(28, Math.min(272, ((e.clientX - r.left) / r.width) * 300));
  });
  const loop = () => {
    if (!document.body.contains(canvas)) return;
    const pal = getPalette();
    bx += vx; by += vy;
    if (bx < 6 || bx > 294) { vx *= -1; sfx.click(); }
    if (by < 6) { vy *= -1; sfx.click(); }
    if (by > 342 && by < 356 && Math.abs(bx - px) < 32) {
      vy = -Math.abs(vy); vx += (bx - px) * 0.04; sfx.jump();
    }
    if (by > 390) {
      lives--; sfx.hit();
      if (lives <= 0) {
        ended = true; canvas.className = "";
        showFinishCard(game, score, "Paddle breached", false, () => launchGame(game));
        return;
      }
      bx = 150; by = 220; vy = -2.6;
    }
    let termHit = "";
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, 300, 380);
    let left = 0;
    for (const br of bricks) {
      if (!br.alive) continue;
      if (bx > br.x && bx < br.x + br.w && by > br.y && by < br.y + br.h) {
        br.alive = false; vy *= -1; score += br.hot ? 45 : 15;
        if (br.hot) { termHit = br.term; sfx.chime(); } else sfx.click();
        continue;
      }
      left++;
      ctx.fillStyle = br.hot ? pal.signal : pal.ink;
      ctx.fillRect(br.x, br.y, br.w, br.h);
    }
    ctx.fillStyle = pal.ink; ctx.fillRect(px - 28, 348, 56, 8);
    ctx.beginPath(); ctx.arc(bx, by, 5, 0, Math.PI * 2); ctx.fill();
    hud.update(score, "LIVES " + lives + " · LEFT " + left, termHit);
    if (!ended && left === 0) {
      ended = true; canvas.className = "";
      showFinishCard(game, score, "Matrix cleared", true, () => launchGame(game));
      return;
    }
    activeRaf = requestAnimationFrame(loop);
  };
  loop();
}

function runFocusDrift(game, hud) {
  const canvas = document.createElement("canvas");
  canvas.className = "playing";
  canvas.width = 300; canvas.height = 380; app.appendChild(canvas);
  addControlsNote("Move mouse · Catch red page nodes");
  const ctx = canvas.getContext("2d");
  const kws = activePage.keywords.length ? activePage.keywords : ["Focus"];
  let px = 150; let score = 0; let speed = 1; let nodes = 0; const items = [];
  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    px = Math.max(16, Math.min(284, ((e.clientX - r.left) / r.width) * 300));
  });
  const loop = () => {
    if (!document.body.contains(canvas)) return;
    const pal = getPalette();
    speed = Math.min(2.2, speed + 0.0005);
    if (Math.random() < 0.045) {
      items.push({
        x: 20 + Math.random() * 260, y: -12,
        vy: (2.3 + Math.random() * 1.2) * speed,
        good: Math.random() < 0.42,
        term: kws[Math.floor(Math.random() * kws.length)],
      });
    }
    let termHit = "";
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, 300, 380);
    ctx.fillStyle = pal.ink; ctx.fillRect(px - 22, 348, 44, 10);
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]; it.y += it.vy;
      ctx.fillStyle = it.good ? pal.signal : pal.ink;
      ctx.fillRect(it.x - 9, it.y - 9, 18, 18);
      if (it.y > 338 && it.y < 362 && Math.abs(it.x - px) < 28) {
        if (it.good) {
          score += 20; nodes++; termHit = it.term; sfx.chime();
          items.splice(i, 1);
        } else {
          canvas.className = "";
          showFinishCard(game, score, nodes + " nodes collected", false, () => launchGame(game));
          return;
        }
      } else if (it.y > 400) items.splice(i, 1);
    }
    hud.update(score, "NODES " + nodes + " · " + speed.toFixed(1) + "×", termHit);
    activeRaf = requestAnimationFrame(loop);
  };
  loop();
}

function runApexDrive(game, hud) {
  const canvas = document.createElement("canvas");
  canvas.className = "playing";
  canvas.width = 300; canvas.height = 380; app.appendChild(canvas);
  addControlsNote("Mouse or A/D steer · Hit red gates");
  const ctx = canvas.getContext("2d");
  const kws = activePage.keywords.length ? activePage.keywords : ["Speed"];
  const roadLeft = 42; const roadW = 216; const laneW = roadW / 4;
  let px = 150; let scroll = 0; let score = 0; let speed = 4.2; let dist = 0;
  const cars = []; let spawnTick = 0;
  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    px = Math.max(roadLeft + 14, Math.min(roadLeft + roadW - 14, ((e.clientX - r.left) / r.width) * 300));
  });
  const onKey = (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") px = Math.max(roadLeft + 14, px - 24);
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") px = Math.min(roadLeft + roadW - 14, px + 24);
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") speed = Math.min(8.2, speed + 0.35);
    if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") speed = Math.max(3.2, speed - 0.35);
  };
  window.addEventListener("keydown", onKey);
  activeCleanup = () => window.removeEventListener("keydown", onKey);
  const loop = () => {
    if (!document.body.contains(canvas)) return;
    const pal = getPalette();
    scroll = (scroll + speed) % 36;
    speed = Math.min(8.0, speed + 0.0012);
    score += 0.2;
    dist += speed * 0.14;
    spawnTick++;
    if (spawnTick > 26) {
      spawnTick = 0;
      const lane = Math.floor(Math.random() * 4);
      cars.push({
        x: roadLeft + lane * laneW + laneW / 2, y: -36,
        good: Math.random() < 0.28,
        term: kws[Math.floor(Math.random() * kws.length)],
      });
    }
    let termHit = "";
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, 300, 380);
    ctx.fillStyle = pal.rule; ctx.fillRect(roadLeft, 0, roadW, 380);
    ctx.fillStyle = pal.ink; ctx.fillRect(roadLeft - 3, 0, 3, 380); ctx.fillRect(roadLeft + roadW, 0, 3, 380);
    ctx.fillStyle = pal.bg;
    for (let l = 1; l < 4; l++) {
      for (let y = scroll - 36; y < 380; y += 36) ctx.fillRect(roadLeft + l * laneW - 1, y, 2, 18);
    }
    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i]; c.y += speed * (c.good ? 0.92 : 0.72);
      if (c.good) { ctx.fillStyle = pal.signal; ctx.fillRect(c.x - 16, c.y - 6, 32, 12); }
      else { ctx.fillStyle = pal.ink; ctx.fillRect(c.x - 11, c.y - 18, 22, 36); }
      if (Math.abs(c.x - px) < (c.good ? 24 : 20) && Math.abs(c.y - 324) < (c.good ? 18 : 28)) {
        if (c.good) { score += 50; termHit = c.term; sfx.chime(); cars.splice(i, 1); }
        else {
          canvas.className = "";
          showFinishCard(game, score, Math.round(dist) + "m driven", false, () => launchGame(game));
          return;
        }
      } else if (c.y > 410) cars.splice(i, 1);
    }
    ctx.fillStyle = pal.ink; ctx.fillRect(px - 11, 308, 22, 34);
    ctx.fillStyle = pal.signal; ctx.fillRect(px - 5, 334, 10, 4);
    hud.update(score, Math.round(speed * 34) + " KM/H · " + Math.round(dist) + "M", termHit);
    activeRaf = requestAnimationFrame(loop);
  };
  loop();
}

function runMazeChase(game, hud) {
  const canvas = document.createElement("canvas");
  canvas.className = "playing";
  canvas.width = 300; canvas.height = 300; app.appendChild(canvas);
  addControlsNote("Arrow / WASD · Red Power Nodes invert ghosts");
  const ctx = canvas.getContext("2d");
  const kws = activePage.keywords.length ? activePage.keywords : ["Maze"];
  const TPL = [
    "###############",
    "#o.....#.....o#",
    "#.##.#.#.#.##.#",
    "#.............#",
    "#.##.#.###.#.##",
    "#......#......#",
    "####.#   #.####",
    "     # # #     ",
    "####.#   #.####",
    "#......#......#",
    "#.##.#.###.#.##",
    "#o...#...#...o#",
    "#.##.###.###.##",
    "#.............#",
    "###############"
  ];
  const cell = 20;
  const grid = TPL.map((r) => r.split(""));
  let px = 7; let py = 13; let dir = [1, 0]; let nextDir = [1, 0];
  const ghosts = [{ x: 6, y: 7, dx: 1, dy: 0 }, { x: 8, y: 7, dx: -1, dy: 0 }];
  let score = 0; let power = 0; let lives = 2; let tick = 0;
  const canWalk = (x, y) => {
    if (y === 7 && (x < 0 || x >= 15)) return true;
    return y >= 0 && y < 15 && x >= 0 && x < 15 && grid[y][x] !== "#";
  };
  const onKey = (e) => {
    if (e.key === "ArrowLeft" || e.key === "a") nextDir = [-1, 0];
    if (e.key === "ArrowRight" || e.key === "d") nextDir = [1, 0];
    if (e.key === "ArrowUp" || e.key === "w") nextDir = [0, -1];
    if (e.key === "ArrowDown" || e.key === "s") nextDir = [0, 1];
  };
  window.addEventListener("keydown", onKey);
  activeCleanup = () => window.removeEventListener("keydown", onKey);
  const loop = () => {
    if (!document.body.contains(canvas)) return;
    const pal = getPalette();
    tick++;
    let termHit = "";
    if (tick % 10 === 0) {
      if (canWalk(px + nextDir[0], py + nextDir[1])) dir = nextDir;
      if (canWalk(px + dir[0], py + dir[1])) {
        px += dir[0]; py += dir[1];
        if (px < 0) px = 14; if (px > 14) px = 0;
      }
      const ch = grid[py][px];
      if (ch === ".") { grid[py][px] = " "; score += 10; sfx.click(); }
      if (ch === "o") {
        grid[py][px] = " "; score += 50; power = 35;
        termHit = kws[Math.floor(Math.random() * kws.length)];
        sfx.chime();
      }
      if (power > 0) power--;
      for (const g of ghosts) {
        const opts = [[1,0],[-1,0],[0,1],[0,-1]].filter(([dx,dy]) => canWalk(g.x+dx, g.y+dy));
        const keep = opts.find(([dx,dy]) => dx === g.dx && dy === g.dy);
        const pick = (keep && Math.random() < 0.65) ? keep : opts[Math.floor(Math.random() * opts.length)] || [0,0];
        g.dx = pick[0]; g.dy = pick[1]; g.x += g.dx; g.y += g.dy;
        if (g.x < 0) g.x = 14; if (g.x > 14) g.x = 0;
        if (g.x === px && g.y === py) {
          if (power > 0) { score += 100; g.x = 7; g.y = 7; sfx.chime(); }
          else {
            lives--; sfx.hit();
            if (lives <= 0) {
              canvas.className = "";
              showFinishCard(game, score, "Caught in the maze", false, () => launchGame(game));
              return;
            }
            px = 7; py = 13;
          }
        }
      }
    }
    let dots = 0;
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, 300, 300);
    for (let y = 0; y < 15; y++) {
      for (let x = 0; x < 15; x++) {
        const ch = grid[y][x];
        if (ch === "#") { ctx.fillStyle = pal.ink; ctx.fillRect(x * cell, y * cell, cell, cell); }
        else if (ch === ".") { dots++; ctx.fillStyle = pal.ink; ctx.beginPath(); ctx.arc(x * cell + 10, y * cell + 10, 2.2, 0, Math.PI * 2); ctx.fill(); }
        else if (ch === "o") { dots++; ctx.fillStyle = pal.signal; ctx.beginPath(); ctx.arc(x * cell + 10, y * cell + 10, 5, 0, Math.PI * 2); ctx.fill(); }
      }
    }
    ctx.fillStyle = pal.ink;
    ctx.beginPath(); ctx.arc(px * cell + 10, py * cell + 10, 7, 0.35, Math.PI * 2 - 0.35); ctx.lineTo(px * cell + 10, py * cell + 10); ctx.fill();
    for (const g of ghosts) {
      ctx.fillStyle = power > 0 ? pal.muted : pal.signal;
      ctx.fillRect(g.x * cell + 3, g.y * cell + 3, 14, 14);
    }
    hud.update(score, "DOTS " + dots + " · LIVES " + lives, termHit);
    if (dots === 0) {
      canvas.className = "";
      showFinishCard(game, score, "Maze cleared", true, () => launchGame(game));
      return;
    }
    activeRaf = requestAnimationFrame(loop);
  };
  loop();
}

function runVectorSnake(game, hud) {
  const canvas = document.createElement("canvas");
  canvas.className = "playing";
  canvas.width = 300; canvas.height = 300; app.appendChild(canvas);
  addControlsNote("Arrow / WASD · Red nodes grow tail");
  const ctx = canvas.getContext("2d");
  const kws = activePage.keywords.length ? activePage.keywords : ["Vector"];
  const size = 15; const cell = 20;
  let snake = [{ x: 7, y: 7 }, { x: 6, y: 7 }];
  let dir = [1, 0]; let nextDir = [1, 0];
  let food = { x: 11, y: 7, term: kws[0] };
  let score = 0; let tick = 0; let streak = 0;
  const placeFood = () => {
    food = {
      x: Math.floor(Math.random() * size),
      y: Math.floor(Math.random() * size),
      term: kws[Math.floor(Math.random() * kws.length)],
    };
  };
  const onKey = (e) => {
    if ((e.key === "ArrowLeft" || e.key === "a") && dir[0] !== 1) nextDir = [-1, 0];
    if ((e.key === "ArrowRight" || e.key === "d") && dir[0] !== -1) nextDir = [1, 0];
    if ((e.key === "ArrowUp" || e.key === "w") && dir[1] !== 1) nextDir = [0, -1];
    if ((e.key === "ArrowDown" || e.key === "s") && dir[1] !== -1) nextDir = [0, 1];
  };
  window.addEventListener("keydown", onKey);
  activeCleanup = () => window.removeEventListener("keydown", onKey);
  const loop = () => {
    if (!document.body.contains(canvas)) return;
    const pal = getPalette();
    tick++;
    let termHit = "";
    const step = Math.max(4, 7 - Math.floor(streak / 4));
    if (tick % step === 0) {
      dir = nextDir;
      const head = { x: snake[0].x + dir[0], y: snake[0].y + dir[1] };
      if (head.x < 0 || head.x >= size || head.y < 0 || head.y >= size || snake.some((s) => s.x === head.x && s.y === head.y)) {
        canvas.className = "";
        showFinishCard(game, score, "Length " + snake.length, false, () => launchGame(game));
        return;
      }
      snake.unshift(head);
      if (head.x === food.x && head.y === food.y) {
        streak++; score += 25 * Math.min(4, 1 + Math.floor(streak / 3));
        termHit = food.term; sfx.chime(); placeFood();
      } else snake.pop();
    }
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, 300, 300);
    ctx.strokeStyle = pal.rule;
    for (let i = 0; i <= size; i++) {
      ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, 300); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(300, i * cell); ctx.stroke();
    }
    ctx.fillStyle = pal.signal; ctx.fillRect(food.x * cell + 3, food.y * cell + 3, 14, 14);
    snake.forEach((s, idx) => {
      ctx.fillStyle = pal.ink;
      ctx.fillRect(s.x * cell + (idx === 0 ? 1 : 2), s.y * cell + (idx === 0 ? 1 : 2), idx === 0 ? 18 : 16, idx === 0 ? 18 : 16);
    });
    hud.update(score, "LEN " + snake.length + " · STREAK " + streak, termHit);
    activeRaf = requestAnimationFrame(loop);
  };
  loop();
}

function runOrbitalInvaders(game, hud) {
  const canvas = document.createElement("canvas");
  canvas.className = "playing";
  canvas.width = 300; canvas.height = 380; app.appendChild(canvas);
  addControlsNote("Mouse aim · Click or Space to fire");
  const ctx = canvas.getContext("2d");
  const kws = activePage.keywords.length ? activePage.keywords : ["Orbit"];
  let px = 150; let score = 0; let dir = 1; let wave = 1; let lives = 3;
  let enemies = []; let bullets = [];
  const spawn = () => {
    enemies = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 6; c++) {
        enemies.push({
          x: 34 + c * 40, y: 36 + r * 28, alive: true,
          hot: (r + c) % 4 === 0,
          term: kws[(r * 6 + c) % kws.length],
        });
      }
    }
  };
  spawn();
  const fire = () => { sfx.jump(); bullets.push({ x: px, y: 340, vy: -5.4, player: true }); };
  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    px = Math.max(18, Math.min(282, ((e.clientX - r.left) / r.width) * 300));
  });
  canvas.addEventListener("click", fire);
  const onKey = (e) => {
    if (e.key === "ArrowLeft" || e.key === "a") px = Math.max(18, px - 18);
    if (e.key === "ArrowRight" || e.key === "d") px = Math.min(282, px + 18);
    if (e.key === " ") { e.preventDefault(); fire(); }
  };
  window.addEventListener("keydown", onKey);
  activeCleanup = () => window.removeEventListener("keydown", onKey);
  const loop = () => {
    if (!document.body.contains(canvas)) return;
    const pal = getPalette();
    let edge = false; let termHit = "";
    const aliveList = enemies.filter((e) => e.alive);
    for (const en of aliveList) {
      en.x += dir * (0.75 + wave * 0.22);
      if (en.x < 16 || en.x > 260) edge = true;
      if (en.y > 322) {
        canvas.className = "";
        showFinishCard(game, score, "Perimeter breached · Wave " + wave, false, () => launchGame(game));
        return;
      }
    }
    if (edge) { dir *= -1; enemies.forEach((en) => { en.y += 14; }); }
    if (aliveList.length && Math.random() < 0.012 + wave * 0.004) {
      const shooter = aliveList[Math.floor(Math.random() * aliveList.length)];
      bullets.push({ x: shooter.x + 13, y: shooter.y + 14, vy: 3.2 + wave * 0.2, player: false });
    }
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i]; b.y += b.vy;
      if (b.player) {
        let hit = false;
        for (const en of enemies) {
          if (en.alive && b.x > en.x && b.x < en.x + 26 && b.y > en.y && b.y < en.y + 14) {
            en.alive = false; score += en.hot ? 45 : 15;
            if (en.hot) { termHit = en.term; sfx.chime(); } else sfx.click();
            hit = true; break;
          }
        }
        if (hit || b.y < 0) bullets.splice(i, 1);
      } else {
        if (b.y > 342 && b.y < 362 && Math.abs(b.x - px) < 18) {
          bullets.splice(i, 1); lives--; sfx.hit();
          if (lives <= 0) {
            canvas.className = "";
            showFinishCard(game, score, "Ship destroyed · Wave " + wave, false, () => launchGame(game));
            return;
          }
        } else if (b.y > 390) bullets.splice(i, 1);
      }
    }
    if (enemies.every((en) => !en.alive)) { wave++; sfx.victory(); spawn(); }
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, 300, 380);
    for (const en of enemies) {
      if (!en.alive) continue;
      ctx.fillStyle = en.hot ? pal.signal : pal.ink;
      ctx.fillRect(en.x, en.y, 26, 14);
    }
    for (const b of bullets) {
      ctx.fillStyle = b.player ? pal.signal : pal.ink;
      ctx.fillRect(b.x - 2, b.y - 6, 4, 10);
    }
    ctx.fillStyle = pal.ink; ctx.fillRect(px - 16, 348, 32, 10);
    hud.update(score, "WAVE " + wave + " · LIVES " + lives, termHit);
    activeRaf = requestAnimationFrame(loop);
  };
  loop();
}

// ── Live push listeners from service worker ────────────────────────────────────
if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "ACTIVE_TAB_UPDATED" && !currentGame) syncActiveTab();
    if (msg?.type === "PENDING_SELECTION_READY") {
      syncActiveTab().then?.(() => { if (!currentGame) renderCatalog(); });
    }
  });
}

themeBtn.onclick = () => { sfx.click(); applyTheme(store.theme === "dark" ? "light" : "dark"); };
soundBtn.onclick = () => applyMute(!store.muted);
homeBtn.onclick = () => { sfx.click(); renderCatalog(); };
refreshBtn.onclick = () => { sfx.click(); syncActiveTab(); };

(async () => {
  await loadStore();
  applyTheme(store.theme);
  applyMute(store.muted);
  renderTimer();
  renderCatalog();
  syncActiveTab();
})();
`;

  const readme = `# SplitPlay Chrome Extension v3.0 (Manifest V3)

A real, unpacked-ready browser extension for **Chrome, Edge, Brave, and Arc** (Chromium 114+).
Includes **${games.length} playable games** (default theme: **${initialTheme === "dark" ? "Black" : "Light"}**), crisp PNG icons, live webpage highlighting, right-click selection launch, Web Audio retro SFX, a focus timer, persistent high scores, and custom game JSON import.

## Install in 3 Steps
1. Unzip \`splitplay-chrome-extension.zip\` to a permanent folder.
2. Open \`chrome://extensions\` (or \`edge://extensions\` / \`brave://extensions\`) and enable **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.

## How to Use
- Click the **SplitPlay** toolbar icon — or press **Alt+Shift+S** — to open the split-screen side panel beside any live tab.
- Select text on any webpage, right-click, and choose **Play SplitPlay with selection** to build games from that exact passage.
- While playing, matched terms automatically scroll and highlight on the open webpage beside you.
- Click **Import JSON** in the side panel footer to add custom \`.splitplay.json\` games exported from SplitPlay Creator Studio.

## Included Engines
- Margin Drop (Physics pegboard)
- Focus Drift (Lane dodge runner)
- Grid Break (Brick breaker)
- Apex Drive (Four-lane highway racer)
- Pac-Man (Classic pellet labyrinth)
- Vector Snake (Grid growth classic)
- Orbital Invaders (Wave formation defense)
- Term Match (Concept association)
- Context Quiz (Multiple-choice recall)
- Signal Memory (Pair-flip board)
- Typing Sprint (Live WPM passage typer)
- Word Search (Hidden term matrix)
- Custom HTML/JS Sandbox (isolated iframe)

## Privacy & Security
- Zero embedded API keys or external analytics.
- All page reading, highlighting, and high scores stay strictly on your device.
`;

  const files: ExtensionFilePreview[] = [
    { name: "manifest.json", role: "MV3 v3.0 permissions, icons & shortcut", content: manifest },
    { name: "background.js", role: "Service worker, menus, tab sync & routing", content: backgroundJs },
    { name: "content.js", role: "Live webpage reader & term highlighter", content: contentJs },
    { name: "sidepanel.html", role: "Side panel shell & focus timer bar", content: sidepanelHtml },
    { name: "sidepanel.css", role: "Black/Light monochrome styling + cursor hiding", content: sidepanelCss },
    { name: "sidepanel.js", role: "All 12 full engines, SFX & local persistence", content: sidepanelJs },
    { name: "README.md", role: "Chrome, Edge, Brave & Arc install guide", content: readme },
  ];

  for (const size of EXTENSION_ICON_SIZES) {
    files.push({
      name: `icons/icon${size}.png`,
      role: `${size}×${size} PNG toolbar & store icon`,
      content: `Binary PNG (${size}×${size} px) — generated automatically when downloading the ZIP.`,
      isBinary: true,
    });
  }

  return files;
}

export async function downloadExtensionZip(
  games: GameRecord[],
  initialTheme: "light" | "dark" = "dark"
): Promise<void> {
  const zip = new JSZip();
  const files = buildExtensionFiles(games, initialTheme);
  for (const f of files) {
    if (f.isBinary) continue;
    zip.file(f.name, f.content);
  }
  const iconBlobs = await generateExtensionIconBlobs();
  for (const size of EXTENSION_ICON_SIZES) {
    const blob = iconBlobs[size];
    if (blob) zip.file(`icons/icon${size}.png`, blob);
  }
  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "splitplay-chrome-extension.zip";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
