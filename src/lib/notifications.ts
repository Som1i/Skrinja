// Obvestila (FZ-32): prekoračena kategorija, iztek soglasja banke, velika transakcija
// in povišanje naročnine. Kanal: Web Push (v prototipu Notification API brskalnika)
// ali lasten strežnik ntfy (v prototipu simulirano – zahteva se ne pošlje).

import { consentDaysLeft } from "./bank";
import { computeMonth } from "./budget";
import { currentMonth, dayWord, money, uid } from "./format";
import { detectSubscriptions } from "./recurring";
import type { NotificationType, SentNotification, State } from "./types";

export const TYPE_LABEL: Record<NotificationType, string> = {
  prekoracitev: "Prekoračena kategorija",
  soglasje: "Iztek soglasja banke",
  velika: "Nenavadno velika transakcija",
  narocnina: "Povišanje naročnine",
};

interface Candidate {
  key: string;
  type: NotificationType;
  title: string;
  body: string; // z zneski
  privateBody: string; // brez zneskov (zasebni način)
}

export function candidates(state: State): Candidate[] {
  const out: Candidate[] = [];
  const month = currentMonth();
  const b = computeMonth(state, month);
  for (const c of state.categories) {
    const av = b.categories[c.id]?.available ?? 0;
    if (av < 0) {
      out.push({
        key: `prek:${month}:${c.id}`,
        type: "prekoracitev",
        title: `Kategorija »${c.name}« je prekoračena`,
        body: `Prekoračitev ${money(-av)}. Prenesi denar iz druge kategorije.`,
        privateBody: "Odpri Skrinjo in preveri proračun.",
      });
    }
  }
  for (const c of state.connections) {
    const d = consentDaysLeft(c);
    if (d <= 7) {
      out.push({
        key: `sogl:${c.id}:${c.consentUntil}`,
        type: "soglasje",
        title: `Soglasje za ${c.bank} ${d < 0 ? "je poteklo" : `poteče čez ${d} ${dayWord(d)}`}`,
        body: "Obnovi ga na strani Bančne povezave (do 3 kliki).",
        privateBody: "Obnovi ga na strani Bančne povezave.",
      });
    }
  }
  const th = state.notificationSettings.largeThreshold;
  for (const t of state.transactions) {
    if (t.status !== "nova" || t.transferId || Math.abs(t.amount) < th) continue;
    out.push({
      key: `vel:${t.id}`,
      type: "velika",
      title: `${t.amount < 0 ? "Velik odliv" : "Velik priliv"}: ${t.payee}`,
      body: `Znesek ${money(t.amount)}. Preveri ga v seznamu Za pregled.`,
      privateBody: "Nova transakcija čaka v seznamu Za pregled.",
    });
  }
  for (const s of detectSubscriptions(state)) {
    if (!s.increase || s.status === "zavrnjena") continue;
    out.push({
      key: `nar:${s.key}:${s.increase.to}`,
      type: "narocnina",
      title: `Naročnina ${s.payee} se je podražila`,
      body: `Z ${money(s.increase.from)} na ${money(s.increase.to)}.`,
      privateBody: "Preveri stran Naročnine.",
    });
  }
  return out;
}

/** Vrne nova obvestila, ki še niso bila poslana (stanja ne spremeni). */
export function collectNew(d: State): SentNotification[] {
  const ns = d.notificationSettings;
  if (!ns.enabled) return [];
  const sent = new Set(d.notifications.map((n) => n.key));
  const fresh: SentNotification[] = [];
  for (const c of candidates(d)) {
    if (!ns.types[c.type] || sent.has(c.key)) continue;
    fresh.push({
      id: uid("ob-"),
      key: c.key,
      type: c.type,
      time: new Date().toISOString(),
      title: c.title,
      body: ns.privateMode ? c.privateBody : c.body,
      channel: ns.channel,
      read: false,
    });
  }
  return fresh;
}

/** Prikaz obvestila v brskalniku (namesto Web Push v prototipu). */
export function showBrowserNotification(n: SentNotification) {
  if (n.channel !== "webpush" || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    new Notification(n.title, { body: n.body, icon: "/icon.svg", tag: n.key });
  } catch {
    // Nekateri brskalniki (npr. Chrome na Androidu) zahtevajo service worker.
  }
}
