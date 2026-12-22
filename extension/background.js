const MENU_ID = "splitplay-selection";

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
