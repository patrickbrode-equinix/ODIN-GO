import { useState } from "react";
import { AlertTriangle, Bell, Check, Clock, Power, PowerOff, Repeat, Trash2, UserRound, Users } from "lucide-react";
import { OpsButton, OpsPill } from "../operations/OpsKit";
import { say } from "../operations/opsModel";
import { KIND_WORDS, PHASE_WORDS, RECURRENCE_WORDS, audienceWord, momentWord, phaseOf, type Notice } from "./notificationModel";

export default function NoticeItem({ item, fresh, manage, details, busy, isGerman, onRead, onToggle, onRemove }: {
  item: Notice; fresh: boolean; manage: boolean; details: boolean; busy: boolean; isGerman: boolean;
  onRead?: () => void; onToggle: () => void; onRemove: () => void;
}) {
  const t = (de: string, en: string) => say(isGerman, { de, en });
  const long = item.body.length > 240 || item.body.split("\n").length > 4;
  const [open, setOpen] = useState(false);
  const phase = phaseOf(item);
  const instruction = item.notification_kind === "instruction";
  const Icon = instruction ? AlertTriangle : Bell;
  return (
    <article className={`ops-item note-item ${fresh ? "is-new" : ""} ${phase === "off" ? "is-done" : ""} ${instruction ? "tone-critical" : "tone-info"}`}>
      <span className="note-icon"><Icon aria-hidden="true" /></span>
      <div>
        <div className="note-title">
          <h3>{item.title}</h3>
          {fresh ? <OpsPill tone="info">{t("Neu", "New")}</OpsPill> : null}
          {instruction ? <OpsPill tone="critical">{say(isGerman, KIND_WORDS.instruction)}</OpsPill> : null}
          {details ? <OpsPill tone={PHASE_WORDS[phase].tone}>{say(isGerman, PHASE_WORDS[phase])}</OpsPill> : null}
        </div>
        {item.body ? <p className={long && !open ? "is-short" : ""}>{item.body}</p> : null}
        {long ? <button type="button" className="note-more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t("Weniger zeigen", "Show less") : t("Ganz lesen", "Read all")}</button> : null}
        <div className="ops-item-facts">
          <span className="ops-fact"><UserRound aria-hidden="true" />{t("Von", "From")} {item.created_by || t("Unbekannt", "Unknown")}</span>
          <span className="ops-fact"><Clock aria-hidden="true" />{phase === "planned" ? `${t("Ab", "From")} ${momentWord(item.start_at!, isGerman)}` : momentWord(item.created_at, isGerman)}</span>
          {item.recurrence !== "once" || details ? <span className="ops-fact"><Repeat aria-hidden="true" />{say(isGerman, RECURRENCE_WORDS[item.recurrence])}</span> : null}
          {details ? <span className="ops-fact"><Users aria-hidden="true" />{t("An", "To")} {audienceWord(item, isGerman)}</span> : null}
        </div>
      </div>
      <div className="ops-item-side">
        {fresh && onRead ? <OpsButton kind="plain" icon={Check} busy={busy} onClick={onRead}>{t("Gelesen", "Mark as read")}</OpsButton> : null}
        {manage ? (
          <>
            <OpsButton kind="quiet" icon={item.active ? PowerOff : Power} disabled={busy} onClick={onToggle}>{item.active ? t("Ausschalten", "Switch off") : t("Einschalten", "Switch on")}</OpsButton>
            <button type="button" className="ops-icon-btn" disabled={busy} onClick={onRemove} title={t("Löschen", "Delete")} aria-label={`${t("Löschen", "Delete")}: ${item.title}`}><Trash2 /></button>
          </>
        ) : null}
      </div>
    </article>
  );
}
