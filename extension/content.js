(() => {
  if (window.__splitplayContentReady) return;
  window.__splitplayContentReady = true;

  const MARK_ATTR = "data-splitplay-mark";
  const STYLE_ID = "splitplay-highlight-style";

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      mark[${MARK_ATTR}] {
        background: #d92626 !important;
        color: #ffffff !important;
        padding: 1px 4px !important;
        border-radius: 0 !important;
        outline: 2px solid #0a0a0a !important;
        box-shadow: 0 0 0 4px rgba(217, 38, 38, 0.22) !important;
        transition: outline-color 180ms ease;
      }
    `;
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
