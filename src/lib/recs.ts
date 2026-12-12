/** Recommendations from your people: what they told you to try, who, and how often. Pure, unit tested. */
import type { Person } from './people';

/** The kinds of things people recommend. Stored as text, so adding one here needs no migration. */
export const KINDS = [
  { key: 'movie', label: 'Movies', one: 'Movie' },
  { key: 'tv', label: 'TV Shows', one: 'TV show' },
  { key: 'book', label: 'Books', one: 'Book' },
  { key: 'music', label: 'Music', one: 'Music' },
  { key: 'podcast', label: 'Podcasts', one: 'Podcast' },
  { key: 'game', label: 'Games', one: 'Game' },
] as const;

export type Kind = (typeof KINDS)[number]['key'];

export type Rec = {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  notes: string | null;
  /** The day you finished it; null = still to try. */
  finished_on: string | null;
  created_at: string;
  updated_at: string;
};

/** One time someone recommended it. The same person can recommend something more than once. */
export type Mention = {
  id: string;
  recommendation_id: string;
  person_id: string;
  user_id: string;
  recommended_on: string;
  created_at: string;
};

/** "TV show", "Book"; anything unknown shows as it's stored. */
export function kindLabel(kind: string): string {
  return KINDS.find((k) => k.key === kind)?.one ?? kind;
}

/** Someone who recommended a thing: how many times, and on which days (oldest first). */
export type Recommender = { person: Person; count: number; days: string[]; mentionIds: string[] };

export type RecSummary = {
  rec: Rec;
  /** Every mention, from everyone. */
  count: number;
  /** In the order they first recommended it. */
  recommenders: Recommender[];
  /** The most recent day anyone recommended it ('' if nobody has yet). */
  lastDay: string;
};

function byDayThenCreated(a: Mention, b: Mention): number {
  if (a.recommended_on !== b.recommended_on) return a.recommended_on < b.recommended_on ? -1 : 1;
  return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0;
}

/** Each recommendation with its count and who recommended it. Mentions of people no longer in Flow are skipped. */
export function summarize(recs: Rec[], mentions: Mention[], people: Person[]): RecSummary[] {
  const byPerson = new Map(people.map((p) => [p.id, p]));
  const byRec = new Map<string, Mention[]>();
  for (const m of [...mentions].sort(byDayThenCreated)) {
    if (!byPerson.has(m.person_id)) continue;
    if (!byRec.has(m.recommendation_id)) byRec.set(m.recommendation_id, []);
    byRec.get(m.recommendation_id)!.push(m);
  }
  return recs.map((rec) => {
    const list = byRec.get(rec.id) ?? [];
    const who = new Map<string, Recommender>();
    for (const m of list) {
      const r = who.get(m.person_id) ?? { person: byPerson.get(m.person_id)!, count: 0, days: [], mentionIds: [] };
      r.count += 1;
      r.days.push(m.recommended_on);
      r.mentionIds.push(m.id);
      who.set(m.person_id, r);
    }
    return { rec, count: list.length, recommenders: [...who.values()], lastDay: list.at(-1)?.recommended_on ?? '' };
  });
}

export type RecSort = 'most' | 'newest';

/**
 * Most recommended first (ties: recommended more recently, then A-Z), or newest first (the last
 * time anyone recommended it, or when you added it).
 */
export function sortRecs(list: RecSummary[], sort: RecSort): RecSummary[] {
  const recent = (s: RecSummary) => s.lastDay || s.rec.created_at.slice(0, 10);
  return [...list].sort((a, b) => {
    if (sort === 'most' && a.count !== b.count) return b.count - a.count;
    const ra = recent(a);
    const rb = recent(b);
    if (ra !== rb) return ra < rb ? 1 : -1;
    if (sort === 'newest' && a.count !== b.count) return b.count - a.count;
    return a.rec.title.localeCompare(b.rec.title);
  });
}

export type RecFilter = { kind: string | null; finished: boolean; query: string };

/** One kind (or all), still to try or finished, and matching the search (title or who recommended it). */
export function filterRecs(list: RecSummary[], f: RecFilter): RecSummary[] {
  const q = f.query.trim().toLowerCase();
  return list.filter(
    (s) =>
      (!f.kind || s.rec.kind === f.kind) &&
      !!s.rec.finished_on === f.finished &&
      (!q ||
        s.rec.title.toLowerCase().includes(q) ||
        s.recommenders.some((r) => r.person.name.toLowerCase().includes(q))),
  );
}

/** How many of each kind are still to try (or finished), for the chips. */
export function countByKind(list: RecSummary[], finished: boolean): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of list) {
    if (!!s.rec.finished_on !== finished) continue;
    out[s.rec.kind] = (out[s.rec.kind] ?? 0) + 1;
  }
  return out;
}

const norm = (t: string) => t.trim().replace(/\s+/g, ' ').toLowerCase().replace(/^the /, '');

/** A recommendation you already have with this title and kind ("the office" = "The Office" = "Office"). */
export function findSame(recs: Rec[], kind: string, title: string): Rec | undefined {
  const t = norm(title);
  if (!t) return undefined;
  return recs.find((r) => r.kind === kind && norm(r.title) === t);
}

/** "Sam", "Sam & Alex", "Sam, Alex & Jo", "Sam, Alex & 3 others". */
export function namesList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} & ${names.at(-1)}`;
  return `${names.slice(0, 2).join(', ')} & ${names.length - 2} others`;
}

/** "1 rec", "3 recs". */
export function recsLabel(n: number): string {
  return `${n} ${n === 1 ? 'rec' : 'recs'}`;
}

/** The grey line on the list: "TV show · Sam ×2 & Alex". */
export function recLine(s: RecSummary, showKind: boolean): string {
  const who = namesList(s.recommenders.map((r) => (r.count > 1 ? `${r.person.name} ×${r.count}` : r.person.name)));
  return [showKind ? kindLabel(s.rec.kind) : '', who || 'Nobody yet'].filter(Boolean).join(' · ');
}

/** Everything one person has recommended to you, most recently recommended first. */
export function recsFromPerson(personId: string, summaries: RecSummary[]): { summary: RecSummary; mine: Recommender }[] {
  const out: { summary: RecSummary; mine: Recommender }[] = [];
  for (const s of summaries) {
    const mine = s.recommenders.find((r) => r.person.id === personId);
    if (mine) out.push({ summary: s, mine });
  }
  return out.sort((a, b) => {
    const da = a.mine.days.at(-1)!;
    const db = b.mine.days.at(-1)!;
    return da !== db ? (da < db ? 1 : -1) : a.summary.rec.title.localeCompare(b.summary.rec.title);
  });
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Dec 3" this year, "Dec 3, 2025" another year. */
export function shortDay(day: string, thisYear: string): string {
  const [y, m, d] = day.split('-');
  const s = `${MONTHS[Number(m) - 1]} ${Number(d)}`;
  return y === thisYear ? s : `${s}, ${y}`;
}

/** When someone recommended it: "Dec 3", "Dec 3 & Dec 12", "Today ×2", "Mar 4, 2025 & Dec 3". */
export function daysLabel(days: string[], today: string): string {
  const year = today.slice(0, 4);
  const groups: { day: string; n: number }[] = [];
  for (const day of days) {
    const last = groups.at(-1);
    if (last?.day === day) last.n += 1;
    else groups.push({ day, n: 1 });
  }
  return namesList(
    groups.map((g) => `${g.day === today ? 'Today' : shortDay(g.day, year)}${g.n > 1 ? ` ×${g.n}` : ''}`),
  );
}

/** "Recommended once", "Recommended 3 times by 2 people". */
export function countLine(s: RecSummary): string {
  if (!s.count) return 'Nobody has recommended it yet';
  const times = s.count === 1 ? 'once' : s.count === 2 ? 'twice' : `${s.count} times`;
  const by = s.recommenders.length > 1 ? ` by ${s.recommenders.length} people` : '';
  return `Recommended ${times}${by}`;
}
