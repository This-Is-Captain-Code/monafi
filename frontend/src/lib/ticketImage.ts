import type { Job, Ticket } from "./types";

/**
 * Draws the ticket as a standalone branded PNG. The gate only cares about the
 * QR, so the QR is reproduced pixel-exact from the agent's own image and given
 * a white quiet zone; everything around it is ours.
 */

const W = 820;
const H = 1080;
const PAD = 56;

const INK = "#0a0a0b";
const PANEL = "#121215";
const EDGE = "#232329";
const ACCENT = "#836ef9";
const TEXT = "#f2f2f5";
const MUTED = "#84848f";
const OK = "#3ecf8e";

const SANS =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

function roundRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/** Shrinks the font until the text fits, rather than letting it overflow. */
function fitText(
  c: CanvasRenderingContext2D,
  text: string,
  max: number,
  start: number,
  weight = "600"
) {
  let size = start;
  do {
    c.font = `${weight} ${size}px ${SANS}`;
    if (c.measureText(text).width <= max) break;
    size -= 2;
  } while (size > 14);
  return size;
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("QR image failed to load"));
    img.src = src;
  });

export async function renderTicket(job: Job): Promise<Blob> {
  const t = job.ticket as Ticket;
  const qr = await loadImage(`/api/ride/${job.id}/qr`);

  const dpr = 2;
  const canvas = document.createElement("canvas");
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("canvas unavailable");
  c.scale(dpr, dpr);

  // Ground + the same purple bloom the app uses.
  c.fillStyle = INK;
  c.fillRect(0, 0, W, H);
  const bloom = c.createRadialGradient(W / 2, -120, 0, W / 2, -120, 620);
  bloom.addColorStop(0, "rgba(131,110,249,0.24)");
  bloom.addColorStop(1, "rgba(131,110,249,0)");
  c.fillStyle = bloom;
  c.fillRect(0, 0, W, 700);

  // Card
  const cx = PAD;
  const cw = W - PAD * 2;
  c.fillStyle = PANEL;
  roundRect(c, cx, PAD, cw, H - PAD * 2, 30);
  c.fill();
  c.strokeStyle = EDGE;
  c.lineWidth = 1.5;
  c.stroke();

  let y = PAD + 62;

  // Wordmark
  c.textBaseline = "alphabetic";
  c.font = `700 34px ${SANS}`;
  c.fillStyle = TEXT;
  c.fillText("mona", cx + 40, y);
  const wm = c.measureText("mona").width;
  c.fillStyle = ACCENT;
  c.fillText("fi", cx + 40 + wm, y);

  c.font = `500 14px ${SANS}`;
  c.fillStyle = MUTED;
  c.textAlign = "right";
  c.fillText("DELHI METRO", cx + cw - 40, y - 12);
  c.font = `500 12px ${SANS}`;
  c.fillText(t.validity.toUpperCase(), cx + cw - 40, y + 8);
  c.textAlign = "left";

  y += 34;
  c.strokeStyle = EDGE;
  c.beginPath();
  c.moveTo(cx + 40, y);
  c.lineTo(cx + cw - 40, y);
  c.stroke();

  // Route
  y += 58;
  const innerW = cw - 80;
  c.fillStyle = MUTED;
  c.font = `600 12px ${SANS}`;
  c.fillText("FROM", cx + 40, y);
  const fs = fitText(c, t.from, innerW, 40);
  c.fillStyle = TEXT;
  c.font = `600 ${fs}px ${SANS}`;
  c.fillText(t.from, cx + 40, y + 44);

  y += 92;
  c.fillStyle = ACCENT;
  c.font = `600 22px ${SANS}`;
  c.fillText("↓", cx + 40, y);

  y += 40;
  c.fillStyle = MUTED;
  c.font = `600 12px ${SANS}`;
  c.fillText("TO", cx + 40, y);
  const ts = fitText(c, t.to, innerW, 40);
  c.fillStyle = TEXT;
  c.font = `600 ${ts}px ${SANS}`;
  c.fillText(t.to, cx + 40, y + 44);

  // QR on a white quiet zone. The agent's PNG is not perfectly square, so fit
  // it rather than stretch — a distorted QR is a QR that may not scan.
  y += 96;
  const box = 300;
  const scale = Math.min(box / qr.naturalWidth, box / qr.naturalHeight);
  const qw = Math.round(qr.naturalWidth * scale);
  const qh = Math.round(qr.naturalHeight * scale);
  const qx = Math.round((W - qw) / 2);
  c.fillStyle = "#ffffff";
  roundRect(c, qx - 18, y - 18, qw + 36, qh + 36, 20);
  c.fill();
  c.imageSmoothingEnabled = false;
  c.drawImage(qr, qx, y, qw, qh);
  c.imageSmoothingEnabled = true;

  y += box + 58;

  // Details
  const rows: [string, string][] = [
    ["FARE", `₹${t.fare}`],
    ["TICKETS", String(t.tickets)],
    ["TICKET ID", t.dmrc_ticket_id],
  ];
  for (const [k, v] of rows) {
    c.fillStyle = MUTED;
    c.font = `600 12px ${SANS}`;
    c.fillText(k, cx + 40, y);
    c.fillStyle = TEXT;
    c.font = `500 17px ${MONO}`;
    c.textAlign = "right";
    c.fillText(v, cx + cw - 40, y);
    c.textAlign = "left";
    y += 22;
    c.strokeStyle = "rgba(255,255,255,0.05)";
    c.beginPath();
    c.moveTo(cx + 40, y);
    c.lineTo(cx + cw - 40, y);
    c.stroke();
    y += 26;
  }

  // Footer
  y = H - PAD - 46;
  c.fillStyle = OK;
  c.beginPath();
  c.arc(cx + 46, y - 5, 4, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = MUTED;
  c.font = `500 14px ${SANS}`;
  c.fillText("Paid in MON on Monad — no bank account in between.", cx + 62, y);

  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("encode failed"))),
      "image/png"
    )
  );
}

export async function downloadTicket(job: Job) {
  const blob = await renderTicket(job);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const slug = `${job.ticket?.from ?? "from"}-${job.ticket?.to ?? "to"}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  a.href = url;
  a.download = `monafi-ticket-${slug}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
