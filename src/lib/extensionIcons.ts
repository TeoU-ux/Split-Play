// Generates crisp Swiss monochrome SplitPlay PNG extension icons client-side
// so the exported Chrome/Edge/Brave MV3 ZIP includes real icons/icon*.png files.

export const EXTENSION_ICON_SIZES = [16, 32, 48, 128] as const;

export function drawSplitPlayIcon(ctx: CanvasRenderingContext2D, size: number): void {
  const s = size;
  const pad = Math.max(0, Math.floor(s * 0.04));
  const inner = s - pad * 2;
  const radius = Math.max(0, Math.round(s * 0.14));

  ctx.clearRect(0, 0, s, s);

  // Solid black outer square
  ctx.fillStyle = "#0A0A0A";
  if (radius > 0 && typeof ctx.roundRect === "function") {
    ctx.beginPath();
    ctx.roundRect(pad, pad, inner, inner, radius);
    ctx.fill();
  } else {
    ctx.fillRect(pad, pad, inner, inner);
  }

  // Swiss split-screen halves inside the square
  const inset = Math.max(2, Math.round(s * 0.18));
  const dividerW = Math.max(1, Math.round(s * 0.07));
  const halfW = (s - inset * 2 - dividerW) / 2;
  const halfH = s - inset * 2;

  // Left half: crisp white reader lines
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(inset, inset, halfW, halfH);

  if (s >= 32) {
    ctx.fillStyle = "#0A0A0A";
    const lx = inset + Math.max(1, Math.round(halfW * 0.18));
    const lw = Math.max(2, Math.round(halfW * 0.64));
    const lh = Math.max(1, Math.round(s * 0.045));
    ctx.fillRect(lx, inset + Math.round(halfH * 0.24), lw, lh);
    ctx.fillRect(lx, inset + Math.round(halfH * 0.44), lw, lh);
    ctx.fillRect(lx, inset + Math.round(halfH * 0.64), Math.round(lw * 0.72), lh);
  }

  // Right half: active arcade signal dot (Signal Red #D92626) on matte dark field
  const rx = inset + halfW + dividerW;
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = Math.max(1, Math.round(s * 0.035));
  ctx.strokeRect(rx + ctx.lineWidth / 2, inset + ctx.lineWidth / 2, halfW - ctx.lineWidth, halfH - ctx.lineWidth);

  const cx = rx + halfW / 2;
  const cy = inset + halfH / 2;
  const dotR = Math.max(1.5, halfW * 0.28);
  ctx.fillStyle = "#D92626";
  ctx.beginPath();
  ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
  ctx.fill();
}

export async function generateExtensionIconBlobs(): Promise<Record<number, Blob>> {
  const result: Record<number, Blob> = {};
  for (const size of EXTENSION_ICON_SIZES) {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    drawSplitPlayIcon(ctx, size);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png")
    );
    if (blob) result[size] = blob;
  }
  return result;
}

export function generateIconDataUrl(size: number): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  drawSplitPlayIcon(ctx, size);
  return canvas.toDataURL("image/png");
}
