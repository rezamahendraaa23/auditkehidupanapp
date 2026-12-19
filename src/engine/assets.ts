import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { SHARES_PER_LOT, type SavingsAssetKind, type SavingsGoal, type Transaction } from '../types/finance';

/** The one holding of a gold goal */
export const GOLD_SYMBOL = 'EMAS';

const TROY_OUNCE_GRAMS = 31.1034768;

export function goalAssetKind(goal: SavingsGoal | null | undefined): SavingsAssetKind {
  return goal?.assetKind === 'gold' || goal?.assetKind === 'stock' ? goal.assetKind : 'cash';
}

/** "bbca", " BBCA.JK " -> "BBCA". Empty when it cannot be an IDX code. */
export function normalizeTicker(raw: string): string {
  const s = raw.trim().toUpperCase().replace(/\.JK$/, '');
  return /^[A-Z]{4}$/.test(s) ? s : '';
}

export function quoteKey(kind: SavingsAssetKind, symbol: string): string {
  return kind === 'gold' ? 'GOLD' : `STOCK:${symbol}`;
}

/** Money worth of `qty` (grams of gold, lots of shares) at `price` (per gram, per share) */
export function assetWorth(kind: SavingsAssetKind, qty: number, price: number): number {
  return Math.round(kind === 'stock' ? qty * SHARES_PER_LOT * price : qty * price);
}

export interface Holding {
  symbol: string;
  /** Grams of gold or lots of shares */
  qty: number;
  /** Money put in */
  cost: number;
}

/**
 * What a gold or stock goal holds, from its savings. A saving without asset details (made
 * before the goal held gold or shares, or by an older app) counts as money only.
 */
export function computeHoldings(goal: SavingsGoal, transactions: Transaction[]): {
  holdings: Holding[];
  /** Money in the goal that is not tied to any holding */
  cashOnly: number;
} {
  const kind = goalAssetKind(goal);
  const bySymbol = new Map<string, Holding>();
  let cashOnly = Math.max(0, goal.initialSaved);
  for (const tx of transactions) {
    if (tx.deletedAt || tx.type !== 'saving' || tx.goalId !== goal.id) continue;
    const symbol =
      kind === 'gold' ? GOLD_SYMBOL : kind === 'stock' ? normalizeTicker(tx.assetSymbol ?? '') : '';
    const qty = typeof tx.assetQty === 'number' && tx.assetQty > 0 ? tx.assetQty : 0;
    if (!symbol || qty <= 0) {
      cashOnly += tx.amount;
      continue;
    }
    const h = bySymbol.get(symbol) ?? { symbol, qty: 0, cost: 0 };
    h.qty += qty;
    h.cost += tx.amount;
    bySymbol.set(symbol, h);
  }
  const holdings = [...bySymbol.values()].sort((a, b) => b.cost - a.cost);
  return { holdings, cashOnly };
}

export interface ValuedHolding extends Holding {
  /** Today's price per gram or share; null when none could be fetched */
  price: number | null;
  /** At today's price, or what was put in when there is no price */
  value: number;
  gain: number | null;
  gainPercent: number | null;
}

export interface GoalValuation {
  kind: SavingsAssetKind;
  rows: ValuedHolding[];
  cashOnly: number;
  /** Money put in */
  cost: number;
  /** Worth today: holdings at today's price plus the plain money */
  value: number;
  /** Every holding has a price */
  fullyPriced: boolean;
}

/** A gold or stock goal at today's prices (`priceOf` gives null when unknown) */
export function valueGoal(
  goal: SavingsGoal,
  transactions: Transaction[],
  priceOf: (key: string) => number | null
): GoalValuation {
  const kind = goalAssetKind(goal);
  const { holdings, cashOnly } = computeHoldings(goal, transactions);
  let fullyPriced = true;
  const rows = holdings.map((h): ValuedHolding => {
    const price = priceOf(quoteKey(kind, h.symbol));
    if (price === null) fullyPriced = false;
    const value = price === null ? h.cost : assetWorth(kind, h.qty, price);
    const gain = price === null ? null : value - h.cost;
    return {
      ...h,
      price,
      value,
      gain,
      gainPercent: gain === null || h.cost <= 0 ? null : (gain / h.cost) * 100,
    };
  });
  const cost = cashOnly + holdings.reduce((s, h) => s + h.cost, 0);
  const value = cashOnly + rows.reduce((s, r) => s + r.value, 0);
  return { kind, rows, cashOnly, cost, value, fullyPriced };
}

// ---------------------------------------------------------------------------
// Prices
// ---------------------------------------------------------------------------

export type QuoteSource = 'antam_buyback' | 'gold_spot' | 'idx';

export interface AssetQuote {
  /** Per gram of gold, per share of stock, in Rupiah */
  price: number;
  /** When the source last priced it */
  pricedAt: string;
  /** When this device fetched it */
  fetchedAt: string;
  source: QuoteSource;
  /** Company name, for stocks */
  name?: string;
}

const CACHE_KEY = 'reka.assetQuotes.v1';
/** Prices fetched this recently are used as they are */
export const QUOTE_FRESH_MS = 15 * 60 * 1000;

const ANTAM_BUYBACK_URL = 'https://butik.emasantam.id/api/public/prices/buyback';
const YAHOO_CHART = 'https://query1.finance.yahoo.com/v8/finance/chart/';

async function getJson(url: string): Promise<unknown> {
  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.request({
      url,
      method: 'GET',
      headers: { Accept: 'application/json' },
      connectTimeout: 12000,
      readTimeout: 15000,
    });
    if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`);
    return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  }
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function row(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function positive(v: unknown): number | null {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Antam's buyback price per gram: what selling the gold would bring in today */
export function parseAntamBuyback(body: unknown): { price: number; pricedAt: string } | null {
  const data = row(row(body)?.data);
  const price = positive(data?.current_price);
  if (!data || !price) return null;
  const stamp = typeof data.last_update === 'string' ? data.last_update : String(data.date ?? '');
  // "2026-12-19 06:32:20" is Jakarta time
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(stamp)
    ? `${stamp.replace(' ', 'T')}+07:00`
    : /^\d{4}-\d{2}-\d{2}$/.test(stamp)
      ? `${stamp}T00:00:00+07:00`
      : new Date().toISOString();
  return { price: Math.round(price), pricedAt: new Date(iso).toISOString() };
}

/** Last price on a Yahoo Finance chart reply */
export function parseYahooChart(body: unknown): { price: number; pricedAt: string; name?: string } | null {
  const results = row(row(body)?.chart)?.result;
  const meta = row(Array.isArray(results) ? row(results[0])?.meta : null);
  const price = positive(meta?.regularMarketPrice);
  if (!meta || !price) return null;
  const t = positive(meta.regularMarketTime);
  const name =
    typeof meta.longName === 'string' ? meta.longName : typeof meta.shortName === 'string' ? meta.shortName : undefined;
  return {
    price,
    pricedAt: t ? new Date(t * 1000).toISOString() : new Date().toISOString(),
    ...(name ? { name } : {}),
  };
}

async function yahoo(symbol: string) {
  return parseYahooChart(await getJson(`${YAHOO_CHART}${encodeURIComponent(symbol)}?range=1d&interval=1d`));
}

export async function fetchGoldQuote(): Promise<AssetQuote | null> {
  const fetchedAt = new Date().toISOString();
  try {
    const antam = parseAntamBuyback(await getJson(ANTAM_BUYBACK_URL));
    if (antam) return { ...antam, fetchedAt, source: 'antam_buyback' };
  } catch {
    // fall through to the world price
  }
  try {
    const [usdOunce, idrUsd] = await Promise.all([yahoo('GC=F'), yahoo('IDR=X')]);
    if (usdOunce && idrUsd) {
      return {
        price: Math.round((usdOunce.price * idrUsd.price) / TROY_OUNCE_GRAMS),
        pricedAt: usdOunce.pricedAt,
        fetchedAt,
        source: 'gold_spot',
      };
    }
  } catch {
    // no price this time
  }
  return null;
}

export async function fetchStockQuote(ticker: string): Promise<AssetQuote | null> {
  const symbol = normalizeTicker(ticker);
  if (!symbol) return null;
  try {
    const q = await yahoo(`${symbol}.JK`);
    if (!q) return null;
    return { ...q, price: Math.round(q.price), fetchedAt: new Date().toISOString(), source: 'idx' };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Device cache shared by every screen
// ---------------------------------------------------------------------------

type QuoteMap = Record<string, AssetQuote>;

function readCache(): QuoteMap {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return row(parsed) ? (parsed as QuoteMap) : {};
  } catch {
    return {};
  }
}

let quotes: QuoteMap = typeof localStorage === 'undefined' ? {} : readCache();
const listeners = new Set<() => void>();
const inFlight = new Map<string, Promise<AssetQuote | null>>();

export function subscribeQuotes(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getQuotes(): QuoteMap {
  return quotes;
}

function storeQuote(key: string, q: AssetQuote) {
  quotes = { ...quotes, [key]: q };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(quotes));
  } catch {
    // a full storage only loses the cache
  }
  listeners.forEach((fn) => fn());
}

/**
 * Fetches the price behind `key` ("GOLD" or "STOCK:BBCA") unless a fresh one is cached.
 * Resolves to the newest price known, fetched or cached, or null when there is none.
 */
export function refreshQuote(key: string, force = false): Promise<AssetQuote | null> {
  const cached = quotes[key];
  if (!force && cached && Date.now() - Date.parse(cached.fetchedAt) < QUOTE_FRESH_MS) {
    return Promise.resolve(cached);
  }
  const running = inFlight.get(key);
  if (running) return running;
  const job = (key === 'GOLD' ? fetchGoldQuote() : fetchStockQuote(key.replace(/^STOCK:/, '')))
    .then((q) => {
      if (q) storeQuote(key, q);
      return q ?? quotes[key] ?? null;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

export function quoteSourceLabel(q: AssetQuote): string {
  return q.source === 'antam_buyback'
    ? 'harga buyback Antam'
    : q.source === 'gold_spot'
      ? 'harga emas dunia'
      : 'harga BEI, bisa telat beberapa menit';
}
