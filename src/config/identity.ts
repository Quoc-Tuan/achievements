import { normalizeText } from '../lib/normalize';
import params from './identity.params.json';

/**
 * Cấu hình nhận diện account. Nguồn, theo thứ tự ưu tiên:
 *   1. Biến môi trường (GitHub Actions variables / chạy local):
 *        IDENTITY_PATTERNS       "Tuan Le (Optima Lab);re:optima\s+lab"  (ngăn cách bằng ;)
 *        IDENTITY_MATCH_ON       "user" | "all"
 *        IDENTITY_FORCE_MINE     "4155,4154"  (boundId ép là của mình)
 *        IDENTITY_FORCE_NOT_MINE "3999"       (boundId ép không phải của mình)
 *        IDENTITY_COUNT_TIES     "true"
 *   2. src/config/identity.params.json
 *
 * Pattern: văn bản thường (so khớp chuỗi con sau khi bỏ dấu, lowercase, gộp khoảng trắng),
 * hoặc "re:<regex>" áp lên văn bản đã chuẩn hoá.
 */
export type MatchOn = 'user' | 'all';

export interface Identity {
  patterns: RegExp[];
  matchOn: MatchOn;
  forceMine: number[];
  forceNotMine: number[];
  countTies: boolean;
}

export type IdentityParams = {
  patterns: string[];
  matchOn: MatchOn;
  forceMine: number[];
  forceNotMine: number[];
  countTies: boolean;
};

type Env = Record<string, string | undefined>;

const list = (s: string | undefined, sep: string) =>
  s === undefined ? undefined : s.split(sep).map((x) => x.trim()).filter(Boolean);
const ids = (s: string | undefined) => list(s, ',')?.map(Number).filter(Number.isInteger);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function toPattern(src: string): RegExp {
  if (src.startsWith('re:')) return new RegExp(src.slice(3));
  return new RegExp(escapeRe(normalizeText(src)));
}

function parseMatchOn(s: string): MatchOn {
  if (s === 'user' || s === 'all') return s;
  throw new Error(`identity: matchOn phải là "user" hoặc "all", nhận "${s}"`);
}

export function loadIdentity(rawEnv: Env = process.env, p: IdentityParams = params as IdentityParams): Identity {
  // GitHub Actions truyền biến chưa đặt thành chuỗi rỗng: coi như không đặt.
  const env: Env = Object.fromEntries(Object.entries(rawEnv).filter(([, v]) => v !== undefined && v.trim() !== ''));
  const patterns = (list(env.IDENTITY_PATTERNS, ';') ?? p.patterns).map(toPattern);
  if (patterns.length === 0) throw new Error('identity: cần ít nhất 1 pattern (identity.params.json hoặc IDENTITY_PATTERNS)');
  return {
    patterns,
    matchOn: parseMatchOn(env.IDENTITY_MATCH_ON ?? p.matchOn),
    forceMine: ids(env.IDENTITY_FORCE_MINE) ?? p.forceMine,
    forceNotMine: ids(env.IDENTITY_FORCE_NOT_MINE) ?? p.forceNotMine,
    countTies: env.IDENTITY_COUNT_TIES !== undefined ? env.IDENTITY_COUNT_TIES === 'true' : p.countTies,
  };
}

export const identity: Identity = loadIdentity();

export function makeIsMine(id: Pick<Identity, 'patterns' | 'matchOn' | 'forceMine' | 'forceNotMine'>) {
  return (row: { boundId: number; reportedBy: string; reporterName: string | null }): boolean => {
    if (id.forceNotMine.includes(row.boundId)) return false;
    if (id.forceMine.includes(row.boundId)) return true;
    const field = id.matchOn === 'user' ? row.reporterName : row.reportedBy;
    if (!field) return false;
    const text = normalizeText(field);
    return id.patterns.some((p) => p.test(text));
  };
}
