// Token launch radar — the value model (lib/model.ts).
//
// The question the board answers: if a protocol that records no token issued
// one tomorrow and its record stayed exactly as it is, what would that token
// be worth? The answer is the entry's own claim, built only from the
// snapshot's own figures: TVL, seven-day TVL change, how long the protocol
// has run with no token recorded, its category and how many chains it runs
// on. No protocol name is hardcoded anywhere in this file.
//
// THE MODEL — "launch multiple"
//   implied = TVL x launchMultiple x growth x maturity x breadth x tilt
//
//   launchMultiple — what fraction of locked value a fresh token prices at.
//     Small protocols price on optionality, giants price closer to fees, so
//     the multiple steps down with size: 0.30 below $100M TVL, 0.22 from
//     $100M to $1B, 0.15 above $1B.
//   growth — a protocol whose TVL is compounding is worth more than a
//     shrinking one at the same size. change_7d, clamped to [-30, +80] and
//     scaled by 1.5 points per point, so the factor runs 0.55 (down 30% in
//     a week) to 2.20 (up 80%). Unreported growth counts as flat (1.00).
//   maturity — how long the protocol has run with no token recorded, from
//     listed_at to the snapshot's as_of date. Under 90 days the record is
//     too thin to price (0.75); it rises to 1.00 by two years; past four
//     years it fades 6% a year toward a 0.70 floor, because a launch that
//     has not come in four years is less likely to come at all. No
//     listed_at counts as 0.90.
//   breadth — one extra chain is one extra market for the token:
//     1 + 0.04 per chain beyond the first, capped at 1.20.
//   tilt — a small category tilt: fee-heavy categories (lending, exchanges,
//     derivatives, yield, real-world assets) price a little richer at
//     1.10; hype-led categories (meme, gaming, NFT, social) a little
//     poorer at 0.90; everything else 1.00.
//
// A protocol is PRE-TOKEN when the snapshot records no market cap for a
// token (mcap_usd null) — that is the split the board uses: a token that
// already trades is set aside into the "already trading" reference list and
// never takes a ranked row. A pre-token protocol is RANKABLE when it is not
// a wrapped, staked or bridged product of something that trades: its
// category is not Bridge, Canonical Bridge, Liquid Staking, Liquid
// Restaking, Restaked BTC or CEX, its name carries no whole word wrapped,
// staked or staking, does not end in a version marker (a space followed by
// V2, v2, 2.0 or the like) and does not begin with an exchange's name.
// The board ranks the whole watchlist plus the 160 highest-TVL rankable
// pre-token protocols below the snapshot's floor ($50M); if fewer than 160
// sit below the floor, the shortfall is filled from the next highest-TVL
// rankable pre-token protocols outside the watchlist, so the board is
// always 200 rows.
//
// Farm plans are generated from the same figures: the category picks the
// action, the first chain picks the gas budget, TVL picks the position
// size, and age picks the holding horizon. Every step names what it costs
// and how long it takes.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ModelConstants {
  /** The multiple's three size bands, in whole dollars of TVL. */
  bandSmall: number;
  bandLarge: number;
  multSmall: number;
  multMid: number;
  multLarge: number;
  /** Points of factor per point of 7-day change, and the clamp on the change. */
  growthScale: number;
  growthMin: number;
  growthMax: number;
  /** Maturity curve: days to full weight, years before fade, fade per year, floor. */
  maturityThinDays: number;
  maturityFullDays: number;
  maturityFadeYears: number;
  maturityFade: number;
  maturityFloor: number;
  maturityThin: number;
  maturityUnknown: number;
  /** Breadth: factor per extra chain, and its cap. */
  breadthPerChain: number;
  breadthCap: number;
}

export const MODEL: ModelConstants = {
  bandSmall: 100_000_000,
  bandLarge: 1_000_000_000,
  multSmall: 0.3,
  multMid: 0.22,
  multLarge: 0.15,
  growthScale: 0.015,
  growthMin: -30,
  growthMax: 80,
  maturityThinDays: 90,
  maturityFullDays: 730,
  maturityFadeYears: 4,
  maturityFade: 0.94,
  maturityFloor: 0.7,
  maturityThin: 0.75,
  maturityUnknown: 0.9,
  breadthPerChain: 0.04,
  breadthCap: 1.2,
};

export const MODEL_VERSION = 'launch-multiple-1';
export const MODEL_NAME = 'Launch Multiple';
export const BOARD_ROWS = 200;
export const EARLY_ROWS = 160;
export const LIVE_ROWS = 24;

export interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

export interface RadarRow extends BoardRow {
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  watchlist: boolean;
  launch_multiple: number;
  growth_mult: number;
  maturity_mult: number;
  breadth_mult: number;
  category_tilt: number;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
}

export interface RadarData {
  as_of: string;
  floor_usd: number;
  model_name: string;
  model_version: string;
  model_note: string;
  rows: RadarRow[];
  live: LiveRow[];
  total_implied_usd: number;
  watchlist_count: number;
}

export class SnapshotError extends Error {}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** Whole days from listed_at to as_of, or null when either is missing. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (!listedAt) return null;
  const ms = Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(ms) || ms < 0) return null;
  return Math.floor(ms / 86_400_000);
}

/** True when the snapshot records no token market cap: the token, if any, does not trade. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null;
}

const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const EXCHANGE_NAMES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_TAIL = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** True when a pre-token protocol is a launch candidate in its own right, not a wrapped, staked or bridged product of something that already trades. */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSION_TAIL.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_NAMES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

export function launchMultiple(tvl: number, m: ModelConstants = MODEL): number {
  if (tvl < m.bandSmall) return m.multSmall;
  if (tvl < m.bandLarge) return m.multMid;
  return m.multLarge;
}

export function growthMult(change7d: number | null, m: ModelConstants = MODEL): number {
  if (change7d === null || !Number.isFinite(change7d)) return 1;
  return 1 + clamp(change7d, m.growthMin, m.growthMax) * m.growthScale;
}

export function maturityMult(age: number | null, m: ModelConstants = MODEL): number {
  if (age === null) return m.maturityUnknown;
  if (age < m.maturityThinDays) return m.maturityThin;
  if (age < m.maturityFullDays) {
    return m.maturityThin + (1 - m.maturityThin) * ((age - m.maturityThinDays) / (m.maturityFullDays - m.maturityThinDays));
  }
  const fadeYears = age / 365 - m.maturityFadeYears;
  if (fadeYears <= 0) return 1;
  return Math.max(m.maturityFloor, Math.pow(m.maturityFade, fadeYears));
}

export function breadthMult(chains: string[], m: ModelConstants = MODEL): number {
  return Math.min(m.breadthCap, 1 + m.breadthPerChain * Math.max(0, chains.length - 1));
}

const RICH_CATEGORIES = new Set([
  'Lending',
  'Dexs',
  'Derivatives',
  'Yield',
  'Yield Aggregator',
  'RWA',
  'CDP',
  'Leveraged Farming',
  'Options',
  'Perps',
  'Prediction Market',
  'Uncollateralized Lending',
]);
const THIN_CATEGORIES = new Set(['Meme', 'Gaming', 'NFT Marketplace', 'NFT Lending', 'Social', 'SoFi']);

export function categoryTilt(category: string | null): number {
  if (category === null) return 1;
  if (RICH_CATEGORIES.has(category)) return 1.1;
  if (THIN_CATEGORIES.has(category)) return 0.9;
  return 1;
}

export interface ImpliedBreakdown {
  implied: number;
  multiple: number;
  growth: number;
  maturity: number;
  breadth: number;
  tilt: number;
  age: number | null;
}

/** The model's whole claim for one protocol, from the snapshot's figures only. */
export function impliedValue(p: SnapshotProtocol, asOf: string, m: ModelConstants = MODEL): ImpliedBreakdown {
  const multiple = launchMultiple(p.tvl_usd, m);
  const growth = growthMult(p.change_7d, m);
  const age = ageDays(asOf, p.listed_at);
  const maturity = maturityMult(age, m);
  const breadth = breadthMult(p.chains, m);
  const tilt = categoryTilt(p.category);
  const implied = Math.max(1, Math.round(p.tvl_usd * multiple * growth * maturity * breadth * tilt));
  return { implied, multiple, growth, maturity, breadth, tilt, age };
}

// --- Farm plans -------------------------------------------------------------

const GAS_USD: Record<string, number> = {
  Ethereum: 12,
  Solana: 0.05,
  Base: 1,
  Arbitrum: 1,
  Optimism: 1,
  'BNB Chain': 0.5,
  Polygon: 0.5,
  Avalanche: 0.5,
  Unichain: 1,
  Sonic: 0.5,
  Hyperliquid: 0.05,
};

function gasFor(chain: string): number {
  return GAS_USD[chain] ?? 3;
}

function money(n: number): string {
  return n >= 1 ? `$${Math.round(n)}` : `$${n.toFixed(2)}`;
}

/** The protocol's core action, picked from its category — never from its name. */
function coreAction(category: string | null): { verb: string; what: string; cadence: string } {
  switch (category) {
    case 'Lending':
    case 'Uncollateralized Lending':
      return { verb: 'Supply', what: 'supply a stablecoin or blue-chip asset to the lending market and borrow a small amount against it', cadence: 'keep the loan-to-value under 50% so a price dip cannot liquidate you' };
    case 'Dexs':
      return { verb: 'Swap and provide liquidity', what: 'swap a small amount through the exchange and add liquidity to its deepest pool', cadence: 'leave the position in for the full holding window so volume fees and any points accrue' };
    case 'Derivatives':
    case 'Perps':
    case 'Options':
      return { verb: 'Trade a small position', what: 'open a small perpetual or options position with 2x leverage at most', cadence: 'close it within a week and reopen monthly rather than holding a leveraged position open' };
    case 'Yield':
    case 'Yield Aggregator':
      return { verb: 'Deposit into the vault', what: 'deposit into the highest-TVL yield vault and let the strategy compound', cadence: 'leave the deposit untouched for the holding window; compounding beats hopping between vaults' };
    case 'RWA':
      return { verb: 'Buy a tokenised position', what: 'buy a small tokenised real-world-asset position and hold it in your wallet', cadence: 'hold through at least one yield distribution cycle, about 30 days' };
    case 'CDP':
      return { verb: 'Mint against collateral', what: 'lock collateral and mint a small amount of the protocol-issued stable asset', cadence: 'keep the collateral ratio above 200% and top it up if the market falls' };
    case 'Bridge':
    case 'Canonical Bridge':
      return { verb: 'Bridge a small amount', what: 'bridge a small amount across the route the protocol serves and back again', cadence: 'repeat the round trip once a month; bridging volume is the activity that counts' };
    case 'Liquid Staking':
    case 'Liquid Restaking':
      return { verb: 'Stake and hold the receipt', what: 'stake a small amount and hold the liquid receipt token in your wallet', cadence: 'hold the receipt token for the full window instead of selling it on' };
    default:
      return { verb: 'Use the app weekly', what: 'use the protocol’s main feature once a week with a small position', cadence: 'stay active every week for the full window; a single visit rarely counts' };
  }
}

function positionSize(tvl: number): number {
  if (tvl >= 1_000_000_000) return 250;
  if (tvl >= 100_000_000) return 100;
  return 50;
}

function horizonDays(age: number | null): number {
  if (age === null) return 60;
  if (age < 180) return 90;
  if (age < 730) return 60;
  return 30;
}

/** Four concrete farm steps for one protocol, each naming what it costs and how long it takes. */
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = p.chains[0] ?? 'Ethereum';
  const gas = gasFor(chain);
  const size = positionSize(p.tvl_usd);
  const horizon = horizonDays(age);
  const action = coreAction(p.category);
  const chainList = p.chains.slice(0, 3).join(', ');
  return [
    `Set up on ${chain} first: fund a fresh wallet with ${money(size + 25)} in stablecoins plus ${money(Math.max(gas * 4, 1))} for gas, then bridge to ${chain} if your funds sit elsewhere — bridging takes about 15 minutes and costs roughly ${money(gas * 2)} in fees.`,
    `${action.verb} with ${money(size)}: ${action.what} on ${p.name} (${chainList}). Expect about ${money(gas)} in gas for the deposit transaction and 10 minutes to confirm the position shows up in the app.`,
    `Stay active for ${horizon} days: repeat the core action once a week, about 20 minutes each time, and ${action.cadence}. Each repeat costs roughly ${money(gas)} in gas, so budget about ${money(gas * Math.ceil(horizon / 7))} in total for the window.`,
    `Track the launch: check the protocol’s announcements once a week (5 minutes) and keep ${money(25)} spare for a claim transaction. If a token is announced, claim inside the first two weeks — late claims are the ones that get cut off — and never pay anyone to claim for you.`,
  ];
}

// --- Board ------------------------------------------------------------------

function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

export interface BoardSummary {
  board: BoardRow[];
  radar: RadarData;
  belowFloor: number;
  filledFromAbove: number;
}

/** Build the 200-row board and the dashboard's data from one snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): BoardSummary {
  const watch = new Set(snapshot.watchlist);
  const byId = bySlug(snapshot.protocols);
  const rankable = snapshot.protocols.filter(isRankable);
  const watchRows = rankable.filter((p) => watch.has(p.slug));
  // The 160 early rows: highest-TVL rankable pre-token protocols below the
  // floor that the watchlist does not name; fill any shortfall from the
  // next highest-TVL rankable protocols outside the watchlist.
  const belowFloor = rankable
    .filter((p) => !watch.has(p.slug) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd);
  const early = belowFloor.slice(0, EARLY_ROWS);
  let filledFromAbove = 0;
  if (early.length < EARLY_ROWS) {
    const taken = new Set(early.map((p) => p.slug));
    const rest = rankable
      .filter((p) => !watch.has(p.slug) && !taken.has(p.slug))
      .sort((a, b) => b.tvl_usd - a.tvl_usd);
    for (const p of rest) {
      if (early.length >= EARLY_ROWS) break;
      early.push(p);
      filledFromAbove += 1;
    }
  }
  const picked = [...watchRows, ...early];
  const scored: RadarRow[] = picked.map((p) => {
    const v = impliedValue(p, snapshot.as_of, model);
    return {
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd: v.implied,
      farm_steps: farmSteps(p, v.age),
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      age_days: v.age,
      watchlist: watch.has(p.slug),
      launch_multiple: v.multiple,
      growth_mult: v.growth,
      maturity_mult: v.maturity,
      breadth_mult: v.breadth,
      category_tilt: v.tilt,
    };
  });
  // Rank by implied value, ties broken by TVL then slug, so the order is
  // fully deterministic; then force the values strictly decreasing so the
  // board is a ranking, not a tie.
  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  for (let i = 0; i < scored.length; i += 1) {
    scored[i].rank = i + 1;
    if (i > 0 && scored[i].implied_value_usd >= scored[i - 1].implied_value_usd) {
      scored[i].implied_value_usd = Math.max(1, scored[i - 1].implied_value_usd - 1);
    }
  }
  const board: BoardRow[] = scored.map((r) => ({
    slug: r.slug,
    name: r.name,
    rank: r.rank,
    implied_value_usd: r.implied_value_usd,
    farm_steps: r.farm_steps,
  }));
  const live: LiveRow[] = snapshot.protocols
    .filter((p) => p.mcap_usd !== null)
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd as number }));
  const total = scored.reduce((s, r) => s + r.implied_value_usd, 0);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    model_name: MODEL_NAME,
    model_version: MODEL_VERSION,
    model_note:
      'implied = TVL x launch multiple (0.30 / 0.22 / 0.15 by size) x growth (7-day TVL change, clamped) x maturity (time listed with no token recorded) x breadth (chains) x category tilt. Pre-token means the snapshot records no token market cap; protocols whose token already trades are listed separately, never ranked.',
    rows: scored,
    live,
    total_implied_usd: total,
    watchlist_count: snapshot.watchlist.length,
  };
  return { board, radar, belowFloor: belowFloor.length, filledFromAbove };
}

/** The dashboard's data as one script: window.RADAR, byte-deterministic. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}

/** Parse and minimally validate the sealed snapshot. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot is not JSON');
  }
  const s = raw as Snapshot;
  if (!s || typeof s.as_of !== 'string' || !Array.isArray(s.protocols) || !Array.isArray(s.watchlist)) {
    throw new SnapshotError('snapshot is missing as_of, protocols or watchlist');
  }
  for (const p of s.protocols) {
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number') {
      throw new SnapshotError('a protocol is missing slug, name or tvl_usd');
    }
  }
  return s;
}

/** The gate's own shape, checked before anything is written: null means the board passes. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, not 100 to 4000`;
  const slugs = new Set<string>();
  const ranks = new Set<number>();
  let prev = Number.POSITIVE_INFINITY;
  let allEqual = board.length > 1;
  for (const row of board) {
    if (slugs.has(row.slug)) return `slug ${row.slug} appears twice`;
    slugs.add(row.slug);
    if (!bySlug(snapshot.protocols).has(row.slug)) return `slug ${row.slug} is not in the snapshot`;
    if (!Number.isInteger(row.rank) || row.rank < 1) return `rank ${row.rank} is not a positive whole number`;
    if (ranks.has(row.rank)) return `rank ${row.rank} appears twice`;
    ranks.add(row.rank);
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd < 1 || row.implied_value_usd > 1e14) {
      return `implied value ${row.implied_value_usd} is out of range`;
    }
    if (row.implied_value_usd > prev) return `implied value rises at rank ${row.rank}`;
    if (prev !== Number.POSITIVE_INFINITY && row.implied_value_usd !== prev) allEqual = false;
    prev = row.implied_value_usd;
    if (!Array.isArray(row.farm_steps) || row.farm_steps.length < 3 || row.farm_steps.length > 12) {
      return `row ${row.slug} holds ${row.farm_steps?.length ?? 0} farm steps, not 3 to 12`;
    }
    for (const step of row.farm_steps) {
      const n = step.trim().length;
      if (n < 20 || n > 600) return `row ${row.slug} has a farm step of ${n} characters, not 20 to 600`;
    }
  }
  for (let r = 1; r <= board.length; r += 1) if (!ranks.has(r)) return `rank ${r} is missing`;
  if (allEqual) return 'every implied value is the same: the board ranks nothing';
  for (const w of snapshot.watchlist) if (!slugs.has(w)) return `watchlist slug ${w} is missing`;
  return null;
}
