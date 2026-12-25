/* The planning engine reports with technical dates and decimal points. This makes the sentences pleasant to read. */
export function readablePlanText(text: string, german: boolean): string {
  const dated = String(text ?? "").replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (match, year, month, day) => {
    const date = new Date(Number(year), Number(month) - 1, Number(day));
    return Number.isNaN(date.getTime()) ? match : date.toLocaleDateString(german ? "de-DE" : "en-GB", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
  });
  if (!german) return dated;
  return dated.replace(/(?<![\d.])(\d+)\.(\d{1,2})(?![\d.])/g, (_match, whole, part) => (Number(part) === 0 ? whole : `${whole},${part.replace(/0$/, "")}`)).replace(/(\d)h\b/g, "$1 Stunden");
}
