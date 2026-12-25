/* Pure rules of the polls: who may still vote, what the result says, when a poll ends. */

export type Poll = {
  id: number;
  title: string;
  description: string;
  options: string[] | string;
  ends_at: string | null;
  closed: boolean;
  archived: boolean;
  created_at: string;
  created_by: number;
  creator_name: string;
  vote_count: number;
  eligible_voter_count: number;
};

export type PollDetail = Poll & {
  votes: { option_index: number; count: number }[];
  myVote: number | null;
  comments: { id: number; user_name: string; comment: string; created_at: string }[];
};

export const optionsOf = (poll: Pick<Poll, "options">): string[] => (typeof poll.options === "string" ? JSON.parse(poll.options) : poll.options);

export const isEnded = (poll: Pick<Poll, "closed" | "ends_at">, now = new Date()) => poll.closed || Boolean(poll.ends_at && new Date(poll.ends_at) < now);

export type ResultRow = { index: number; text: string; count: number; percent: number; mine: boolean; leads: boolean };

/** Rows stay in the order of the question, so a new vote never moves them around. */
export function resultRows(detail: PollDetail): { rows: ResultRow[]; total: number } {
  const counts = optionsOf(detail).map((_, index) => detail.votes.find((vote) => vote.option_index === index)?.count || 0);
  const total = counts.reduce((sum, count) => sum + count, 0);
  const most = Math.max(...counts);
  return {
    total,
    rows: optionsOf(detail).map((text, index) => ({ index, text, count: counts[index], percent: total ? Math.round((counts[index] / total) * 100) : 0, mine: detail.myVote === index, leads: total > 0 && counts[index] === most })),
  };
}

export function turnoutWords(voted: number, eligible: number, isGerman: boolean): string {
  if (isGerman) return `${voted} von ${eligible} ${voted === 1 ? "hat" : "haben"} geantwortet`;
  return `${voted} of ${eligible} ${voted === 1 ? "has" : "have"} answered`;
}

/** One sentence for the result: "Vorn liegt …" or "Gleichstand zwischen …". */
export function verdict(rows: ResultRow[], ended: boolean, isGerman: boolean): string {
  const leaders = rows.filter((row) => row.leads);
  if (leaders.length === 0) return isGerman ? "Niemand hat abgestimmt." : "Nobody voted.";
  if (leaders.length === 1) {
    const name = isGerman ? `„${leaders[0].text}“` : `“${leaders[0].text}”`;
    return ended ? (isGerman ? `Die meisten Stimmen hat ${name}.` : `${name} got the most votes.`) : (isGerman ? `Vorn liegt ${name}.` : `${name} is in the lead.`);
  }
  return isGerman ? `Gleichstand: ${leaders.length} Antworten haben gleich viele Stimmen.` : `A tie: ${leaders.length} answers have the same number of votes.`;
}

export type EndChoice = "tomorrow" | "threeDays" | "week" | "never" | "own";

/** Local end of the chosen day; null means the poll runs until somebody ends it. */
export function endFor(choice: EndChoice, own: string, now = new Date()): Date | null {
  if (choice === "never") return null;
  if (choice === "own") return own ? new Date(own) : null;
  const days = { tomorrow: 1, threeDays: 3, week: 7 }[choice];
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 23, 59);
}

export function endWords(endsAt: string | Date, isGerman: boolean): string {
  const text = new Date(endsAt).toLocaleString(isGerman ? "de-DE" : "en-GB", { timeZone: "Europe/Berlin", weekday: "short", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return isGerman ? `${text} Uhr` : text;
}

export function remainingWords(endsAt: string, isGerman: boolean, now = new Date()): string {
  const hours = Math.max(0, (new Date(endsAt).getTime() - now.getTime()) / 3_600_000);
  if (hours < 1) return isGerman ? "Endet in weniger als einer Stunde" : "Ends in less than an hour";
  const days = Math.floor(hours / 24);
  const amount = days > 0 ? days : Math.floor(hours);
  if (isGerman) return `Noch ${amount} ${days > 0 ? (amount === 1 ? "Tag" : "Tage") : (amount === 1 ? "Stunde" : "Stunden")}`;
  return `${amount} ${days > 0 ? "day" : "hour"}${amount === 1 ? "" : "s"} left`;
}
