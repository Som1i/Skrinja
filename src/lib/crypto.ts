// Kriptografija v brskalniku (Web Crypto API).
// Prototip: geslo se zgosti s PBKDF2-SHA-256 (v produkciji Argon2id na strežniku, NFZ-03),
// varnostna kopija je šifrirana z AES-256-GCM (FZ-19).

const enc = new TextEncoder();
const dec = new TextDecoder();

function toB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomSalt(): string {
  return toB64(crypto.getRandomValues(new Uint8Array(16)));
}

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iterations = 210_000) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, [
    "deriveBits",
    "deriveKey",
  ]);
  return { key, salt, iterations };
}

export async function hashPassword(password: string, saltB64: string): Promise<string> {
  const { key, salt, iterations } = await pbkdf2(password, fromB64(saltB64));
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return toB64(bits);
}

async function aesKey(password: string, salt: Uint8Array<ArrayBuffer>) {
  const { key, iterations } = await pbkdf2(password, salt);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export interface EncryptedBackup {
  format: "skrinja-kopija";
  version: 1;
  created: string;
  alg: "AES-256-GCM/PBKDF2-SHA256";
  salt: string;
  iv: string;
  data: string;
}

export async function encryptBackup(json: string, password: string): Promise<EncryptedBackup> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await aesKey(password, salt);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(json));
  return {
    format: "skrinja-kopija",
    version: 1,
    created: new Date().toISOString(),
    alg: "AES-256-GCM/PBKDF2-SHA256",
    salt: toB64(salt),
    iv: toB64(iv),
    data: toB64(data),
  };
}

export async function decryptBackup(file: EncryptedBackup, password: string): Promise<string> {
  const key = await aesKey(password, fromB64(file.salt));
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(file.iv) }, key, fromB64(file.data));
  return dec.decode(plain);
}

/** Kratek prikaz "šifriranega žetona" za simulirano bančno povezavo. */
export function fakeEncryptedToken(): string {
  return "gcm:" + toB64(crypto.getRandomValues(new Uint8Array(24)));
}

/** Preprosta zgoščena vrednost niza za prepoznavo podvojenih vrstic CSV. */
export function stableHash(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822519);
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

/** SHA-256 v base64 (za rezervne kode 2FA). */
export async function sha256(s: string): Promise<string> {
  return toB64(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}
