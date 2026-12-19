const DEFAULTS = {
  plannerUrl: "https://eqx-portal.corp.equinix.com",
  apiKey: "",
};
const ADMIN_SESSION_KEY = "odinGoAdminSession";
const NOTIFICATION_CLAIM_TTL_MS = 90_000;
const notificationClaims = new Map();

function logConnection(event, details = {}) { console.info("[ODIN GO]", event, details); }

function validatePlannerUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    if (url.protocol !== "https:") {
      return { ok: false, message: "ODIN GO muss innerhalb von Jarvis über HTTPS erreichbar sein. Die konfigurierte Planner-URL verwendet HTTP." };
    }
    if (url.username || url.password || url.search || url.hash) {
      return { ok: false, message: "Die Planner-URL darf keine Zugangsdaten, Query-Parameter oder Fragmente enthalten." };
    }
    return { ok: true, url: url.origin + url.pathname.replace(/\/+$/, "") };
  } catch {
    return { ok: false, message: "Ungültige Planner-Adresse." };
  }
}

async function testConnection(plannerUrl, apiKey) {
  const validation = validatePlannerUrl(plannerUrl);
  if (!validation.ok) return { ok: false, status: 0, message: validation.message };
  const baseUrl = validation.url;
  // Endpoint behind requireApplicationKey (cached, cheap) so a wrong/empty key is reported as HTTP 401.
  const url = `${baseUrl}/api/odin-go/weather`;
  logConnection("Verbindungsversuch", { url });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, { headers: { "x-shiftplanner-key": apiKey || "" }, signal: controller.signal });
    logConnection("Verbindungsantwort", { url, status: response.status, ok: response.ok });
    return { ok: response.ok, status: response.status, message: response.ok ? "" : `Backend antwortet mit HTTP ${response.status}.` };
  } catch (error) {
    const message = error.name === "AbortError" ? "Zeitüberschreitung beim Backend-Aufruf." : error.message;
    logConnection("Verbindungsfehler", { url, message });
    return { ok: false, status: 0, message: `Backend nicht erreichbar: ${message}` };
  } finally { clearTimeout(timeout); }
}

function normalizeBaseUrl(value) {
  const validation = validatePlannerUrl(value || DEFAULTS.plannerUrl);
  if (!validation.ok) throw new Error(validation.message);
  return validation.url;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "TEST_CONNECTION") {
    testConnection(message.plannerUrl, message.apiKey).then(sendResponse);
    return true;
  }
  if (message?.type === "OPEN_OPTIONS") {
    chrome.runtime.openOptionsPage();
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === "GET_ADMIN_SESSION") {
    chrome.storage.session.get(ADMIN_SESSION_KEY).then(async (result) => {
      const session = result?.[ADMIN_SESSION_KEY];
      if (!session?.token || Number(session.expiresAt || 0) <= Date.now()) {
        await chrome.storage.session.remove(ADMIN_SESSION_KEY);
        sendResponse({ ok: false, token: null });
        return;
      }
      sendResponse({ ok: true, token: session.token });
    }).catch(() => sendResponse({ ok: false, token: null }));
    return true;
  }

  if (message?.type === "SET_ADMIN_SESSION") {
    const token = String(message.token || "").trim();
    if (!token) {
      sendResponse({ ok: false, message: "Ungueltige Admin-Sitzung." });
      return false;
    }
    chrome.storage.session.set({
      [ADMIN_SESSION_KEY]: {
        token,
        expiresAt: Date.now() + (4 * 60 * 60 * 1000) - 60_000,
      },
    }).then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false, message: "Admin-Sitzung konnte nicht gespeichert werden." }));
    return true;
  }

  if (message?.type !== "UNLOCK_ADMIN") return false;

  loadSettings().then(async (settings) => {
    try {
      logConnection("Admin-Entsperrung", { url: `${normalizeBaseUrl(settings.plannerUrl)}/api/standalone-admin/unlock` });
      const response = await fetch(`${normalizeBaseUrl(settings.plannerUrl)}/api/standalone-admin/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-shiftplanner-key": settings.apiKey || "" },
        body: JSON.stringify({ password: message.password }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.token) {
        await chrome.storage.session.set({
          [ADMIN_SESSION_KEY]: {
            token: data.token,
            expiresAt: Date.now() + (4 * 60 * 60 * 1000) - 60_000,
          },
        });
      }
      sendResponse({
        ok: response.ok,
        token: data.token || null,
        message: data.message || (response.ok ? "Freigeschaltet" : "Admin-Freigabe fehlgeschlagen"),
      });
    } catch (error) {
      logConnection("Admin-Aufruf fehlgeschlagen", { message: error.message });
      sendResponse({ ok: false, message: `Schichtplaner nicht erreichbar: ${error.message}` });
    }
  });

  return true;
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "GET_ODIN_GO_PREFERENCES" && message?.type !== "SAVE_ODIN_GO_PREFERENCES") return false;

  loadSettings().then(async (settings) => {
    try {
      logConnection(message.type, { url: `${normalizeBaseUrl(settings.plannerUrl)}/api/odin-go/preferences` });
      const isSave = message.type === "SAVE_ODIN_GO_PREFERENCES";
      const response = await fetch(`${normalizeBaseUrl(settings.plannerUrl)}/api/odin-go/preferences`, {
        method: isSave ? "PUT" : "GET",
        headers: {
          "Content-Type": "application/json",
          "x-shiftplanner-key": settings.apiKey || "",
          "x-shiftplanner-identity": message.identityToken || "",
        },
        body: isSave ? JSON.stringify({ launcherPosition: message.launcherPosition }) : undefined,
      });
      const data = await response.json().catch(() => ({}));
      sendResponse({
        ok: response.ok,
        status: response.status,
        launcherPosition: data.launcherPosition || null,
        updatedAt: data.updatedAt || null,
        message: data.message || data.error || "",
      });
    } catch (error) {
      logConnection("Präferenz-Aufruf fehlgeschlagen", { message: error.message });
      sendResponse({ ok: false, status: 0, launcherPosition: null, message: error.message });
    }
  });
  return true;
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "VERIFY_JARVIS_IDENTITY") return false;

  const senderUrl = sender.tab?.url || sender.url || "";
  let allowedOrigin = false;
  try { allowedOrigin = new URL(senderUrl).origin === "https://jarvis-emea.equinix.com" && sender.frameId === 0; }
  catch { /* malformed sender URL */ }
  if (!allowedOrigin) {
    sendResponse({ ok: false, message: "Identität kann nur direkt aus Jarvis verifiziert werden." });
    return false;
  }

  loadSettings().then(async (settings) => {
    try {
      logConnection("Jarvis-Identität", { url: `${normalizeBaseUrl(settings.plannerUrl)}/api/standalone-identity/verify` });
      const response = await fetch(`${normalizeBaseUrl(settings.plannerUrl)}/api/standalone-identity/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-shiftplanner-key": settings.apiKey || "" },
        body: JSON.stringify({
          email: message.identity?.email,
          displayName: message.identity?.displayName,
          jarvisUserName: message.identity?.jarvisUserName,
        }),
      });
      const data = await response.json().catch(() => ({}));
      const verified = response.ok && typeof data.token === "string" &&
        data.token.length > 0 && data.user && typeof data.user === "object";
      sendResponse({
        ok: Boolean(verified),
        status: response.status,
        token: verified ? data.token : null,
        user: verified ? data.user : null,
        message: data.message || data.error || (verified ? "Jarvis-Benutzer verifiziert" : `Verifizierung fehlgeschlagen (HTTP ${response.status})`),
      });
    } catch (error) {
      logConnection("Identitäts-Aufruf fehlgeschlagen", { message: error.message });
      sendResponse({ ok: false, message: `Schichtplaner nicht erreichbar: ${error.message}` });
    }
  });

  return true;
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "GET_JARVIS_NOTIFICATIONS" && message?.type !== "DISMISS_JARVIS_NOTIFICATION") return false;

  loadSettings().then(async (settings) => {
    try {
      const isDismiss = message.type === "DISMISS_JARVIS_NOTIFICATION";
      const response = await fetch(
        `${normalizeBaseUrl(settings.plannerUrl)}/api/jarvis-notifications${isDismiss ? `/${encodeURIComponent(message.id)}/dismiss` : `/active?_=${Date.now()}`}`,
        {
          method: isDismiss ? "POST" : "GET",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
            "x-shiftplanner-key": settings.apiKey || "",
            "x-shiftplanner-identity": message.identityToken || "",
          },
        },
      );
      logConnection("Notifications", { status: response.status, ok: response.ok });
      const data = await response.json().catch(() => ({}));
      let notifications = Array.isArray(data.notifications) ? data.notifications : [];
      if (isDismiss) {
        for (const key of notificationClaims.keys()) {
          if (key.startsWith(`${Number(message.id)}:`)) notificationClaims.delete(key);
        }
      } else if (response.ok && sender.tab?.id != null) {
        const now = Date.now();
        for (const [key, claim] of notificationClaims.entries()) {
          if (now - claim.claimedAt > NOTIFICATION_CLAIM_TTL_MS) notificationClaims.delete(key);
        }
        notifications = notifications.filter((item) => {
          const key = `${Number(item.id)}:${String(item.occurrence_key || "current")}`;
          const claim = notificationClaims.get(key);
          if (claim && claim.tabId !== sender.tab.id) return false;
          notificationClaims.set(key, { tabId: sender.tab.id, claimedAt: now });
          return true;
        });
      }
      sendResponse({
        ok: response.ok,
        status: response.status,
        notifications,
        enabled: data.enabled !== false,
        pollAfterMs: data.pollAfterMs,
        serverTime: data.serverTime,
        dismissed: data.dismissed,
        occurrenceKey: data.occurrenceKey,
        message: data.message || data.error || (response.ok ? "" : `Notifications konnten nicht geladen werden (${response.status}).`),
      });
    } catch (error) {
      logConnection("Notifications-Aufruf fehlgeschlagen", { message: error.message });
      sendResponse({ ok: false, message: error.message });
    }
  });
  return true;
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "GET_JARVIS_STAFFING") return false;

  loadSettings().then(async (settings) => {
    try {
      const response = await fetch(`${normalizeBaseUrl(settings.plannerUrl)}/api/jarvis-notifications/staffing`, {
        headers: {
          "Content-Type": "application/json",
          "x-shiftplanner-key": settings.apiKey || "",
          "x-shiftplanner-identity": message.identityToken || "",
        },
      });
      logConnection("Staffing", { status: response.status, ok: response.ok });
      const data = await response.json().catch(() => ({}));
      sendResponse({ ok: response.ok, staffing: data, message: data.message || data.error || "" });
    } catch (error) {
      logConnection("Staffing-Aufruf fehlgeschlagen", { message: error.message });
      sendResponse({ ok: false, message: error.message });
    }
  });
  return true;
});

/* ------------------------------------------------ */
/* SETTINGS: policy > this PC > Chrome sync         */
/* ------------------------------------------------ */

/**
 * The settings used to live only in chrome.storage.sync. Without a signed-in Chrome profile that is
 * just local storage of this one PC, so every employee had to type the key by hand and a rotated
 * key broke the PCs one by one. Now an IT policy (chrome.storage.managed, see managed_schema.json)
 * wins, then the values saved on this PC, then Chrome sync, then the defaults.
 */
async function loadSettings() {
  const [managed, local, sync] = await Promise.all([
    chrome.storage.managed.get(null).catch(() => ({})),
    chrome.storage.local.get({ odinGoSettings: null }).catch(() => ({ odinGoSettings: null })),
    chrome.storage.sync.get(DEFAULTS).catch(() => ({ ...DEFAULTS })),
  ]);
  const saved = local.odinGoSettings && typeof local.odinGoSettings === "object" ? local.odinGoSettings : {};
  const pick = (key) => String(managed?.[key] || saved[key] || sync?.[key] || DEFAULTS[key] || "").trim();
  return {
    plannerUrl: pick("plannerUrl") || DEFAULTS.plannerUrl,
    apiKey: pick("apiKey"),
    managed: Boolean(managed?.apiKey || managed?.plannerUrl),
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "GET_SETTINGS") return false;
  loadSettings()
    .then((settings) => sendResponse({ ok: true, settings }))
    .catch((error) => sendResponse({ ok: false, message: error.message }));
  return true;
});

/* ------------------------------------------------ */
/* JARVIS SESSION (Mendix client)                   */
/* ------------------------------------------------ */

/**
 * Jarvis is a Mendix app. Its client object `mx` knows the signed-in user even when the profile
 * menu was never opened (the DOM probe then finds nothing). The code runs in the page's own
 * JavaScript world, which is not subject to the page's content security policy.
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "READ_JARVIS_SESSION") return false;
  const tabId = sender.tab?.id;
  const senderUrl = sender.tab?.url || sender.url || "";
  if (!tabId || !senderUrl.startsWith("https://jarvis-emea.equinix.com/")) {
    sendResponse({ ok: false, message: "Nur aus Jarvis möglich." });
    return false;
  }
  chrome.scripting.executeScript({
    target: { tabId },
    world: "MAIN",
    func: () => {
      const result = { userName: "", email: "", displayName: "" };
      try {
        const session = window.mx && window.mx.session;
        if (!session) return result;
        const user = (session.sessionData && session.sessionData.user) || {};
        const candidates = [
          typeof session.getUserName === "function" ? session.getUserName() : "",
          user.name, user.userName, user.username, user.login,
        ].map((value) => (typeof value === "string" ? value.trim() : "")).filter(Boolean);
        const emails = [
          user.email, user.Email, user.emailAddress, user.mail,
          ...candidates,
        ].map((value) => (typeof value === "string" ? value.trim() : "")).filter(Boolean);
        result.userName = candidates[0] || "";
        result.email = emails.find((value) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value))?.toLowerCase() || "";
        const full = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.fullName || user.displayName || "";
        result.displayName = typeof full === "string" ? full.trim() : "";
      } catch {
        // Not a Mendix page state we know: report nothing.
      }
      return result;
    },
  }).then((results) => {
    const value = results?.[0]?.result || {};
    sendResponse({ ok: Boolean(value.userName || value.email), session: value });
  }).catch((error) => sendResponse({ ok: false, message: error.message }));
  return true;
});

/* ------------------------------------------------------------
 * 0.9.32: ODIN GO in a separate extension-owned popup window.
 * A foreign browsing context is never inserted into Jarvis.
 * The credential-bearing iframe URL is stored only in trusted
 * chrome.storage.session, never in the popup's address bar.
 * ------------------------------------------------------------ */
const POPUP_INFO_KEY = 'odinGoIsolatedPopupInfo';
let popupLaunchInProgress = null;

async function openIsolatedWindow(workspaceUrl, sender) {
  const jarvis = sender.tab?.url || sender.url || '';
  if (!jarvis.startsWith('https://jarvis-emea.equinix.com/') || sender.frameId !== 0) {
    throw new Error('Das Fenster kann nur aus dem Jarvis-Hauptfenster geöffnet werden.');
  }
  const config = await loadSettings();
  const base = new URL(normalizeBaseUrl(config.plannerUrl));
  const target = new URL(String(workspaceUrl || ''));
  if (target.protocol !== 'https:' || target.origin !== base.origin ||
      !target.pathname.startsWith(base.pathname.replace(/\/$/, '') + '/') ||
      target.username || target.password || target.href.length > 8192) {
    throw new Error('Die ODIN-GO-Zieladresse ist nicht zulässig.');
  }
  const previous = (await chrome.storage.session.get(POPUP_INFO_KEY))[POPUP_INFO_KEY];
  if (previous?.windowId != null) {
    try {
      await chrome.windows.update(previous.windowId, { focused:true });
      return { ok:true, reused:true };
    } catch { /* Previous window has been closed. */ }
  }
  const session = crypto.randomUUID();
  const sessionKey = `odinGoIsolatedSession:${session}`;
  await chrome.storage.session.set({
    [sessionKey]: { url:target.href, expectedOrigin:base.origin, createdAt:Date.now() }
  });
  const source = sender.tab?.windowId != null ?
    await chrome.windows.get(sender.tab.windowId).catch(()=>null) : null;
  const sourceWidth = Math.max(780,source?.width||1440);
  const sourceHeight = Math.max(600,source?.height||900);
  const width = Math.round(Math.min(1150,Math.max(780,sourceWidth*.72)));
  const height = Math.round(Math.min(1050,Math.max(560,sourceHeight-45)));
  const left = Math.round((source?.left||0)+Math.max(0,sourceWidth-width));
  const top = Math.round((source?.top||0)+12);
  try {
    const popup = await chrome.windows.create({
      type:'popup', focused:true, width, height, left, top,
      url:chrome.runtime.getURL(`workspace.html?session=${session}`)
    });
    await chrome.storage.session.set({ [POPUP_INFO_KEY]: { windowId:popup.id, sessionKey } });
    return {ok:true,reused:false};
  } catch(error) {
    await chrome.storage.session.remove(sessionKey);
    throw error;
  }
}

chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
  if (message?.type !== 'OPEN_ISOLATED_WORKSPACE') return false;
  if (popupLaunchInProgress) {
    popupLaunchInProgress.then(sendResponse)
      .catch(error=>sendResponse({ok:false,message:String(error?.message||error)}));
    return true;
  }
  popupLaunchInProgress = openIsolatedWindow(message.workspaceUrl,sender);
  popupLaunchInProgress.then(
    result => { popupLaunchInProgress=null; sendResponse(result); },
    error => { popupLaunchInProgress=null; sendResponse({ok:false,message:String(error?.message||error)}); }
  );
  return true;
});

// ---- Notifications open in their own Chrome window, never inside Jarvis ----
const NOTIFICATION_WINDOWS_KEY = 'odinNotificationWindows';

async function loadNotificationWindows() {
  return (await chrome.storage.session.get(NOTIFICATION_WINDOWS_KEY))[NOTIFICATION_WINDOWS_KEY] || {};
}
async function saveNotificationWindows(map) {
  await chrome.storage.session.set({ [NOTIFICATION_WINDOWS_KEY]: map });
}

async function openNotificationWindow(message, sender) {
  const item = message?.item;
  if (!item || item.id == null) throw new Error('Keine Notification übergeben.');
  const key = `${Number(item.id)}:${String(item.occurrence_key || (item.preview ? 'preview' : 'current'))}`;
  const windows = await loadNotificationWindows();
  // Already open for this notification: bring it to the front instead of opening a second window.
  for (const [windowId, info] of Object.entries(windows)) {
    if (info.key !== key) continue;
    const existing = await chrome.windows.get(Number(windowId)).catch(() => null);
    if (existing) { await chrome.windows.update(existing.id, { focused: true }).catch(() => {}); return { ok: true, reused: true }; }
    delete windows[windowId];
  }
  const windowKey = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await chrome.storage.session.set({
    [`odinNotificationWindow:${windowKey}`]: { item, identityToken: message.identityToken || '' },
  });
  const source = sender.tab?.windowId != null ? await chrome.windows.get(sender.tab.windowId).catch(() => null) : null;
  const width = 480;
  const height = item.notification_kind === 'instruction' ? 420 : 380;
  const left = Math.round((source?.left || 0) + Math.max(0, ((source?.width || 1440) - width) / 2));
  const top = Math.round((source?.top || 0) + 70);
  const popup = await chrome.windows.create({
    type: 'popup', focused: true, width, height, left, top,
    url: chrome.runtime.getURL(`notification.html?w=${encodeURIComponent(windowKey)}`),
  });
  windows[popup.id] = { key, windowKey, tabId: sender.tab?.id ?? null, dismissed: false };
  await saveNotificationWindows(windows);
  return { ok: true, reused: false };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'OPEN_NOTIFICATION_WINDOW') {
    openNotificationWindow(message, sender).then(sendResponse, (error) => sendResponse({ ok: false, message: String(error?.message || error) }));
    return true;
  }
  if (message?.type === 'CLOSE_NOTIFICATION_WINDOW') {
    void (async () => {
      const windows = await loadNotificationWindows();
      for (const [windowId, info] of Object.entries(windows)) {
        if (info.tabId === (sender.tab?.id ?? null)) { info.silent = true; await saveNotificationWindows(windows); await chrome.windows.remove(Number(windowId)).catch(() => {}); }
      }
      sendResponse({ ok: true });
    })();
    return true;
  }
  if (message?.type === 'NOTIFICATION_WINDOW_DISMISSED') {
    void (async () => {
      const windows = await loadNotificationWindows();
      for (const info of Object.values(windows)) if (info.windowKey === message.windowKey) info.dismissed = true;
      await saveNotificationWindows(windows);
      sendResponse({ ok: true });
    })();
    return true;
  }
  return false;
});

chrome.windows.onRemoved.addListener((windowId) => {
  void (async () => {
    const windows = await loadNotificationWindows();
    const info = windows[windowId];
    if (!info) return;
    delete windows[windowId];
    await saveNotificationWindows(windows);
    await chrome.storage.session.remove(`odinNotificationWindow:${info.windowKey}`);
    if (info.silent || info.tabId == null) return;
    // Tell the Jarvis tab: acknowledged -> next notification; closed without confirming -> hidden for this session.
    chrome.tabs.sendMessage(info.tabId, { type: 'NOTIFICATION_WINDOW_CLOSED', key: info.key, dismissed: info.dismissed }).catch(() => {});
  })();
});

chrome.windows.onRemoved.addListener((windowId)=>{
  void (async()=>{
    const info = (await chrome.storage.session.get(POPUP_INFO_KEY))[POPUP_INFO_KEY];
    if (info?.windowId !== windowId) return;
    await chrome.storage.session.remove([POPUP_INFO_KEY,info.sessionKey]);
  })();
});
