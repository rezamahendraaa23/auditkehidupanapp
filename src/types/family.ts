import type {
  Category,
  PaydayHolidayPolicy,
  RecurringBill,
  SavingsGoal,
  Transaction,
} from './finance';

/** Which books the app shows: the user's own, or the family's shared ones */
export type WorkspaceMode = 'personal' | 'family';

/** pengelola sets budgets, categories, bills and goals; anggota only records money */
export type FamilyRole = 'pengelola' | 'anggota';

export interface FamilyMember {
  id: string;
  name: string;
  role: FamilyRole;
  /**
   * Their own pay date. Only used when they earn and the family runs on 'each'; kept so
   * a switch of mode needs no re-entry.
   */
  payday: number;
  paydayHolidayPolicy: PaydayHolidayPolicy;
  /** false: no salary of their own (they spend from the family pot). Missing = true. */
  earns?: boolean;
  color: string;
  joinedAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/** What one device needs to reach the family's books. Kept on the device only. */
export interface FamilyLink {
  familyId: string;
  familyName: string;
  /** The pengelola's Apps Script /exec URL; the family's sheet tabs live there */
  endpointUrl: string;
  familyKey: string;
  myMemberId: string;
  role: FamilyRole;
  joinedAt: string;
}

/** Settings the whole family shares (set by the pengelola) */
/**
 * single: one family pay date, one pot, one period for everyone.
 * each: every earner keeps their own period; the family view still runs on familyPayday.
 */
export type FamilyPayMode = 'single' | 'each';

export interface FamilySharedSettings {
  familyName: string;
  /** Missing = 'single' */
  payMode?: FamilyPayMode;
  /** The family's pay date (1 to 28), chosen by the pengelola */
  familyPayday?: number;
  familyPaydayPolicy?: PaydayHolidayPolicy;
  savingsTargetPercent: number;
  savingsTargetBase: 'all_income' | 'salary_only';
  updatedAt: string;
}

/** Body sent with action "familyPush" and returned by "familyPull" */
export interface FamilySyncPayload {
  schemaVersion: number;
  familyId: string;
  /** Set by the server on familyPull / familyJoin (from Kel_Meta); ignored on push */
  familyName?: string;
  exportedAt: string;
  /** Sender; the server drops changes from a removed member */
  memberId: string;
  transactions: Transaction[];
  members: FamilyMember[];
  /** Only stored when the request also carries the pengelola's SYNC_KEY */
  categories?: Category[];
  savingsGoals?: SavingsGoal[];
  recurringBills?: RecurringBill[];
  settings?: FamilySharedSettings;
}

/** Decoded invite: everything a member needs to join */
export interface FamilyInvite {
  v: 1;
  familyId: string;
  familyName: string;
  endpointUrl: string;
  familyKey: string;
}

/** Member filter for the family screens: everyone, or one member's own period */
export type FamilyView = 'all' | string;

/** The family book as kept on this device */
export interface FamilyStore {
  link: FamilyLink;
  members: FamilyMember[];
  transactions: Transaction[];
  categories: Category[];
  savingsGoals: SavingsGoal[];
  recurringBills: RecurringBill[];
  shared: FamilySharedSettings;
  /** Device-local, like the personal book's settings of the same name */
  defaultExpenseCategoryId: string;
  periodClosePendingTriggerId: string | null;
  /** Salaries whose "Tutup periode lalu" this device already offered (device-local) */
  offeredCloseIds?: string[];
  /** Family data version the pengelola's Apps Script answers with (missing: too old) */
  serverSchema?: number;
  dirtySince: string | null;
  lastSyncedAt: string | null;
}
