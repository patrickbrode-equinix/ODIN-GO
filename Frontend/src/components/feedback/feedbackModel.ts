import type { Tone, Words } from "../operations/opsModel";

export type FeedbackType = "Bug" | "Verbesserung";
export type FeedbackStatus = "open" | "in_progress" | "done";
export type FeedbackEntry = {
  id: number;
  type: FeedbackType;
  title: string;
  description: string;
  senderName: string | null;
  senderEmail: string | null;
  screenshotName?: string | null;
  status: FeedbackStatus;
  adminComment?: string | null;
  statusUpdatedBy?: string | null;
  statusUpdatedAt?: string | null;
  archivedAt?: string | null;
  createdAt: string;
};

export type Stage = "sent" | "seen" | "working" | "done";
export const STAGES: Stage[] = ["sent", "seen", "working", "done"];
export const STAGE_WORDS: Record<Stage, Words & { tone: Tone }> = {
  sent: { de: "Angekommen", en: "Received", tone: "neutral" },
  seen: { de: "Wir haben es gesehen", en: "We have seen it", tone: "info" },
  working: { de: "In Arbeit", en: "In progress", tone: "warning" },
  done: { de: "Erledigt", en: "Done", tone: "good" },
};
export const TYPE_WORDS: Record<FeedbackType, Words> = {
  Bug: { de: "Problem", en: "Problem" },
  Verbesserung: { de: "Idee", en: "Idea" },
};

/** "open" with an answer means somebody has read it; without an answer it has only arrived. */
export function stageOf(entry: Pick<FeedbackEntry, "status" | "adminComment">): Stage {
  if (entry.status === "done") return "done";
  if (entry.status === "in_progress") return "working";
  return entry.adminComment ? "seen" : "sent";
}

/** The server appends technical details to the text. Readers see their own words, details stay separate. */
export function splitDescription(text: string): { text: string; page: string | null } {
  const at = text.lastIndexOf("\n\nKontext:\n");
  if (at < 0) return { text, page: null };
  const page = text.slice(at).match(/- Route: (.*)/)?.[1]?.trim();
  return { text: text.slice(0, at), page: page && page !== "-" ? page : null };
}

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export function imageProblem(file: { type: string; size: number }): Words | null {
  if (!IMAGE_TYPES.includes(file.type)) return { de: "Das ist kein passendes Bild. Nimm ein Bild als PNG, JPEG, GIF oder WebP.", en: "This is not a suitable picture. Use a PNG, JPEG, GIF or WebP file." };
  if (file.size > MAX_IMAGE_BYTES) return { de: "Das Bild ist größer als 10 MB. Nimm einen kleineren Ausschnitt.", en: "The picture is larger than 10 MB. Use a smaller section." };
  return null;
}
