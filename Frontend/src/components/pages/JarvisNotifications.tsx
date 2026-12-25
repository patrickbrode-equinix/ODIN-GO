import { useEffect, useState } from "react";
import { Bell, Eye, PenLine, Trash2 } from "lucide-react";
import { api } from "../../api/api";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext";
import { OpsButton, OpsDialog, OpsEmpty, OpsIntro, OpsNotice, OpsPill, OpsSkeleton, OpsSwitch, OpsToggle } from "../operations/OpsKit";
import { say } from "../operations/opsModel";
import { useOpsData } from "../operations/useOpsData";
import ComposeNotification from "../notifications/ComposeNotification";
import NoticeItem from "../notifications/NoticeItem";
import { EMPTY_DRAFT, inboxOf, isNew, peopleWord, toRequest, userIdFromToken, type Draft, type Notice, type Recipient } from "../notifications/notificationModel";
import "../../styles/notifications.css";

type Data = { notifications: Notice[]; recipients: Recipient[]; enabled: boolean; unread: number[] };
type View = "mine" | "written" | "all";
const PAGE = 12;

async function loadNotifications(): Promise<Data> {
  const [bootstrap, active] = await Promise.all([
    api.get("/jarvis-notifications/bootstrap"),
    // Only decides what is marked as new; the list itself must not depend on it.
    api.get("/jarvis-notifications/active").catch(() => null),
  ]);
  return {
    notifications: Array.isArray(bootstrap.data?.notifications) ? bootstrap.data.notifications : [],
    recipients: Array.isArray(bootstrap.data?.recipients) ? bootstrap.data.recipients : [],
    enabled: bootstrap.data?.enabled !== false,
    unread: (active?.data?.notifications || []).map((item: Notice) => item.id),
  };
}

function tellExtension(type: string, payload: Record<string, unknown> = {}) {
  if (window.parent === window) return false;
  window.parent.postMessage({ type, ...payload }, "*");
  return true;
}

/** Popups only exist while the page runs inside the browser extension: ask it once. */
function useExtensionConnected() {
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    const requestId = `notification-ping-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const onMessage = (event: MessageEvent) => {
      if (event.source === window.parent && event.data?.type === "ODIN_GO_EXTENSION_PONG" && event.data?.requestId === requestId) setConnected(true);
    };
    window.addEventListener("message", onMessage);
    tellExtension("ODIN_GO_EXTENSION_PING", { requestId });
    return () => window.removeEventListener("message", onMessage);
  }, []);
  return connected;
}

export default function JarvisNotifications() {
  const { user } = useAuth();
  const isGerman = useLanguage().language === "de";
  const t = (de: string, en: string) => say(isGerman, { de, en });
  const [personId] = useState(() => userIdFromToken(sessionStorage.getItem("shiftplanner_identity_token")));
  const { data, setData, failed, reload } = useOpsData(loadNotifications, "notifications");
  const connected = useExtensionConnected();
  const [view, setView] = useState<View>("mine");
  const [limit, setLimit] = useState(PAGE);
  const [writing, setWriting] = useState(false);
  const [draft, setDraftState] = useState<Draft>(EMPTY_DRAFT);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [removing, setRemoving] = useState<Notice | null>(null);
  const [notice, setNotice] = useState<{ tone: "good" | "critical" | "info"; text: string } | null>(null);
  const setDraft = (change: Partial<Draft>) => setDraftState((before) => ({ ...before, ...change }));
  const change = (update: (before: Data) => Data) => setData((before) => (before ? update(before) : before));
  const sorry = () => setNotice({ tone: "critical", text: t("Das hat nicht geklappt. Versuche es bitte noch einmal.", "That did not work. Please try again.") });

  async function togglePopups(next: boolean) {
    change((before) => ({ ...before, enabled: next }));
    try {
      await api.put("/jarvis-notifications/preferences", { enabled: next });
      tellExtension("ODIN_GO_NOTIFICATIONS_CHANGED");
      setNotice({ tone: "good", text: next ? t("Neue Mitteilungen erscheinen wieder als Popup.", "New notifications appear as popups again.") : t("Popups sind aus. Neue Mitteilungen findest du nur noch hier.", "Popups are off. New notifications are only shown here.") });
      await reload();
    } catch {
      change((before) => ({ ...before, enabled: !next }));
      sorry();
    }
  }

  async function markRead(id: number) {
    setBusyId(id);
    try {
      await api.post(`/jarvis-notifications/${id}/dismiss`);
      change((before) => ({ ...before, unread: before.unread.filter((entry) => entry !== id) }));
      tellExtension("ODIN_GO_NOTIFICATIONS_CHANGED");
    } catch { sorry(); } finally { setBusyId(null); }
  }

  async function send() {
    setSending(true);
    setSendError("");
    try {
      await api.post("/jarvis-notifications", toRequest(draft));
      const count = peopleWord(draft.audience === "all" ? data?.recipients.length || 0 : draft.recipientIds.length, isGerman);
      const title = draft.title.trim();
      setNotice({ tone: "good", text: draft.later ? t(`„${title}“ ist für ${count} geplant.`, `“${title}” is scheduled for ${count}.`) : t(`„${title}“ ist an ${count} gesendet.`, `“${title}” has been sent to ${count}.`) });
      setDraftState(EMPTY_DRAFT);
      setWriting(false);
      setView(personId ? "written" : "all");
      setLimit(PAGE);
      tellExtension("ODIN_GO_NOTIFICATIONS_CHANGED");
      await reload();
    } catch (error: any) {
      setSendError(error?.response?.data?.error === "INVALID_RECIPIENTS"
        ? t("Eine ausgewählte Person gibt es nicht mehr. Lade die Seite neu und wähle noch einmal aus.", "One of the chosen people no longer exists. Reload the page and choose again.")
        : t("Die Mitteilung wurde nicht gesendet. Dein Text ist noch da, versuche es bitte noch einmal.", "The notification was not sent. Your text is still here, please try again."));
    } finally { setSending(false); }
  }

  async function toggleActive(item: Notice) {
    setBusyId(item.id);
    try {
      await api.patch(`/jarvis-notifications/${item.id}`, { active: !item.active });
      change((before) => ({ ...before, notifications: before.notifications.map((entry) => (entry.id === item.id ? { ...entry, active: !item.active } : entry)) }));
      setNotice({ tone: "good", text: item.active ? t(`„${item.title}“ ist ausgeschaltet und erscheint nicht mehr.`, `“${item.title}” is switched off and no longer appears.`) : t(`„${item.title}“ ist wieder eingeschaltet.`, `“${item.title}” is switched on again.`) });
      tellExtension("ODIN_GO_NOTIFICATIONS_CHANGED");
    } catch { sorry(); } finally { setBusyId(null); }
  }

  async function remove(item: Notice) {
    setBusyId(item.id);
    try {
      await api.delete(`/jarvis-notifications/${item.id}`);
      change((before) => ({ ...before, notifications: before.notifications.filter((entry) => entry.id !== item.id) }));
      setNotice({ tone: "good", text: t("Die Mitteilung ist gelöscht.", "The notification is deleted.") });
      tellExtension("ODIN_GO_NOTIFICATIONS_CHANGED");
    } catch { sorry(); } finally { setBusyId(null); setRemoving(null); }
  }

  function tryPopup() {
    const sent = connected && tellExtension("ODIN_GO_NOTIFICATION_PREVIEW", {
      notification: {
        id: -Date.now(),
        title: draft.title.trim() || t("So sieht eine Mitteilung aus", "This is what a notification looks like"),
        body: draft.body.trim() || t("Das ist nur eine Probe. Niemand sonst bekommt sie.", "This is only a test. Nobody else receives it."),
        notification_kind: draft.kind,
        recurrence: draft.recurrence,
        created_by: user.displayName,
        created_at: new Date().toISOString(),
        preview: true,
      },
    });
    setNotice(sent
      ? { tone: "good", text: t("Das Probe-Popup erscheint jetzt nur auf deinem Bildschirm.", "The test popup now appears on your screen only.") }
      : { tone: "info", text: t("Popups gibt es nur in Jarvis. Öffne ODIN GO dort über die Erweiterung und versuche es noch einmal.", "Popups only exist in Jarvis. Open ODIN GO there with the extension and try again.") });
    if (!sent) document.querySelector(".odin-go-workspace-main")?.scrollTo({ top: 0 });
  }

  const items = data?.notifications || [];
  const unread = new Set(data?.unread);
  const inbox = inboxOf(items, personId);
  const fresh = data && view === "mine" ? inbox.filter((item) => isNew(item, unread, data.enabled)) : [];
  const written = personId ? items.filter((item) => item.created_by_user_id === personId) : [];
  const list = view === "mine" ? inbox.filter((item) => !fresh.includes(item)) : view === "written" ? written : items;

  const writeButton = <OpsButton icon={PenLine} onClick={() => { setNotice(null); setSendError(""); setWriting(true); }}>{t("Mitteilung schreiben", "Write a notification")}</OpsButton>;
  const row = (item: Notice, isFresh: boolean) => (
    <NoticeItem key={item.id} item={item} fresh={isFresh} manage={user.isAdmin} details={view !== "mine"} busy={busyId === item.id} isGerman={isGerman}
      onRead={data?.enabled ? () => void markRead(item.id) : undefined} onToggle={() => void toggleActive(item)} onRemove={() => setRemoving(item)} />
  );

  return (
    <div className="ops-page">
      <OpsIntro icon={Bell} area="ops" title={t("Mitteilungen", "Notifications")}
        text={writing ? t("Beantworte drei Fragen. Die Vorschau zeigt sofort, was ankommt.", "Answer three questions. The preview shows at once what arrives.") : t("Hier liest du, was dein Team dir mitteilt. Neues steht oben.", "Read what your team wants you to know. New messages are at the top.")}
        action={writing ? undefined : writeButton} />
      {notice ? <OpsNotice tone={notice.tone} onRetry={() => setNotice(null)} retryLabel={t("Ausblenden", "Hide")}>{notice.text}</OpsNotice> : null}
      {failed ? <OpsNotice tone="critical" onRetry={() => void reload()} retryLabel={t("Noch einmal laden", "Load again")}>{t("Die Mitteilungen konnten nicht geladen werden. Prüfe deine Verbindung.", "The notifications could not be loaded. Check your connection.")}</OpsNotice> : null}

      {writing && data ? (
        <ComposeNotification draft={draft} setDraft={setDraft} everybody={data.recipients} author={user.displayName} isGerman={isGerman} busy={sending} error={sendError}
          onBack={() => setWriting(false)} onSend={() => void send()} onTry={tryPopup} />
      ) : (
        <div className="note-layout">
          <div className="ops-stack">
            {!data ? (failed ? null : <OpsSkeleton rows={4} />) : (
              <>
                <OpsSwitch<View> label={t("Anzeigen", "Show")} value={view} onChange={(next) => { setView(next); setLimit(PAGE); }} options={[
                  { id: "mine", label: t("Für mich", "For me"), count: inbox.length },
                  ...(personId ? [{ id: "written" as const, label: t("Von mir geschrieben", "Written by me"), count: written.length }] : []),
                  { id: "all", label: t("Alle", "All"), count: items.length },
                ]} />
                {fresh.length ? (
                  <section className="ops-stack">
                    <h2 className="ops-h2">{t("Neu für dich", "New for you")}</h2>
                    <div className="ops-items">{fresh.map((item) => row(item, true))}</div>
                    {list.length ? <h2 className="ops-h2 note-older">{t("Frühere Mitteilungen", "Earlier notifications")}</h2> : null}
                  </section>
                ) : null}
                {list.length === 0 && !fresh.length ? (
                  <OpsEmpty icon={Bell} title={view === "written" ? t("Du hast noch nichts geschrieben", "You have not written anything yet") : view === "all" ? t("Noch keine Mitteilungen", "No notifications yet") : t("Keine Mitteilungen für dich", "No notifications for you")}
                    text={view === "mine" ? t("Sobald dir jemand etwas mitteilt, steht es hier. Du kannst auch selbst etwas schreiben.", "As soon as somebody tells you something, it appears here. You can also write something yourself.") : t("Schreib die erste Mitteilung an dein Team.", "Write the first notification to your team.")} action={writeButton} />
                ) : (
                  <div className="ops-items">{list.slice(0, limit).map((item) => row(item, false))}</div>
                )}
                {list.length > limit ? <OpsButton kind="plain" className="note-load" onClick={() => setLimit(limit + PAGE)}>{t(`Weitere anzeigen (${list.length - limit})`, `Show more (${list.length - limit})`)}</OpsButton> : null}
              </>
            )}
          </div>

          <aside className="ops-card note-popups">
            <h2 className="ops-h2">{t("Popups in Jarvis", "Popups in Jarvis")}</h2>
            <OpsPill tone={connected ? "good" : "neutral"}>{connected ? t("Mit Jarvis verbunden", "Connected to Jarvis") : t("Gerade nicht in Jarvis", "Not in Jarvis right now")}</OpsPill>
            <OpsToggle checked={data?.enabled !== false} onChange={(next) => void togglePopups(next)} title={t("Neues als Popup zeigen", "Show new messages as popups")} text={t("Beim Öffnen von Jarvis erscheint jede neue Mitteilung in einem eigenen Fenster.", "When you open Jarvis, every new notification appears in its own window.")} />
            <OpsButton kind="plain" icon={Eye} onClick={tryPopup}>{t("Probe-Popup zeigen", "Show a test popup")}</OpsButton>
          </aside>
        </div>
      )}

      {removing ? (
        <OpsDialog title={t("Wirklich löschen?", "Really delete?")} onClose={() => setRemoving(null)} closeLabel={t("Schließen", "Close")}
          footer={<><OpsButton kind="plain" data-autofocus onClick={() => setRemoving(null)}>{t("Behalten", "Keep")}</OpsButton><OpsButton kind="danger" className="is-solid-danger" icon={Trash2} busy={busyId === removing.id} onClick={() => void remove(removing)}>{t("Endgültig löschen", "Delete for good")}</OpsButton></>}>
          <p>{t(`„${removing.title}“ wird für alle gelöscht und kann nicht zurückgeholt werden. Soll sie nur nicht mehr erscheinen, schalte sie stattdessen aus.`, `“${removing.title}” will be deleted for everybody and cannot be restored. If it should only stop appearing, switch it off instead.`)}</p>
        </OpsDialog>
      ) : null}
    </div>
  );
}
