// Dopolni starejše shranjene podatke (prototip 1.0) s polji različice 1.1.
// Uporablja se ob nalaganju iz brskalnika in ob obnovi iz varnostne kopije.

import type { NotificationSettings, State } from "./types";

export const DEFAULT_NOTIFICATIONS: NotificationSettings = {
  enabled: true,
  channel: "webpush",
  ntfyUrl: "https://ntfy.doma.lan/skrinja",
  types: { prekoracitev: true, soglasje: true, velika: true, narocnina: true },
  privateMode: false,
  largeThreshold: 10000,
};

export function migrate(raw: State): State {
  const s = raw as State & Partial<State>;
  s.settings = {
    simulateOutage: s.settings?.simulateOutage ?? false,
    aiEnabled: s.settings?.aiEnabled ?? true,
    monthlySummary: s.settings?.monthlySummary ?? true,
  };
  // Pogovori z AI pomočnikom se hranijo 90 dni (poglavje 7.2).
  const cutoff = new Date(Date.now() - 90 * 86_400_000).toISOString();
  s.conversations = (s.conversations ?? []).filter((c) => c.updated >= cutoff);
  s.actionLog ??= [];
  s.subscriptionDecisions ??= {};
  s.notificationSettings = {
    ...DEFAULT_NOTIFICATIONS,
    ...s.notificationSettings,
    types: { ...DEFAULT_NOTIFICATIONS.types, ...s.notificationSettings?.types },
  };
  s.notifications ??= [];
  return s;
}
