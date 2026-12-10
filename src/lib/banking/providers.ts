// Strežniška stran: ponudnika dostopa do bank (AISP) za vmesnikom BankProvider (ADR-02).
// Ključi so v okoljskih spremenljivkah strežnika in nikoli ne pridejo v brskalnik.

import { createSign } from "node:crypto";

export type ProviderId = "enable" | "gocardless";

export interface Bank {
  id: string;
  name: string;
  logo?: string;
}

export interface RemoteAccount {
  remoteId: string;
  iban?: string;
  name?: string;
}

export interface RemoteTx {
  id: string;
  date: string; // LLLL-MM-DD
  amount: number; // centi, negativno = odliv
  payee: string;
  memo: string;
}

interface Provider {
  configured: () => boolean;
  banks: (country: string) => Promise<Bank[]>;
  /** Vrne povezavo za preusmeritev v banko in sklic, ki ga shranimo k povezavi. */
  start: (o: { bankId: string; country: string; state: string; redirectUrl: string }) => Promise<{ url: string; ref?: string }>;
  /** Po vrnitvi iz banke: sklic seje, veljavnost soglasja in računi. */
  complete: (o: { ref?: string | null; code?: string | null }) => Promise<{ ref: string; validUntil: string; accounts: RemoteAccount[] }>;
  transactions: (ref: string, remoteId: string, from: string) => Promise<RemoteTx[]>;
  balance: (ref: string, remoteId: string) => Promise<number | null>;
  revoke: (ref: string) => Promise<void>;
}

export class BankError extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message);
  }
}

const CONSENT_DAYS = 90;
const toCents = (v: string | number) => Math.round(Number(v) * 100);
const plusDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

async function call<T>(url: string, init: RequestInit, label: string): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", Accept: "application/json", ...init.headers }, cache: "no-store" });
  const text = await res.text();
  if (!res.ok) {
    let detail = text.slice(0, 300);
    try {
      const j = JSON.parse(text);
      detail = j.detail ?? j.message ?? j.summary ?? j.error_description ?? detail;
    } catch {}
    throw new BankError(`${label}: ${typeof detail === "string" ? detail : JSON.stringify(detail)} (HTTP ${res.status})`, res.status === 429 ? 429 : 502);
  }
  return (text ? JSON.parse(text) : null) as T;
}

// ---------- Enable Banking (https://enablebanking.com/docs/api/reference/) ----------

const EB = "https://api.enablebanking.com";
const ebKey = () => (process.env.ENABLE_BANKING_PRIVATE_KEY ?? "").replace(/\\n/g, "\n");
const b64url = (s: string | Buffer) => Buffer.from(s).toString("base64url");

function ebToken(): string {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ typ: "JWT", alg: "RS256", kid: process.env.ENABLE_BANKING_APP_ID }));
  const body = b64url(JSON.stringify({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat: now, exp: now + 3600 }));
  const sig = createSign("RSA-SHA256").update(`${head}.${body}`).sign(ebKey());
  return `${head}.${body}.${b64url(sig)}`;
}
const eb = <T>(path: string, init: RequestInit = {}) => call<T>(`${EB}${path}`, { ...init, headers: { Authorization: `Bearer ${ebToken()}` } }, "Enable Banking");

interface EbTx {
  entry_reference?: string | null;
  transaction_id?: string | null;
  booking_date?: string;
  value_date?: string;
  transaction_date?: string;
  transaction_amount: { amount: string; currency: string };
  credit_debit_indicator: "CRDT" | "DBIT";
  creditor?: { name?: string } | null;
  debtor?: { name?: string } | null;
  remittance_information?: string[] | null;
  status: string;
}

const enable: Provider = {
  configured: () => !!process.env.ENABLE_BANKING_APP_ID && !!ebKey(),
  async banks(country) {
    const r = await eb<{ aspsps: { name: string; country: string; logo?: string }[] }>(`/aspsps?country=${country}&psu_type=personal`);
    return r.aspsps.map((a) => ({ id: a.name, name: a.name, logo: a.logo }));
  },
  async start({ bankId, country, state, redirectUrl }) {
    const r = await eb<{ url: string }>("/auth", {
      method: "POST",
      body: JSON.stringify({ access: { valid_until: plusDays(CONSENT_DAYS) }, aspsp: { name: bankId, country }, state, redirect_url: redirectUrl, psu_type: "personal", language: "sl" }),
    });
    return { url: r.url };
  },
  async complete({ code }) {
    if (!code) throw new BankError("Banka ni vrnila kode za dostop.", 400);
    const r = await eb<{ session_id: string; access: { valid_until: string }; accounts: { uid: string; account_id?: { iban?: string }; name?: string }[] }>("/sessions", {
      method: "POST",
      body: JSON.stringify({ code }),
    });
    return { ref: r.session_id, validUntil: r.access.valid_until, accounts: r.accounts.map((a) => ({ remoteId: a.uid, iban: a.account_id?.iban, name: a.name })) };
  },
  async transactions(_ref, remoteId, from) {
    const out: RemoteTx[] = [];
    let key: string | undefined;
    do {
      const q = new URLSearchParams({ date_from: from, ...(key ? { continuation_key: key } : {}) });
      const r = await eb<{ transactions: EbTx[]; continuation_key?: string | null }>(`/accounts/${remoteId}/transactions?${q}`);
      for (const t of r.transactions) {
        if (t.status !== "BOOK") continue; // čakajoče transakcije se še lahko spremenijo
        const out_ = t.credit_debit_indicator === "DBIT";
        const date = t.booking_date ?? t.value_date ?? t.transaction_date;
        const id = t.entry_reference ?? t.transaction_id;
        if (!date || !id) continue;
        out.push({
          id,
          date,
          amount: (out_ ? -1 : 1) * Math.abs(toCents(t.transaction_amount.amount)),
          payee: (out_ ? t.creditor?.name : t.debtor?.name) ?? (t.remittance_information?.[0] ?? "Neznano"),
          memo: (t.remittance_information ?? []).join(" ").trim(),
        });
      }
      key = r.continuation_key ?? undefined;
    } while (key);
    return out;
  },
  async balance(_ref, remoteId) {
    const r = await eb<{ balances: { balance_type: string; balance_amount: { amount: string } }[] }>(`/accounts/${remoteId}/balances`);
    for (const type of ["ITBD", "CLBD", "XPCD", "ITAV", "CLAV", "OTHR"]) {
      const b = r.balances.find((x) => x.balance_type === type);
      if (b) return toCents(b.balance_amount.amount);
    }
    return r.balances[0] ? toCents(r.balances[0].balance_amount.amount) : null;
  },
  async revoke(ref) {
    await eb(`/sessions/${ref}`, { method: "DELETE" }).catch(() => undefined);
  },
};

// ---------- GoCardless Bank Account Data (https://docs.gocardless.com/docs/bank-account-data) ----------

const GC = "https://bankaccountdata.gocardless.com/api/v2";
let gcToken: { access: string; until: number } | null = null; // shortcut: žeton v pomnilniku funkcije, ob hladnem zagonu se pridobi znova

async function gcAuth(): Promise<string> {
  if (gcToken && gcToken.until > Date.now()) return gcToken.access;
  const r = await call<{ access: string; access_expires: number }>(`${GC}/token/new/`, {
    method: "POST",
    body: JSON.stringify({ secret_id: process.env.GOCARDLESS_SECRET_ID, secret_key: process.env.GOCARDLESS_SECRET_KEY }),
  }, "GoCardless");
  gcToken = { access: r.access, until: Date.now() + (r.access_expires - 60) * 1000 };
  return r.access;
}
const gc = async <T>(path: string, init: RequestInit = {}) => call<T>(`${GC}${path}`, { ...init, headers: { Authorization: `Bearer ${await gcAuth()}` } }, "GoCardless");

interface GcTx {
  transactionId?: string;
  internalTransactionId?: string;
  bookingDate?: string;
  valueDate?: string;
  transactionAmount: { amount: string; currency: string };
  creditorName?: string;
  debtorName?: string;
  remittanceInformationUnstructured?: string;
  remittanceInformationUnstructuredArray?: string[];
}

const gocardless: Provider = {
  configured: () => !!process.env.GOCARDLESS_SECRET_ID && !!process.env.GOCARDLESS_SECRET_KEY,
  async banks(country) {
    const r = await gc<{ id: string; name: string; logo?: string }[]>(`/institutions/?country=${country.toLowerCase()}`);
    return r.map((i) => ({ id: i.id, name: i.name, logo: i.logo }));
  },
  async start({ bankId, state, redirectUrl }) {
    const ag = await gc<{ id: string }>("/agreements/enduser/", {
      method: "POST",
      body: JSON.stringify({ institution_id: bankId, max_historical_days: 90, access_valid_for_days: CONSENT_DAYS, access_scope: ["balances", "details", "transactions"] }),
    });
    const rq = await gc<{ id: string; link: string }>("/requisitions/", {
      method: "POST",
      body: JSON.stringify({ redirect: redirectUrl, institution_id: bankId, reference: state, agreement: ag.id, user_language: "SL" }),
    });
    return { url: rq.link, ref: rq.id };
  },
  async complete({ ref }) {
    if (!ref) throw new BankError("Manjka sklic povezave.", 400);
    const rq = await gc<{ status: string; accounts: string[] }>(`/requisitions/${ref}/`);
    if (rq.status !== "LN") throw new BankError(`Banka povezave ni potrdila (stanje ${rq.status}).`, 400);
    const accounts = await Promise.all(
      rq.accounts.map(async (id) => {
        const d = await gc<{ account: { iban?: string; name?: string; displayName?: string; product?: string } }>(`/accounts/${id}/details/`).catch(() => null);
        return { remoteId: id, iban: d?.account.iban, name: d?.account.displayName ?? d?.account.name ?? d?.account.product };
      }),
    );
    return { ref, validUntil: plusDays(CONSENT_DAYS), accounts };
  },
  async transactions(_ref, remoteId, from) {
    const r = await gc<{ transactions: { booked: GcTx[] } }>(`/accounts/${remoteId}/transactions/?date_from=${from}`);
    return r.transactions.booked.flatMap((t) => {
      const id = t.transactionId ?? t.internalTransactionId;
      const date = t.bookingDate ?? t.valueDate;
      if (!id || !date) return [];
      const amount = toCents(t.transactionAmount.amount);
      return [{
        id,
        date,
        amount,
        payee: (amount < 0 ? t.creditorName : t.debtorName) ?? t.remittanceInformationUnstructured ?? "Neznano",
        memo: (t.remittanceInformationUnstructured ?? t.remittanceInformationUnstructuredArray?.join(" ") ?? "").trim(),
      }];
    });
  },
  async balance(_ref, remoteId) {
    const r = await gc<{ balances: { balanceType: string; balanceAmount: { amount: string } }[] }>(`/accounts/${remoteId}/balances/`);
    for (const type of ["interimBooked", "closingBooked", "expected", "interimAvailable", "closingAvailable"]) {
      const b = r.balances.find((x) => x.balanceType === type);
      if (b) return toCents(b.balanceAmount.amount);
    }
    return r.balances[0] ? toCents(r.balances[0].balanceAmount.amount) : null;
  },
  async revoke(ref) {
    await gc(`/requisitions/${ref}/`, { method: "DELETE" }).catch(() => undefined);
  },
};

export const PROVIDERS: Record<ProviderId, Provider> = { enable, gocardless };
