// Preslikava stanja aplikacije v tabele Supabase (supabase/schema.sql) in nazaj.
// Shranjujejo se le spremenjene vrstice: primerjamo jih z zadnjim shranjenim posnetkom.

import { migrate } from "./migrate";
import { createEmptyState } from "./seed";
import { supabase } from "./supabase";
import { INCOME, type State } from "./types";

type Row = Record<string, unknown>;

/** Tabele v vrstnem redu vstavljanja (starši pred otroki) in stolpci ključa brez user_id. */
const TABLES = [
  ["profiles", []],
  ["accounts", ["id"]],
  ["category_groups", ["id"]],
  ["categories", ["id"]],
  ["transactions", ["id"]],
  ["transaction_splits", ["transaction_id", "position"]],
  ["budget_assignments", ["month", "category_id"]],
  ["rules", ["id"]],
  ["conversations", ["id"]],
  ["chat_messages", ["id"]],
  ["action_log", ["id"]],
  ["subscription_decisions", ["payee_key"]],
  ["notifications", ["id"]],
] as const;

type Table = (typeof TABLES)[number][0];
type Tables = Record<Table, Row[]>;
export type Snapshot = Map<Table, Map<string, string>>;

const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : undefined);
const keyOf = (pk: readonly string[], r: Row) => pk.map((c) => String(r[c])).join("\u0000");

/** Stanje → vrstice. Sklice na neobstoječe zapise izpusti, da shranjevanje ne obtiči na tuji ključ. */
export function toRows(s: State, userId: string): Tables {
  const u = { user_id: userId };
  const accIds = new Set(s.accounts.map((a) => a.id));
  const groupIds = new Set(s.groups.map((g) => g.id));
  const cats = s.categories.filter((c) => groupIds.has(c.groupId));
  const catIds = new Set(cats.map((c) => c.id));
  const txs = s.transactions.filter((t) => accIds.has(t.accountId));
  const ns = s.notificationSettings;
  const catRef = (id: string | null) =>
    id === INCOME ? { category_id: null, is_income: true } : { category_id: id && catIds.has(id) ? id : null, is_income: false };

  return {
    profiles: [
      {
        ...u,
        name: s.user.name,
        ai_enabled: s.settings.aiEnabled,
        monthly_summary: s.settings.monthlySummary,
        totp_secret: s.user.totp?.secret ?? null,
        totp_backup_hashes: s.user.totp?.backupHashes ?? [],
        totp_enabled_at: s.user.totp?.enabledAt ?? null,
        notify_enabled: ns.enabled,
        notify_channel: ns.channel,
        ntfy_url: ns.ntfyUrl,
        notify_overspent: ns.types.prekoracitev,
        notify_large: ns.types.velika,
        notify_subscription: ns.types.narocnina,
        notify_private: ns.privateMode,
        large_threshold: ns.largeThreshold,
      },
    ],
    accounts: s.accounts.map((a, i) => ({ ...u, id: a.id, position: i, name: a.name, type: a.type, iban: a.iban ?? null, start_balance: a.startBalance, start_date: a.startDate })),
    category_groups: s.groups.map((g, i) => ({ ...u, id: g.id, position: i, name: g.name })),
    categories: cats.map((c, i) => ({
      ...u,
      id: c.id,
      position: i,
      group_id: c.groupId,
      name: c.name,
      hidden: c.hidden,
      goal_amount: c.goal?.amount ?? null,
      goal_by: c.goal?.by ?? null,
    })),
    transactions: txs.map((t) => ({
      ...u,
      id: t.id,
      account_id: t.accountId,
      date: t.date,
      amount: t.amount,
      payee: t.payee,
      memo: t.memo,
      status: t.status,
      source: t.source,
      external_id: t.externalId ?? null,
      transfer_id: t.transferId ?? null,
      manual_category: !!t.manualCategory,
      suggested_category_id: t.suggestedCategoryId ?? null,
      receipt_text: t.receipt?.text ?? null,
      receipt_image: t.receipt?.image ?? null,
      receipt_time: t.receipt?.time ?? null,
    })),
    transaction_splits: txs.flatMap((t) => t.splits.map((sp, i) => ({ ...u, transaction_id: t.id, position: i, ...catRef(sp.categoryId), amount: sp.amount }))),
    budget_assignments: Object.entries(s.assignments).flatMap(([month, m]) =>
      Object.entries(m)
        .filter(([id]) => catIds.has(id))
        .map(([category_id, amount]) => ({ ...u, month, category_id, amount })),
    ),
    rules: s.rules
      .filter((r) => r.categoryId === INCOME || catIds.has(r.categoryId))
      .map((r, i) => ({ ...u, id: r.id, position: i, field: r.field, op: r.op, value: r.value, ...catRef(r.categoryId) })),
    conversations: s.conversations.map((c) => ({ ...u, id: c.id, title: c.title, created_at: c.created, updated_at: c.updated })),
    chat_messages: s.conversations.flatMap((c) =>
      c.messages.map((m, i) => ({
        ...u,
        id: m.id,
        conversation_id: c.id,
        position: i,
        role: m.role,
        text: m.text,
        created_at: m.time,
        tools: m.tools ?? null,
        tx_ids: m.txIds ?? null,
        action: m.action ?? null,
      })),
    ),
    action_log: s.actionLog.map((e) => ({ ...u, id: e.id, time: e.time, label: e.label, action_id: e.actionId, undone: !!e.undone })),
    subscription_decisions: Object.entries(s.subscriptionDecisions).map(([payee_key, decision]) => ({ ...u, payee_key, decision })),
    notifications: s.notifications.map((n) => ({ ...u, id: n.id, key: n.key, type: n.type, time: n.time, title: n.title, body: n.body, channel: n.channel, read: n.read })),
  };
}

/** Vrstice → stanje. */
export function fromRows(t: Tables, email: string): State {
  const p = t.profiles[0] ?? {};
  const byPos = (a: Row, b: Row) => (a.position as number) - (b.position as number);
  const cat = (r: Row) => (r.is_income ? INCOME : ((r.category_id as string | null) ?? null));

  const splits = new Map<string, Row[]>();
  for (const r of [...t.transaction_splits].sort(byPos)) {
    const k = r.transaction_id as string;
    splits.set(k, [...(splits.get(k) ?? []), r]);
  }
  const messages = new Map<string, Row[]>();
  for (const r of [...t.chat_messages].sort(byPos)) {
    const k = r.conversation_id as string;
    messages.set(k, [...(messages.get(k) ?? []), r]);
  }
  const assignments: State["assignments"] = {};
  for (const r of t.budget_assignments) (assignments[r.month as string] ??= {})[r.category_id as string] = r.amount as number;

  const s = createEmptyState((p.name as string) ?? "", email);
  return migrate({
    ...s,
    user: {
      username: email,
      name: (p.name as string) ?? "",
      totp: p.totp_secret ? { secret: p.totp_secret as string, backupHashes: (p.totp_backup_hashes as string[]) ?? [], enabledAt: iso(p.totp_enabled_at)! } : undefined,
    },
    settings: { aiEnabled: (p.ai_enabled as boolean) ?? true, monthlySummary: (p.monthly_summary as boolean) ?? true },
    notificationSettings: {
      enabled: (p.notify_enabled as boolean) ?? true,
      channel: (p.notify_channel as "webpush" | "ntfy") ?? "webpush",
      ntfyUrl: (p.ntfy_url as string) ?? "",
      types: { prekoracitev: (p.notify_overspent as boolean) ?? true, velika: (p.notify_large as boolean) ?? true, narocnina: (p.notify_subscription as boolean) ?? true },
      privateMode: (p.notify_private as boolean) ?? false,
      largeThreshold: (p.large_threshold as number) ?? 10000,
    },
    accounts: [...t.accounts].sort(byPos).map((r) => ({
      id: r.id as string,
      name: r.name as string,
      type: r.type as State["accounts"][number]["type"],
      iban: (r.iban as string) ?? undefined,
      startBalance: r.start_balance as number,
      startDate: r.start_date as string,
    })),
    groups: t.category_groups.length ? [...t.category_groups].sort(byPos).map((r) => ({ id: r.id as string, name: r.name as string })) : s.groups,
    categories: t.category_groups.length
      ? [...t.categories].sort(byPos).map((r) => ({
          id: r.id as string,
          name: r.name as string,
          groupId: r.group_id as string,
          hidden: r.hidden as boolean,
          goal: r.goal_amount ? { amount: r.goal_amount as number, by: r.goal_by as string } : undefined,
        }))
      : s.categories,
    transactions: [...t.transactions]
      .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id)))
      .map((r) => ({
        id: r.id as string,
        accountId: r.account_id as string,
        date: r.date as string,
        amount: r.amount as number,
        payee: r.payee as string,
        memo: r.memo as string,
        splits: (splits.get(r.id as string) ?? []).map((x) => ({ categoryId: cat(x), amount: x.amount as number })),
        status: r.status as "nova" | "potrjena",
        source: r.source as State["transactions"][number]["source"],
        externalId: (r.external_id as string) ?? undefined,
        transferId: (r.transfer_id as string) ?? undefined,
        manualCategory: (r.manual_category as boolean) || undefined,
        suggestedCategoryId: (r.suggested_category_id as string) ?? undefined,
        receipt: r.receipt_text != null ? { text: r.receipt_text as string, image: (r.receipt_image as string) ?? undefined, time: iso(r.receipt_time)! } : undefined,
      })),
    assignments,
    rules: [...t.rules].sort(byPos).map((r) => ({ id: r.id as string, field: r.field as "payee" | "memo", op: r.op as "vsebuje" | "je" | "zacne", value: r.value as string, categoryId: cat(r)! })),
    conversations: t.conversations.map((c) => ({
      id: c.id as string,
      title: c.title as string,
      created: iso(c.created_at)!,
      updated: iso(c.updated_at)!,
      messages: (messages.get(c.id as string) ?? []).map((m) => ({
        id: m.id as string,
        role: m.role as "uporabnik" | "pomocnik",
        text: m.text as string,
        time: iso(m.created_at)!,
        tools: (m.tools as State["conversations"][number]["messages"][number]["tools"]) ?? undefined,
        txIds: (m.tx_ids as string[]) ?? undefined,
        action: (m.action as State["conversations"][number]["messages"][number]["action"]) ?? undefined,
      })),
    })),
    actionLog: [...t.action_log]
      .sort((a, b) => String(b.time).localeCompare(String(a.time)))
      .map((r) => ({ id: r.id as string, time: iso(r.time)!, label: r.label as string, actionId: r.action_id as string, undone: (r.undone as boolean) || undefined })),
    subscriptionDecisions: Object.fromEntries(t.subscription_decisions.map((r) => [r.payee_key as string, r.decision as "potrjena" | "zavrnjena"])),
    notifications: [...t.notifications]
      .sort((a, b) => String(b.time).localeCompare(String(a.time)))
      .map((r) => ({
        id: r.id as string,
        key: r.key as string,
        type: r.type as State["notifications"][number]["type"],
        time: iso(r.time)!,
        title: r.title as string,
        body: r.body as string,
        channel: r.channel as State["notifications"][number]["channel"],
        read: r.read as boolean,
      })),
  });
}

/** Posnetek vrstic, s katerim primerjamo naslednje shranjevanje. */
export function snapshotOf(s: State, userId: string): Snapshot {
  const rows = toRows(s, userId);
  return new Map(TABLES.map(([name, pk]) => [name, new Map(rows[name].map((r) => [keyOf(pk, r), JSON.stringify(r)]))]));
}

async function fetchAll(table: Table): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select("*").range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

/** Naloži vse podatke uporabnika. Ob prvi prijavi vrne prazno stanje in prazen posnetek, da se vse shrani. */
export async function loadState(userId: string, email: string, name: string): Promise<{ state: State; snapshot: Snapshot }> {
  const tables = Object.fromEntries(await Promise.all(TABLES.map(async ([t]) => [t, await fetchAll(t)] as const))) as Tables;
  if (tables.profiles.length) {
    const state = fromRows(tables, email);
    return { state, snapshot: snapshotOf(state, userId) };
  }
  // Prvi zagon: prenesi podatke iz prejšnje enovrstične tabele, če obstajajo.
  const legacy = await supabase.from("budgets").select("data").maybeSingle();
  const state = legacy.data?.data ? migrate(legacy.data.data as State) : createEmptyState(name, email);
  state.user.username = email;
  return { state, snapshot: new Map() };
}

/** Shrani razlike glede na posnetek. Posnetek se posodobi le za uspešno shranjene tabele. */
export async function saveState(s: State, userId: string, snapshot: Snapshot): Promise<void> {
  const rows = toRows(s, userId);
  const removals: [Table, readonly string[], string[]][] = [];
  for (const [table, pk] of TABLES) {
    const before = snapshot.get(table) ?? new Map<string, string>();
    const now = new Map(rows[table].map((r) => [keyOf(pk, r), r]));
    const changed = rows[table].filter((r) => before.get(keyOf(pk, r)) !== JSON.stringify(r));
    for (let i = 0; i < changed.length; i += 500) {
      const { error } = await supabase.from(table).upsert(changed.slice(i, i + 500));
      if (error) throw error;
    }
    const gone = [...before.keys()].filter((k) => !now.has(k));
    if (gone.length) removals.push([table, pk, gone]);
    // Izbrisani ključi ostanejo v posnetku, dokler brisanje ne uspe – tako se ob napaki poskusi znova.
    const next = new Map(before);
    for (const r of changed) next.set(keyOf(pk, r), JSON.stringify(r));
    snapshot.set(table, next);
  }
  // Brisanje v obratnem vrstnem redu (otroci pred starši). RLS omeji brisanje na lastne vrstice.
  for (const [table, pk, gone] of removals.reverse()) {
    const groups = new Map<string, string[]>();
    for (const k of gone) {
      const parts = k.split("\u0000");
      const head = pk.length > 1 ? parts[0] : "";
      groups.set(head, [...(groups.get(head) ?? []), parts[pk.length - 1]]);
    }
    for (const [head, vals] of groups) {
      let q = supabase.from(table).delete().in(pk[pk.length - 1], vals);
      if (pk.length > 1) q = q.eq(pk[0], head);
      const { error } = await q;
      if (error) throw error;
    }
    for (const k of gone) snapshot.get(table)!.delete(k);
  }
}
