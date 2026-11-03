// Vsi zneski so cela števila v centih (ADR-05). Negativen znesek = odliv.

export type AccountType = "tekoci" | "gotovina" | "prihranki" | "kartica";

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  iban?: string;
  startBalance: number;
  startDate: string; // LLLL-MM-DD
  source: "rocno" | "banka";
  connectionId?: string;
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
  externalId?: string; // ID banke ali zgoščena vrstica CSV (za podvojitve)
  transferId?: string; // ID povezane transakcije pri prenosu
  manualCategory?: boolean; // ročna izbira ima prednost pred pravili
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

export type BankName = "OTP banka" | "NLB" | "Delavska hranilnica" | "Intesa Sanpaolo";

export interface BankConnection {
  id: string;
  bank: BankName;
  status: "aktivna" | "potekla" | "napaka";
  consentId: string;
  consentUntil: string; // LLLL-MM-DD
  lastSync?: string; // ISO čas
  tokenEncrypted: string; // v prototipu le prikaz, da žeton obstaja
}

export interface SyncLogEntry {
  id: string;
  time: string; // ISO
  connectionId: string;
  bank: BankName;
  result: "uspeh" | "napaka" | "opozorilo";
  newCount: number;
  skipped: number;
  attempts: number;
  message?: string;
}

/** Transakcija, ki "čaka" na strani simulirane banke. */
export interface FeedTx {
  bankTxId: string;
  bankAccountKey: string; // id računa v aplikaciji
  date: string;
  amount: number;
  payee: string;
  memo: string;
}

export interface User {
  username: string;
  name: string;
  salt: string;
  passwordHash: string;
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
  connections: BankConnection[];
  syncLog: SyncLogEntry[];
  bankFeed: FeedTx[];
  settings: {
    simulateOutage: boolean;
  };
}
