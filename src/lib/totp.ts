// Časovno omejeno enkratno geslo (TOTP, RFC 6238) za dvofaktorsko prijavo (FZ-34).
// HMAC-SHA1, 30-sekundni korak, 6 števk – združljivo z Aegis in Google Authenticator.

import { sha256 } from "./crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Uint8Array<ArrayBuffer> {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, "");
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of clean) {
    value = (value << 5) | ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function generateSecret(): string {
  return base32Encode(crypto.getRandomValues(new Uint8Array(20)));
}

/** Koda TOTP za dani čas (ms). */
export async function totpAt(secret: string, timeMs: number, step = 30, digits = 6): Promise<string> {
  const counter = Math.floor(timeMs / 1000 / step);
  const msg = new Uint8Array(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) {
    msg[i] = c & 0xff;
    c = Math.floor(c / 256);
  }
  const key = await crypto.subtle.importKey("raw", base32Decode(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const off = h[h.length - 1] & 0x0f;
  const bin = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(bin % 10 ** digits).padStart(digits, "0");
}

/** Preveri kodo; dovoljen je zamik ±1 korak (ura telefona). */
export async function verifyTotp(secret: string, code: string, now = Date.now()): Promise<boolean> {
  for (const d of [-1, 0, 1]) {
    if ((await totpAt(secret, now + d * 30_000)) === code) return true;
  }
  return false;
}

export function otpauthUri(secret: string, username: string): string {
  const label = encodeURIComponent(`Skrinja:${username}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=Skrinja&algorithm=SHA1&digits=6&period=30`;
}

/** 10 enkratnih rezervnih kod v obliki XXXX-XXXX. */
export function generateBackupCodes(n = 10): string[] {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: n }, () => {
    const r = crypto.getRandomValues(new Uint8Array(8));
    const s = Array.from(r, (b) => chars[b % chars.length]).join("");
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
}

export async function hashBackupCodes(codes: string[]): Promise<string[]> {
  return Promise.all(codes.map((c) => sha256(c.replace(/-/g, ""))));
}
