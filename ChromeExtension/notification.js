// ODIN GO notification window: shown as its own Chrome window, never inside Jarvis.
(async () => {
  const params = new URLSearchParams(location.search);
  const windowKey = params.get("w") || "";
  const $ = (id) => document.getElementById(id);
  const stored = (await chrome.storage.session.get(`odinNotificationWindow:${windowKey}`))[`odinNotificationWindow:${windowKey}`];
  const item = stored?.item;
  if (!item) {
    $("title").textContent = "Keine Notification";
    $("body").textContent = "Die Notification ist nicht mehr verfügbar.";
    $("ack").onclick = () => window.close();
    return;
  }

  const isInstruction = item.notification_kind === "instruction";
  document.body.classList.toggle("instruction", isInstruction);
  $("kind").textContent = isInstruction ? "Anweisung" : "Notification";
  $("title").textContent = item.title || "Notification";
  $("body").textContent = item.body || "";
  $("meta").textContent = `Erstellt von ${item.created_by || "Unbekannt"}${item.created_at ? ` · ${new Date(item.created_at).toLocaleString("de-DE")}` : ""}`;
  document.title = `ODIN GO · ${item.title || "Notification"}`;

  const button = $("ack");
  button.focus();
  const acknowledge = async () => {
    button.disabled = true;
    $("error").textContent = "";
    if (!item.preview) {
      const response = await chrome.runtime.sendMessage({ type: "DISMISS_JARVIS_NOTIFICATION", id: item.id, identityToken: stored.identityToken }).catch(() => null);
      if (!response?.ok) {
        // Not confirmed: the window closes, the notification is hidden for this session and comes back later.
        $("error").textContent = response?.message || "Bestätigung konnte nicht gespeichert werden.";
        button.disabled = false;
        return;
      }
    }
    await chrome.runtime.sendMessage({ type: "NOTIFICATION_WINDOW_DISMISSED", windowKey }).catch(() => null);
    window.close();
  };
  button.onclick = () => void acknowledge();
  window.addEventListener("keydown", (event) => {
    if (event.key === "Enter") void acknowledge();
    if (event.key === "Escape") window.close();
  });
})();
