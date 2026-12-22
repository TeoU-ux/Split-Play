import "dotenv/config";
import express from "express";
import dns from "node:dns/promises";
import net from "node:net";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error(
      "GEMINI_API_KEY is not configured. Add your key in Settings > Secrets."
    ) as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const av = a[i];
    const bv = b[i];
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

function averageNormalizedVectors(vectors: number[][]): number[] {
  const valid = vectors.filter((v) => v.length > 0);
  if (valid.length === 0) return [];
  const dim = valid[0].length;
  const out = new Array<number>(dim).fill(0);
  for (const vec of valid) {
    const norm = Math.sqrt(vec.reduce((s, x) => s + x * x, 0)) || 1;
    for (let i = 0; i < dim && i < vec.length; i++) {
      out[i] += vec[i] / norm;
    }
  }
  const outNorm = Math.sqrt(out.reduce((s, x) => s + x * x, 0)) || 1;
  for (let i = 0; i < dim; i++) {
    out[i] /= outNorm;
  }
  return out;
}

function isPrivateIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) {
      return true;
    }
    if (lower.startsWith("::ffff:")) {
      return isPrivateIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw Object.assign(new Error("Invalid URL format."), { statusCode: 400 });
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw Object.assign(new Error("Only http and https URLs are supported."), {
      statusCode: 400,
    });
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw Object.assign(new Error("Private or local addresses are not allowed."), {
      statusCode: 400,
    });
  }
  if (net.isIP(hostname) !== 0) {
    if (isPrivateIp(hostname)) {
      throw Object.assign(new Error("Private IP addresses are not allowed."), {
        statusCode: 400,
      });
    }
    return parsed;
  }
  const records = await dns.lookup(hostname, { all: true });
  if (!records.length || records.some((r) => isPrivateIp(r.address))) {
    throw Object.assign(new Error("Host resolves to a restricted network address."), {
      statusCode: 400,
    });
  }
  return parsed;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code < 1114111
        ? String.fromCodePoint(code)
        : " ";
    })
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, " "));
}

function extractKeywords(text: string, maxCount = 12): string[] {
  const stopWords = new Set([
    "about", "above", "after", "again", "against", "their", "there", "these",
    "those", "through", "under", "until", "where", "which", "while", "with",
    "within", "without", "would", "could", "should", "being", "between", "because",
    "before", "below", "first", "other", "since", "still", "study", "system",
    "using", "value", "values", "years", "across", "almost", "always", "among",
    "around", "become", "behind", "beyond", "cannot", "common", "during", "every",
    "found", "given", "great", "however", "important", "include", "including",
    "known", "large", "later", "level", "makes", "making", "might", "modern",
    "more", "most", "much", "often", "people", "place", "point", "possible",
    "rather", "really", "several", "shows", "simple", "small", "something",
    "state", "states", "terms", "their", "thing", "things", "think", "though",
    "three", "today", "together", "toward", "types", "understand", "usually",
    "various", "water", "world", "years", "from", "have", "that", "this", "they",
    "what", "when", "will", "your", "into", "more", "some", "such", "than",
    "then", "them", "been", "also", "only", "over", "each", "many", "very",
  ]);
  const counts = new Map<string, number>();
  const words = text.toLowerCase().match(/[a-z][a-z0-9-]{4,22}/g) ?? [];
  for (const w of words) {
    if (stopWords.has(w)) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxCount)
    .map(([word]) => word.charAt(0).toUpperCase() + word.slice(1));
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const anyErr = err as { status?: number; statusCode?: number; message?: string };
  const rawMessage = anyErr?.message || "Unexpected Gemini API error.";
  const status = anyErr?.statusCode || anyErr?.status || 500;
  if (
    rawMessage.includes("API_KEY_INVALID") ||
    rawMessage.includes("PERMISSION_DENIED") ||
    status === 403
  ) {
    return {
      status: 403,
      message:
        "Gemini API key rejected or missing permissions. Check Settings > Secrets.",
    };
  }
  if (rawMessage.includes("RESOURCE_EXHAUSTED") || status === 429) {
    return {
      status: 429,
      message:
        "Gemini API quota reached. Retry shortly or check billing in Settings > Secrets.",
    };
  }
  if (status >= 400 && status < 500) {
    return { status, message: rawMessage };
  }
  return { status: 500, message: rawMessage };
}

const ALLOWED_MEDIA_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/ogg",
  "audio/mp4",
]);

function mapApiError(err: unknown): { status: number; message: string } {
  const anyErr = err as { statusCode?: number; message?: string };
  return {
    status: anyErr?.statusCode ?? 500,
    message: anyErr?.message ?? "Request failed.",
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "8mb" }));

  // Semantic & multimodal similarity ranking via gemini-embedding-2
  app.post("/api/embed/rank", async (req, res) => {
    try {
      const { queryText, media, candidates } = req.body as {
        queryText?: unknown;
        media?: { mimeType?: unknown; data?: unknown };
        candidates?: unknown;
      };

      const cleanQuery =
        typeof queryText === "string" ? queryText.trim().slice(0, 2400) : "";

      const hasMedia =
        media &&
        typeof media === "object" &&
        typeof media.mimeType === "string" &&
        typeof media.data === "string" &&
        media.data.length > 0;

      if (!cleanQuery && !hasMedia) {
        return res.status(400).json({
          error: "Provide queryText or a valid media attachment to match.",
        });
      }

      if (hasMedia) {
        const mimeType = (media!.mimeType as string).toLowerCase();
        const data = media!.data as string;
        if (!ALLOWED_MEDIA_MIMES.has(mimeType)) {
          return res.status(400).json({
            error: "Unsupported media MIME type. Use PNG, JPEG, WebP, GIF, MP3, or WAV.",
          });
        }
        if (data.length > 5_600_000) {
          return res.status(400).json({
            error: "Media attachment is too large (max ~4MB).",
          });
        }
      }

      if (!Array.isArray(candidates) || candidates.length === 0) {
        return res.status(400).json({ error: "Provide at least one candidate item." });
      }

      const validCandidates = candidates
        .slice(0, 48)
        .filter(
          (c): c is { id: string; text: string } =>
            !!c &&
            typeof c === "object" &&
            typeof (c as { id?: unknown }).id === "string" &&
            typeof (c as { text?: unknown }).text === "string" &&
            (c as { text: string }).text.trim().length > 0
        )
        .map((c) => ({
          id: c.id.slice(0, 120),
          text: c.text.trim().slice(0, 1200),
        }));

      if (validCandidates.length === 0) {
        return res.status(400).json({ error: "No valid candidate texts found." });
      }

      const ai = getGeminiClient();
      const contents: Array<
        string | { inlineData: { data: string; mimeType: string } }
      > = [];

      let queryCount = 0;
      if (cleanQuery) {
        contents.push(cleanQuery);
        queryCount++;
      }
      if (hasMedia) {
        contents.push({
          inlineData: {
            data: media!.data as string,
            mimeType: (media!.mimeType as string).toLowerCase(),
          },
        });
        queryCount++;
      }
      for (const cand of validCandidates) {
        contents.push(cand.text);
      }

      const result = await ai.models.embedContent({
        model: "gemini-embedding-2",
        contents,
      });

      const embeddings = result.embeddings ?? [];
      const queryVectors = embeddings
        .slice(0, queryCount)
        .map((e) => e.values ?? [])
        .filter((v) => v.length > 0);
      const queryVector = averageNormalizedVectors(queryVectors);

      const scores =
        queryVector.length === 0
          ? []
          : validCandidates
              .map((cand, idx) => {
                const candVec = embeddings[queryCount + idx]?.values ?? [];
                if (candVec.length === 0) return null;
                const rawScore = cosineSimilarity(queryVector, candVec);
                return {
                  id: cand.id,
                  score: Math.round(rawScore * 10000) / 10000,
                };
              })
              .filter((item): item is { id: string; score: number } => item !== null)
              .sort((a, b) => b.score - a.score);

      return res.json({
        model: "gemini-embedding-2",
        multimodal: Boolean(hasMedia),
        scores,
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // Safe server-side readable web page fetch
  app.post("/api/page/fetch", async (req, res) => {
    try {
      const { url } = req.body as { url?: unknown };
      if (typeof url !== "string" || !url.trim()) {
        return res.status(400).json({ error: "Enter a valid web page URL." });
      }

      let target = await assertSafeExternalUrl(url.trim());
      let response: Response | null = null;

      for (let hop = 0; hop < 3; hop++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
          response = await fetch(target.toString(), {
            signal: controller.signal,
            redirect: "manual",
            headers: {
              "User-Agent": "SplitPlayReader/1.0 (+https://example.invalid)",
              Accept: "text/html,text/plain;q=0.9",
            },
          });
        } finally {
          clearTimeout(timer);
        }

        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get("location");
          if (!location) break;
          const nextUrl = new URL(location, target);
          target = await assertSafeExternalUrl(nextUrl.toString());
          continue;
        }
        break;
      }

      if (!response || !response.ok) {
        return res.status(502).json({
          error: `Could not read that page (HTTP ${response?.status ?? "error"}). Try pasting the article text directly.`,
        });
      }

      const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
      if (!contentType.includes("text/html") && !contentType.includes("text/plain")) {
        return res.status(415).json({
          error: "Only HTML or plain text web pages can be loaded in Reader mode.",
        });
      }

      const buffer = await response.arrayBuffer();
      const maxBytes = 1_500_000;
      const html = new TextDecoder("utf-8", { fatal: false }).decode(
        buffer.byteLength > maxBytes ? buffer.slice(0, maxBytes) : buffer
      );

      if (contentType.includes("text/plain")) {
        const clean = html.replace(/\r\n/g, "\n").trim();
        const blocks = clean
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .filter((p) => p.length > 40)
          .slice(0, 12);
        return res.json({
          title: target.hostname,
          url: target.toString(),
          excerpt: (blocks[0] ?? clean).slice(0, 220),
          sections: blocks.map((body, idx) => ({
            heading: `Section ${idx + 1}`,
            body: body.slice(0, 700),
          })),
          keywords: extractKeywords(clean),
        });
      }

      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const rawTitle = titleMatch ? stripTags(titleMatch[1]) : target.hostname;

      const cleanedHtml = html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
        .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
        .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
        .replace(/<footer[\s\S]*?<\/footer>/gi, " ");

      const mainMatch = cleanedHtml.match(/<main[^>]*>([\s\S]*?)<\/main>/i)
        ?? cleanedHtml.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
      const scopeHtml = mainMatch ? mainMatch[1] : cleanedHtml;

      const sections: Array<{ heading: string; body: string }> = [];
      let currentHeading = rawTitle || "Overview";
      let currentParagraphs: string[] = [];

      const blockRegex = /<(h1|h2|h3|p|li)[^>]*>([\s\S]*?)<\/\1>/gi;
      let match: RegExpExecArray | null;
      while ((match = blockRegex.exec(scopeHtml)) !== null) {
        const tag = match[1].toLowerCase();
        const text = stripTags(match[2]);
        if (!text) continue;
        if (tag === "h1" || tag === "h2" || tag === "h3") {
          if (currentParagraphs.length > 0) {
            sections.push({
              heading: currentHeading,
              body: currentParagraphs.join(" ").slice(0, 900),
            });
            currentParagraphs = [];
          }
          currentHeading = text.slice(0, 90);
        } else if (text.length >= 35) {
          currentParagraphs.push(text);
          if (currentParagraphs.join(" ").length > 750) {
            sections.push({
              heading: currentHeading,
              body: currentParagraphs.join(" ").slice(0, 900),
            });
            currentParagraphs = [];
            currentHeading = `${rawTitle.slice(0, 48)} (cont.)`;
          }
        }
        if (sections.length >= 10) break;
      }
      if (currentParagraphs.length > 0 && sections.length < 10) {
        sections.push({
          heading: currentHeading,
          body: currentParagraphs.join(" ").slice(0, 900),
        });
      }

      if (sections.length === 0) {
        return res.status(422).json({
          error:
            "This page renders content dynamically in JavaScript. Paste its text directly into the reader pane.",
        });
      }

      const fullText = `${rawTitle} ${sections.map((s) => `${s.heading} ${s.body}`).join(" ")}`;
      return res.json({
        title: rawTitle.slice(0, 120),
        url: target.toString(),
        excerpt: sections[0].body.slice(0, 220),
        sections,
        keywords: extractKeywords(fullText),
      });
    } catch (err) {
      const { status, message } = mapApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // Optional Creator Studio Auto-Fill: generate matched clue kit via gemini-helium
  app.post("/api/game/generate-kit", async (req, res) => {
    try {
      const { pageTitle, pageText, gameTitle, count } = req.body as {
        pageTitle?: unknown;
        pageText?: unknown;
        gameTitle?: unknown;
        count?: unknown;
      };
      const title = typeof pageTitle === "string" ? pageTitle.trim().slice(0, 140) : "";
      const text = typeof pageText === "string" ? pageText.trim().slice(0, 4500) : "";
      const targetTitle =
        typeof gameTitle === "string" ? gameTitle.trim().slice(0, 80) : "SplitPlay Mini-Game";
      const desired = Math.min(8, Math.max(4, Number(count) || 6));

      if (!title && !text) {
        return res.status(400).json({ error: "Load or paste a web page first." });
      }

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input:
          `Generate exactly ${desired} crisp, high-signal mini-game clue items derived strictly from the following web page for a game called "${targetTitle}". ` +
          `Each term must be 1 to 3 words. Each clue must be one sharp sentence under 18 words that uniquely identifies the term without saying it. ` +
          `Provide 3 plausible short distractors (1 to 3 words each) for multiple-choice play.\n\n` +
          `Page title: ${title}\n\nPage excerpt:\n${text}`,
        system_instruction:
          "You design concise, factual puzzle and trivia clue decks grounded strictly in the provided article. Return valid JSON only.",
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              clues: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    term: { type: "string" },
                    clue: { type: "string" },
                    distractors: {
                      type: "array",
                      items: { type: "string" },
                    },
                    category: { type: "string" },
                  },
                  required: ["term", "clue", "distractors", "category"],
                },
              },
            },
            required: ["clues"],
          },
        },
      });

      const raw = interaction.output_text?.trim() ?? "{}";
      const parsed = JSON.parse(raw) as {
        clues?: Array<{
          term?: string;
          clue?: string;
          distractors?: string[];
          category?: string;
        }>;
      };

      const clues = (parsed.clues ?? [])
        .filter((c) => c && typeof c.term === "string" && typeof c.clue === "string")
        .slice(0, desired)
        .map((c) => ({
          term: c.term!.trim().slice(0, 36),
          clue: c.clue!.trim().slice(0, 160),
          distractors: Array.isArray(c.distractors)
            ? c.distractors
                .filter((d): d is string => typeof d === "string" && d.trim().length > 0)
                .map((d) => d.trim().slice(0, 36))
                .slice(0, 3)
            : [],
          category:
            typeof c.category === "string" ? c.category.trim().slice(0, 28) : "Concept",
        }));

      if (clues.length === 0) {
        return res.status(502).json({
          error: "Could not extract clue items from that page. Try a longer article.",
        });
      }

      return res.json({ clues });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      return res.status(status).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SplitPlay server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
