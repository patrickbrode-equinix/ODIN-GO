import type { MeetingTopic } from "../../api/operations";

/* Meeting notes: grouping, search and names. Pure functions, used by the page and the tests. */

/** "Muster, Anna" is how the shift plan stores names; people read "Anna Muster". */
export function spokenName(name: string): string {
  const [last, first, ...rest] = name.split(",").map((part) => part.trim());
  return first && rest.length === 0 ? `${first} ${last}` : name.trim();
}

export function initialsOf(name: string): string {
  const words = spokenName(name).replace(/\(.*?\)/g, " ").split(/\s+/).filter((word) => /^\p{L}/u.test(word));
  if (words.length === 0) return "?";
  return `${words[0][0]}${words.length > 1 ? words[words.length - 1][0] : ""}`.toLocaleUpperCase("de-DE");
}

/** Every word of the search must occur somewhere in the topic: title, person or text. */
export function findTopics(topics: MeetingTopic[], search: string): MeetingTopic[] {
  const words = search.toLocaleLowerCase("de-DE").split(/\s+/).filter(Boolean);
  if (words.length === 0) return topics;
  return topics.filter((topic) => {
    const text = [topic.title, ...topic.entries.flatMap((entry) => [spokenName(entry.speakerName), entry.body])].join(" ").toLocaleLowerCase("de-DE");
    return words.every((word) => text.includes(word));
  });
}

/** One group per meeting day, the latest first. */
export function groupByMeeting(topics: MeetingTopic[]): Array<{ date: string; topics: MeetingTopic[] }> {
  const groups = new Map<string, MeetingTopic[]>();
  for (const topic of topics) groups.set(topic.meetingDate, [...(groups.get(topic.meetingDate) || []), topic]);
  return [...groups].sort(([a], [b]) => b.localeCompare(a)).map(([date, list]) => ({ date, topics: list }));
}

export function localDay(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** What stays visible of a long topic: the first contribution (what it is about) and the latest ones. */
export function visibleEntries<T>(entries: T[], all: boolean, latest = 3): { shown: T[]; hidden: number } {
  if (all || entries.length <= latest + 2) return { shown: entries, hidden: 0 };
  return { shown: [entries[0], ...entries.slice(-latest)], hidden: entries.length - latest - 1 };
}
