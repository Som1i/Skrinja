// Vsi zneski so cela števila v centih (ADR-05). Negativen znesek = odliv.

export type AccountType = "tekoci" | "gotovina" | "prihranki" | "kartica";

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  iban?: string;
  startBalance: number;
  startDate: string; // LLLL-MM-DD
}

export interface CategoryGroup {
  id: string;
  name: string;
}

export interface Goal {
  amount: number;
  by: string; // LLLL-MM
}

export interface Category {
  id: string;
  name: string;
  groupId: string;
  hidden: boolean;
  goal?: Goal;
}

/** Posebna "kategorija" za prejemke, ki gredo v »Še za razporeditev«. */
export const INCOME = "prejemki";

export interface Split {
  categoryId: string | null; // null = nerazvrščeno
  amount: number;
}

export type TxSource = "rocno" | "csv" | "banka";

export interface Transaction {
  id: string;
  accountId: string;
  date: string; // LLLL-MM-DD
  amount: number;
  payee: string;
  memo: string;
  splits: Split[]; // prazno pri prenosih
  status: "nova" | "potrjena";
  source: TxSource;
  externalId?: string; // zgoščena vrstica CSV (za podvojitve)
  transferId?: string; // ID povezane transakcije pri prenosu
  manualCategory?: boolean; // ročna izbira ima prednost pred pravili
  suggestedCategoryId?: string | null; // AI predlog, ko nobeno pravilo ne ustreza (FZ-28)
  receipt?: ReceiptAttachment; // priloga: skeniran račun (FZ-29)
}

export interface ReceiptAttachment {
  text: string; // prepoznano besedilo (OCR)
  image?: string; // pomanjšana slika (data URL), le če jo uporabnik shrani
  time: string; // ISO
}

export type RuleField = "payee" | "memo";
export type RuleOp = "vsebuje" | "je" | "zacne";

export interface Rule {
  id: string;
  field: RuleField;
  op: RuleOp;
  value: string;
  categoryId: string;
}

export interface TotpConfig {
  secret: string; // base32; v produkciji šifrirano z AES-256-GCM
  backupHashes: string[]; // SHA-256 rezervnih kod; uporabljena koda se izbriše
  enabledAt: string; // ISO
}

export interface User {
  username: string; // e-poštni naslov iz Supabase Auth
  name: string;
  totp?: TotpConfig; // dvofaktorska prijava (FZ-34)
}

// ---------- AI pomočnik (FZ-26, FZ-27) ----------

export interface ToolCall {
  name: string;
  args: Record<string, string | number | null>;
  summary: string; // kratek povzetek rezultata
}

export type ActionKind = "prenos" | "transakcija";

export interface ProposedAction {
  id: string;
  kind: ActionKind;
  label: string;
  params: {
    month?: string;
    fromCategoryId?: string;
    toCategoryId?: string;
    amount: number; // centi (pri transakciji predznačeno)
    date?: string;
    payee?: string;
    categoryId?: string | null;
    accountId?: string;
  };
  status: "caka" | "potrjeno" | "zavrnjeno" | "razveljavljeno";
  decidedAt?: string;
  createdTxId?: string;
}

export interface ChatMessage {
  id: string;
  role: "uporabnik" | "pomocnik";
  text: string;
  time: string;
  tools?: ToolCall[];
  txIds?: string[]; // upoštevane transakcije (povezava v odgovoru)
  action?: ProposedAction;
}

export interface Conversation {
  id: string;
  title: string;
  created: string;
  updated: string;
  messages: ChatMessage[];
}

export interface ActionLogEntry {
  id: string;
  time: string;
  label: string;
  actionId: string;
  undone?: boolean;
}

// ---------- Obvestila (FZ-32) ----------

export type NotificationType = "prekoracitev" | "velika" | "narocnina";

export interface NotificationSettings {
  enabled: boolean;
  channel: "webpush" | "ntfy";
  ntfyUrl: string;
  types: Record<NotificationType, boolean>;
  privateMode: boolean; // brez zneskov v obvestilu
  largeThreshold: number; // centi
}

export interface SentNotification {
  id: string;
  key: string; // za preprečevanje podvojenih obvestil
  type: NotificationType;
  time: string;
  title: string;
  body: string;
  channel: "webpush" | "ntfy" | "aplikacija";
  read: boolean;
}

export interface State {
  version: 1;
  user: User;
  accounts: Account[];
  groups: CategoryGroup[];
  categories: Category[];
  transactions: Transaction[];
  assignments: Record<string, Record<string, number>>; // mesec -> kategorija -> dodeljeno
  rules: Rule[];
  settings: {
    aiEnabled: boolean; // profil »ai« (ADR-07)
    monthlySummary: boolean; // FZ-33
  };
  conversations: Conversation[];
  actionLog: ActionLogEntry[];
  subscriptionDecisions: Record<string, "potrjena" | "zavrnjena">; // ključ = normaliziran prejemnik
  notificationSettings: NotificationSettings;
  notifications: SentNotification[];
}
