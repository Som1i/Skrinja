// Razčlenjevanje besedila računa po OCR (FZ-29): trgovec, datum in skupni znesek.

import { parseAmount } from "./format";

export interface ParsedReceipt {
  merchant: string;
  date: string | null; // LLLL-MM-DD
  amount: number | null; // centi, pozitivno
}

function titleCase(s: string): string {
  return s
    .toLocaleLowerCase("sl-SI")
    .split(/\s+/)
    .map((w) => (w ? w[0].toLocaleUpperCase("sl-SI") + w.slice(1) : w))
    .join(" ");
}

export function parseReceiptText(text: string): ParsedReceipt {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const first = lines[0] ?? "";
  const merchant = titleCase(first.replace(/\b(d\.?\s?o\.?\s?o\.?|d\.?\s?d\.?|s\.?\s?p\.?)\s*$/i, "").trim());

  let date: string | null = null;
  const dm = /(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4})/.exec(text);
  if (dm) {
    const [, d, m, y] = dm;
    const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    if (!Number.isNaN(new Date(iso).getTime())) date = iso;
  }

  let amount: number | null = null;
  for (const l of lines) {
    const m = /(skupaj|za pla[cč]ilo|total|znesek)\D*?(\d{1,5}[.,]\d{2})/i.exec(l);
    if (m) {
      amount = parseAmount(m[2]);
      break;
    }
  }
  if (amount === null) {
    // Brez oznake »skupaj«: vzemi največji znesek z decimalkami.
    const all = Array.from(text.matchAll(/\b(\d{1,5}[.,]\d{2})\b/g)).map((m) => parseAmount(m[1]) ?? 0);
    if (all.length) amount = Math.max(...all);
  }
  return { merchant, date, amount: amount && amount > 0 ? amount : null };
}

/** Slika vzorčnega računa (termo papir) kot SVG data URL. */
export function receiptSvg(text: string): string {
  const lines = text.split("\n");
  const lh = 17;
  const h = 40 + lines.length * lh;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const body = lines
    .map((l, i) => `<text xml:space="preserve" x="18" y="${32 + i * lh}" font-family="ui-monospace,Menlo,monospace" font-size="12.5" fill="#2b2b2b">${esc(l)}</text>`)
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="${h}" viewBox="0 0 300 ${h}"><rect width="300" height="${h}" fill="#fbfaf6"/>${body}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
