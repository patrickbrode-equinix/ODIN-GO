(() => {
  if (document.getElementById("shiftplanner-jarvis-host")) return;

  const DEFAULTS = { plannerUrl: "https://eqx-portal.corp.equinix.com", apiKey: "", employeeName: "" };
  const log = (...args) => console.info("[ODIN GO]", ...args);
  log("Content-Script gestartet", { page: location.href });
  const host = document.createElement("div");
  host.id = "shiftplanner-jarvis-host";
  document.documentElement.appendChild(host);
  const root = host.attachShadow({ mode: "open" });

  root.innerHTML = `
    <style>
      /* Isolated, zero-size extension layer: does not occupy any Jarvis layout space. */
      :host { all: initial; position:fixed; top:0; left:0; width:0; height:0; overflow:visible; z-index:2147483645; pointer-events:none; }
      /* The host itself never catches clicks meant for Jarvis; only the real controls do. */
      /* A full, dedicated tenth navigation cell. Only this cell catches clicks. */
      .launcher { pointer-events:auto !important; }
      .lx-face, .lx-icon, .lx-text { pointer-events:none !important; }
      .app-menu, .backdrop.open { pointer-events:auto; }
      .backdrop:not(.open) { display:none !important; visibility:hidden !important; pointer-events:none !important; }
      * { box-sizing: border-box; }
      button, input { font: inherit; }
      /* Enterprise look: flat surfaces, hairline borders, one blue accent, no glow or animation. */
      /* Bottom navigation entry: icon above a small label, like the Jarvis items (Priority List, Smart Hands ...). */
      .launcher { position: fixed; z-index: 2147483646; bottom: 0; left: 0; display: none; width: 10vw; height: 54px; padding: 0; overflow: visible; user-select:none; border: 0; border-radius: 0; background:transparent; color:#ffffff; font:400 11px/1.2 Arial,sans-serif; cursor:pointer; box-shadow:none; outline-offset:0; appearance:none; }
      .launcher.context-open { display: none !important; visibility: hidden; pointer-events: none; }
      .launcher:hover { background:transparent; }
      .launcher:active { background:transparent; }
      .launcher:focus-visible { outline:2px solid #4a86e8; outline-offset:-2px; }
      .launcher img { display:none; }
      .lx-face { position:relative; display:block; width:100%; height:100%; }
      .lx-icon { position:absolute; display:block; width:30px; height:30px; color:#ffffff; filter:none; cursor:pointer; transition:color .12s ease; overflow:visible; }
      .launcher:hover .lx-icon, .launcher:hover .lx-text { color:#7ac558 !important; filter:none; }
      .lx-text { position:absolute; display:block; width:100%; max-width:100%; left:0; transform:none; text-align:center; white-space:nowrap; color:#ffffff; cursor:pointer; margin:0; padding:0; font-style:normal; text-shadow:none; }
      .odin-brand { flex:0 0 auto; display:flex; align-items:center; justify-content:center; height:72px; overflow:hidden; border-bottom:1px solid #2c3644; background:#0f141b; }
      .odin-brand img { display:block; width:auto; height:64px; max-width:88%; object-fit:contain; filter:none; opacity:1; }
      .odin-title { font-family:"Segoe UI",system-ui,Arial,sans-serif; font-weight:600; letter-spacing:.02em; text-shadow:none; }
      .app-menu { position: fixed; z-index: 2147483647; display: none; width: 260px; padding: 8px; border: 1px solid #2c3644; border-radius: 8px; background: #171d26; color: #e7ebf0; box-shadow: 0 6px 20px rgba(0,0,0,.4); font-family: "Segoe UI",system-ui,Arial,sans-serif; }
      .app-menu.open { display: none; }
      .app-choice { display: grid; grid-template-columns: 34px 1fr; gap: 10px; align-items: center; width: 100%; padding: 9px; border: 1px solid #2c3644; border-radius: 6px; background: #1e2631; color: #e7ebf0; text-align: left; cursor: pointer; transition: background .12s ease,border-color .12s ease; }
      .app-choice:hover { border-color: #4a86e8; background: #212a37; }
      .app-symbol { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 6px; background: #2a3544; color: #cbd5e1; font-size: 15px; font-weight: 600; }
      .app-choice strong { display: block; font-size: 13px; font-weight: 600; }
      .app-choice small { display: block; margin-top: 3px; color: #8c97a7; font-size: 11px; line-height: 1.3; }
      .backdrop { position: fixed; z-index: 2147483647; inset: 0; display: none; background: rgba(8,11,16,.55); }
      .backdrop.open { display:block; visibility:visible; }
      .panel { position: absolute; top: 0; right: 0; width: min(1180px,100vw); max-width: 100vw; height: 100%; max-height: 100dvh; display: flex; flex-direction: column; overflow: hidden; background:#0f141b; border-left:1px solid #2c3644; box-shadow:-8px 0 24px rgba(0,0,0,.3); color:#e7ebf0; font-family:"Segoe UI",system-ui,Arial,sans-serif; transition:width .18s ease; }
      .panel.expanded { width: 100vw; max-width: 100vw; }
      @media (max-width: 700px) { .panel { width: 100vw; border-left: 0; } .head { padding: 0 10px; } .staffing, .employee { display:none; } }
      .panel.remote-shell > .head, .panel.remote-shell > .odin-brand, .panel.remote-shell > .tabs, .panel.remote-shell .admin-login { display:none !important; }
      .head { height:52px; flex:0 0 auto; display:flex; align-items:center; gap:10px; padding:0 16px; background:#171d26; border-bottom:1px solid #2c3644; }
      .title { font-size: 15px; font-weight: 600; margin-right: auto; }
      .employee { color:#b9c2ce; font-size:12px; white-space:pre-line; text-align:right; }
      .staffing { display:flex; align-items:center; gap:5px; }
      .staffing span { border:1px solid #2c3644; border-radius:5px; background:#10151c; padding:5px 8px; color:#b9c2ce; font-size:11px; font-weight:600; white-space:nowrap; }
      .icon { border:1px solid #2c3644; border-radius:6px; background:#1e2631; color:#e7ebf0; cursor:pointer; padding:7px 10px; box-shadow:none; transition:background .12s ease,border-color .12s ease; }
      .icon:hover { background:#2a3544; border-color:#3a4658; }
      .tabs { display:flex; gap:2px; padding:0 12px; overflow-x:auto; background:#131921; border-bottom:1px solid #2c3644; scrollbar-width:thin; }
      .tab { white-space:nowrap; border:0; border-bottom:2px solid transparent; border-radius:0; background:transparent; color:#8c97a7; padding:11px 12px; cursor:pointer; font-size:13px; font-weight:500; box-shadow:none; transition:color .12s ease,border-color .12s ease; }
      .tab:hover { color:#e7ebf0; border-bottom-color:#3a4658; }
      .tab.active { background:transparent; border-bottom-color:#4a86e8; color:#fff; box-shadow:none; }
      .body { position: relative; flex: 1; min-height: 0; }
      iframe { position: absolute; z-index: 1; inset: 0; width: 100%; height: 100%; border: 0; background: #0f141b; }
      .offline-fallback { position:absolute; z-index:4; inset:0; display:none; align-items:center; justify-content:center; overflow:auto; padding:24px; background:#0f141b; }
      .offline-fallback.open { display:flex; }
      .offline-fallback img { display:block; width:min(100%,1100px); max-height:100%; object-fit:contain; border-radius:8px; box-shadow:none; }
      .offline-fallback-close { position:absolute; z-index:1; top:18px; right:18px; display:grid; place-items:center; width:38px; height:38px; border:1px solid #3a4658; border-radius:6px; background:#171d26; color:#e7ebf0; font:600 20px/1 "Segoe UI",Arial,sans-serif; cursor:pointer; box-shadow:none; }
      .offline-fallback-close:hover { background:#2a3544; border-color:#4a86e8; color:#fff; }
      .admin-login { position: absolute; z-index: 20; inset: 0; display: none; place-items: center; padding: 24px; pointer-events: auto; background: #0f141b; }
      .admin-login.open { display: grid; }
      .card { position: relative; z-index: 21; width: min(400px,100%); padding: 24px; pointer-events: auto; border: 1px solid #2c3644; border-radius: 8px; background: #171d26; box-shadow: 0 1px 3px rgba(0,0,0,.35); }
      .card h2 { margin: 0 0 8px; font-size: 18px; font-weight: 600; }
      .card p { margin: 0 0 18px; color: #8c97a7; font-size: 13px; line-height: 1.5; }
      .card input { position: relative; z-index: 22; width: 100%; padding: 10px 12px; pointer-events: auto; border: 1px solid #2c3644; border-radius: 6px; background: #10151c; color: #e7ebf0; outline: none; caret-color: #8ab4f8; }
      .card input:focus { border-color: #4a86e8; box-shadow: none; }
      .unlock { width: 100%; margin-top: 12px; padding: 10px; border: 0; border-radius: 6px; background: #2f6fd0; color: white; font-weight: 600; cursor: pointer; }
      .unlock:hover { background: #3a7be0; }
      .error { min-height: 18px; margin-top: 10px; color: #f08a84; font-size: 12px; }
      .notice { display: none; padding: 9px 14px; background: #3a2e12; color: #f3d9a0; font: 12px/1.4 "Segoe UI",Arial,sans-serif; }
      .notice.open { display: block; }
      .jarvis-notification { position: fixed; z-index: 2147483647; left: 50%; top: 50%; display: none; width: min(470px,calc(100vw - 32px)); transform: translate(-50%,-50%); border: 1px solid #3a4658; border-radius: 8px; background: #171d26; color: #e7ebf0; box-shadow: 0 8px 28px rgba(0,0,0,.5); font-family: "Segoe UI",system-ui,Arial,sans-serif; }
      .jarvis-notification.open { display: block; }
      .jarvis-notification.instruction { border-color:#c0504d; background:#1f1719; box-shadow:0 8px 28px rgba(0,0,0,.5); }
      .jarvis-notification.instruction header { color:#f3b6b2; }
      .jarvis-notification header { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:16px 20px 10px; font-weight:600; font-size:16px; }
      .jarvis-notification p { margin:0; padding:0 20px 12px; white-space:pre-wrap; color:#b9c2ce; font-size:13px; line-height:1.55; }
      .jarvis-notification footer { padding:0 20px 16px; color:#707b8b; font-size:11px; }
      .jarvis-notification button { border:0; background:transparent; color:#b9c2ce; cursor:pointer; font-size:20px; }
    </style>
    <button class="launcher" type="button" aria-label="ODIN GO öffnen" title="ODIN GO öffnen"><span class="lx-face"><svg class="lx-icon" viewBox="0 0 32 32" fill="none" aria-hidden="true"><rect x="3.25" y="5.45" width="25.5" height="23.3" rx="2.5" stroke="currentColor" stroke-width="2.55"/><path d="M4.55 12.1H27.45" stroke="currentColor" stroke-width="3.1"/><path d="M10.4 3.5v4.9M21.6 3.5v4.9" stroke="currentColor" stroke-width="3.3" stroke-linecap="round"/><g fill="currentColor"><rect x="7.45" y="15.7" width="4.35" height="3.55" rx=".55"/><rect x="13.85" y="15.7" width="4.35" height="3.55" rx=".55"/><rect x="20.25" y="15.7" width="4.35" height="3.55" rx=".55"/><rect x="7.45" y="21.4" width="4.35" height="3.55" rx=".55"/><rect x="13.85" y="21.4" width="4.35" height="3.55" rx=".55"/></g></svg><span class="lx-text">ODIN GO</span></span><img alt="ODIN GO" /></button>
    <div class="app-menu" role="menu" aria-label="Anwendung auswählen">
      <button class="app-choice" type="button" data-app="planner"><span class="app-symbol">S</span><span><strong>Schichtplaner</strong><small>Dienstplan, Drafts und Wellbeing</small></span></button>
      <button class="app-choice" type="button" data-app="notices"><span class="app-symbol">N</span><span><strong>Notifications</strong><small>Aktuelle Informationen und Anweisungen</small></span></button>
    </div>
    <div class="backdrop">
      <section class="panel remote-shell" role="dialog" aria-label="ODIN GO">
        <div class="head">
          <div class="title odin-title">ODIN GO</div>
          <div class="staffing" aria-label="Aktuelle Personalstärke"><span class="early">Früh –</span><span class="late">Spät –</span><span class="night">Nacht –</span></div>
          <div class="employee"></div>
          <button class="icon options" title="VM und Mitarbeiter konfigurieren">Settings</button>
          <button class="icon expand" title="Fenster vergroessern" aria-label="Fenster vergroessern">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
          <button class="icon close" title="Schliessen">X</button>
        </div>
        <div class="odin-brand"><img alt="ODIN GO" /></div>
        <div class="notice"></div>
        <nav class="tabs"></nav>
        <div class="body">
          <iframe title="Schichtplaner Inhalt"></iframe>
          <div class="offline-fallback" aria-live="polite">
            <button class="offline-fallback-close" type="button" aria-label="ODIN GO schließen" title="ODIN GO schließen">×</button>
            <img alt="ODIN GO ist vorübergehend nicht erreichbar" />
          </div>
          <div class="admin-login">
            <form class="card">
              <h2>Settings Admin</h2>
              <p>Excel-Upload, Generator, Planungsgrenzen und User Management sind geschützt.</p>
              <input type="password" name="password" placeholder="Admin-Passwort" autocomplete="current-password" required />
              <button class="unlock" type="submit">Adminbereich öffnen</button>
              <div class="error"></div>
            </form>
          </div>
        </div>
      </section>
    </div>`;

  const notificationPopup = document.createElement("section");
  notificationPopup.className = "jarvis-notification";
  notificationPopup.innerHTML = '<header><span></span><button type="button" aria-label="Notification schließen">×</button></header><p></p><footer></footer>';
  root.appendChild(notificationPopup);

  const launcher = root.querySelector(".launcher");
  launcher.querySelector("img").src = chrome.runtime.getURL("icons/odin-go.png");
  root.querySelector(".odin-brand img").src = chrome.runtime.getURL("icons/odin-go-hero.png");
  const appMenu = root.querySelector(".app-menu");
  const backdrop = root.querySelector(".backdrop");
  const closeButton = root.querySelector(".close");
  const expandButton = root.querySelector(".expand");
  const panel = root.querySelector(".panel");
  const optionsButton = root.querySelector(".options");
  const tabsNode = root.querySelector(".tabs");
  const iframe = root.querySelector("iframe");
  iframe.inert = true;
  // Do not keep a cross-origin browsing context active underneath Jarvis.
  // The element and its event listeners are retained; it is only inserted while needed.
  iframe.remove();
  const iframeMount = root.querySelector(".body");
  const offlineFallback = root.querySelector(".offline-fallback");
  const offlineFallbackClose = root.querySelector(".offline-fallback-close");
  const visualProbe = document.createElement('section');
  visualProbe.className = 'odin-visual-probe';
  visualProbe.style.cssText = 'position:absolute;inset:0;z-index:50;display:none;align-items:center;justify-content:center;padding:24px;background:#101722;color:#edf2fa;font:14px/1.5 Arial,sans-serif;';
  const visualProbeContent = document.createElement('div');
  visualProbeContent.style.cssText = 'width:min(420px,95%);padding:24px;border:1px solid #506070;border-radius:8px;background:#202c3c;text-align:center;';
  const visualProbeTitle = document.createElement('h2');
  visualProbeTitle.textContent = 'ODIN GO – Isolierter Overlay-Test';
  visualProbeTitle.style.cssText = 'font-size:18px;margin:0 0 12px;color:#fff;';
  const visualProbeText = document.createElement('p');
  visualProbeText.textContent = 'Hier ist bewusst keine ODIN-GO-Webseite und kein iframe geladen. Nach dem Schließen die Jarvis-Buttons testen.';
  const visualProbeClose = document.createElement('button');
  visualProbeClose.textContent = 'Testfenster schließen';
  visualProbeClose.type = 'button';
  visualProbeClose.style.cssText = 'padding:10px 18px;background:#3478cf;color:white;border:0;border-radius:6px;cursor:pointer;';
  visualProbeContent.append(visualProbeTitle,visualProbeText,visualProbeClose);
  visualProbe.appendChild(visualProbeContent);
  iframeMount.appendChild(visualProbe);
  let visualProbeOpen = false;
  let activeDiagnosticMode = 'none';
  let diagnosticFrameMode = 'normal'; // normal | blank-interactive | remote-passive
  // Visible only for the E/F iframe isolation tests; kept inside our shadow root.
  const iframeDiagnosticBar = document.createElement('div');
  iframeDiagnosticBar.setAttribute('role', 'status');
  iframeDiagnosticBar.style.cssText = 'position:absolute;z-index:100;top:10px;right:12px;max-width:min(520px,90%);display:none;gap:10px;align-items:center;padding:10px 12px;border:1px solid #5a738c;border-radius:6px;background:#1b2a3a;color:#f1f5f9;font:12px/1.4 Arial,sans-serif;box-shadow:0 3px 16px #0009;';
  const iframeDiagnosticText = document.createElement('span');
  const iframeDiagnosticClose = document.createElement('button');
  iframeDiagnosticClose.type = 'button';
  iframeDiagnosticClose.textContent = 'Test schließen';
  iframeDiagnosticClose.style.cssText = 'white-space:nowrap;padding:6px 9px;color:white;background:#2563a8;border:0;border-radius:4px;cursor:pointer;font:inherit;';
  iframeDiagnosticBar.append(iframeDiagnosticText, iframeDiagnosticClose);
  panel.appendChild(iframeDiagnosticBar);
  offlineFallback.querySelector("img").src = chrome.runtime.getURL("icons/odin-unavailable.png");
  let iframeLoadTimeout = 0;
  const employeeNode = root.querySelector(".employee");
  const staffingNode = root.querySelector(".staffing");
  const notice = root.querySelector(".notice");
  const adminLogin = root.querySelector(".admin-login");
  const adminForm = root.querySelector(".admin-login form");
  const adminPasswordInput = root.querySelector('.admin-login input[name="password"]');
  const adminError = root.querySelector(".error");
  const titleNode = root.querySelector(".title");
  const notificationTitle = notificationPopup.querySelector("header span");
  const notificationBody = notificationPopup.querySelector("p");
  const notificationClose = notificationPopup.querySelector("button");
  const notificationMeta = notificationPopup.querySelector("footer");
  let settings = DEFAULTS;
  let adminToken = "";
  let identityToken = "";
  let verifiedUser = null;
  let identityVerificationPending = false;
  let lastRejectedEmail = "";
  let lastRejectedAt = 0;
  let jarvisSessionIdentity = null;
  let preferLiveProfileIdentity = false;
  let profileProbeAttempted = false;
  let profileButtonUsedForProbe = null;
  const sessionIdentityChannel = `shiftplanner-session-${crypto.randomUUID()}`;
  let launcherPosition = null;
  let launcherPositionLoadedForUser = "";
  let launcherDrag = null;
  let suppressLauncherClick = false;
  let remoteWorkspacePath = "/odin-go/shiftplan";
  let activeTab = "shiftplan";
  let activeApp = "planner";
  let iframeReady = false;
  let iframeAppReady = false;
  let iframeSessionSignature = "";
  let pendingNotifications = [];
  let activeNotificationId = null;
  let activeNotificationKey = null;
  let activeNotification = null;
  let notificationLoadPending = false;
  const queuedNotificationIds = new Set();
  const sessionSnoozedNotifications = new Set();
  const receivedNotificationKeys = new Set();
  let receivedNotificationStorageKey = "";

  async function loadReceivedNotificationKeys() {
    const userKey = String(verifiedUser?.id || verifiedUser?.email || "device").toLowerCase();
    receivedNotificationStorageKey = `odinGoReceivedNotifications:${userKey}`;
    const stored = await chrome.storage.local.get(receivedNotificationStorageKey);
    receivedNotificationKeys.clear();
    const keys = stored?.[receivedNotificationStorageKey];
    if (Array.isArray(keys)) keys.filter((key) => typeof key === "string").forEach((key) => receivedNotificationKeys.add(key));
  }

  function markNotificationReceived(item) {
    if (item?.preview) return;
    const key = getNotificationKey(item);
    if (!key || receivedNotificationKeys.has(key)) return;
    receivedNotificationKeys.add(key);
    if (receivedNotificationStorageKey) {
      void chrome.storage.local.set({
        [receivedNotificationStorageKey]: [...receivedNotificationKeys].slice(-500),
      });
    }
  }

  function notifyPanelVisible(visible) {
    // Only send to a frame that has authenticated itself via ODIN_GO_APP_READY.
    // src can already point to the ODIN app while the actual frame is still about:blank.
    if (!iframeReady || !iframeAppReady) return;
    try {
      const targetOrigin = new URL(normalizeBaseUrl()).origin;
      const expectedUrl = new URL(iframe.getAttribute("src") || "about:blank", document.baseURI);
      if (expectedUrl.origin !== targetOrigin) return;
      iframe.contentWindow?.postMessage({ type: "ODIN_GO_PANEL_VISIBLE", visible }, targetOrigin);
    } catch {
      // Navigation in progress, application will request visibility after its handshake.
    }
  }

  // Closing the panel invalidates outstanding async open requests.
  let workspaceGeneration = 0;
  let focusBeforeOpen = null;
  let lastPageFocus = null;
  document.addEventListener("focusin", (event) => {
    const target = event.target;
    if (target instanceof Element && target !== host && !host.contains(target)) lastPageFocus = target;
  }, { capture:true, passive:true });

  function setWorkspaceOpen(open, { probe = false } = {}) {
    workspaceGeneration += 1;
    if (open) focusBeforeOpen = lastPageFocus?.isConnected ? lastPageFocus : null;
    if (open) {
      visualProbeOpen = !!probe;
      // Mount the cross-origin iframe only for normal application mode.
      if (!visualProbeOpen && !iframe.isConnected) iframeMount.insertBefore(iframe, offlineFallback);
    }
    // Keep probe and the normal application mutually exclusive.
    visualProbe.style.display = open && visualProbeOpen ? 'flex' : 'none';

    // Close synchronously. No hidden full-screen layer may continue intercepting Jarvis.
    if (!visualProbeOpen) notifyPanelVisible(open);
    backdrop.classList.toggle("open", open);
    backdrop.hidden = !open;
    backdrop.style.setProperty("display", open ? "block" : "none", "important");
    backdrop.style.pointerEvents = open ? "auto" : "none";
    backdrop.style.visibility = open ? "visible" : "hidden";
    backdrop.setAttribute("aria-hidden", String(!open));
    panel.inert = !open;
    const passiveRemoteFrame = diagnosticFrameMode === 'remote-passive';
    iframe.inert = !open || visualProbeOpen || passiveRemoteFrame;
    iframe.style.pointerEvents = open && !visualProbeOpen && !passiveRemoteFrame ? "auto" : "none";
    iframe.tabIndex = passiveRemoteFrame ? -1 : 0;
    iframeDiagnosticBar.style.display = open && (diagnosticFrameMode === 'blank-interactive' || passiveRemoteFrame) ? 'flex' : 'none';
    launcher.classList.toggle("context-open", open);
    launcher.setAttribute("aria-expanded", String(open));
    launcher.style.display = open ? "none" : "block";

    if (open) {
      appMenu.style.display = "none";
    } else {
      iframeReady = false;
      iframeAppReady = false;
      iframeSessionSignature = "";
      window.clearTimeout(iframeLoadTimeout);
      offlineFallback.classList.remove("open");
      // Fully release the cross-origin browsing context instead of hiding it.
      // This tests whether a parked iframe is involved in Mendix's busy-action state.
      if (iframe.isConnected) iframe.remove();
      iframe.removeAttribute('src');
      iframe.removeAttribute('srcdoc');
      iframe.style.display = 'block';
      iframeSessionSignature = '';
      iframeDiagnosticBar.style.display = 'none';
      diagnosticFrameMode = 'normal';
      focusBeforeOpen = null; // never programmatically focus a native Mendix control
      visualProbeOpen = false;
      window.requestAnimationFrame(positionLauncher);
      scheduleJarvisClickDiagnostics();
      console.info('[ODIN GO][TEST CLOSED] ' + JSON.stringify({
        mode:activeDiagnosticMode, at:new Date().toISOString(),
        iframeDetached:!iframe.isConnected, backdropHidden:backdrop.style.display==='none',
        launcherVisible:launcher.style.display==='block', documentHasFocus:document.hasFocus()
      }));
      activeDiagnosticMode = 'none';
    }
  }

  // Read-only diagnostics: report plain JSON, not collapsed Chrome 'Object'.
  // The next six *real* native clicks after close identify whether Jarvis
  // receives click events and whether another layer is hit-tested instead.
  let remainingClickDiagnostics = 0;
  function scheduleJarvisClickDiagnostics() { remainingClickDiagnostics = 6; }
  function briefElement(element) {
    if (!(element instanceof Element)) return null;
    return {
      tag: element.tagName.toLowerCase(),
      class: typeof element.className === 'string' ? element.className.slice(0, 110) : '',
      role: element.getAttribute('role') || '',
    };
  }
  document.addEventListener('click', (event) => {
    if (!remainingClickDiagnostics || backdrop.classList.contains('open')) return;
    remainingClickDiagnostics--;
    const x = event.clientX, y = event.clientY;
    const actualTarget = event.composedPath()[0];
    // A microtask runs after propagation, so defaultPrevented reflects all
    // synchronous page listeners; never cancel, stop or synthesize events.
    queueMicrotask(() => {
      const top = document.elementFromPoint(x,y);
      const info = {
        phase: 'after click propagation',
        target: briefElement(actualTarget),
        top: briefElement(top),
        nativeControl: briefElement(actualTarget instanceof Element ? actualTarget.closest('button,a,[role="button"],input') : null),
        insideExtension: event.composedPath().includes(host),
        defaultPrevented: event.defaultPrevented,
        backdropOpen: backdrop.classList.contains('open'),
        backdropDisplay: getComputedStyle(backdrop).display,
        active: briefElement(document.activeElement),
      };
      console.info('[ODIN GO][CLICK JSON] ' + JSON.stringify(info));
    });
  }, {capture:true,passive:true});

  function isVisible(element) {
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  }

  function findBrandAnchor() {
    const selectors = [
      'img[alt*="equinix" i]', 'img[src*="equinix" i]',
      'img[alt*="jarvis" i]', 'img[src*="jarvis" i]',
      '[aria-label*="equinix" i]', '[title*="equinix" i]',
      '[aria-label*="jarvis" i]', '[title*="jarvis" i]',
      '[class*="brand" i]', '[class*="logo" i]'
    ];
    const anchors = [...document.querySelectorAll(selectors.join(','))]
      .map((element) => element.closest('a,button,[role="button"]') || element)
      .filter((element, index, rows) => rows.indexOf(element) === index)
      .filter((element) => {
        if (!isVisible(element)) return false;
        const rect = element.getBoundingClientRect();
        return rect.top < 70 && rect.left < Math.min(420, window.innerWidth * 0.3) && rect.width < 260 && rect.height < 70;
      });
    return anchors.sort((left, right) => {
      const leftRect = left.getBoundingClientRect();
      const rightRect = right.getBoundingClientRect();
      const leftLabel = `${left.getAttribute('aria-label') || ''} ${left.getAttribute('alt') || ''} ${left.getAttribute('src') || ''} ${left.textContent || ''}`;
      const rightLabel = `${right.getAttribute('aria-label') || ''} ${right.getAttribute('alt') || ''} ${right.getAttribute('src') || ''} ${right.textContent || ''}`;
      const leftScore = (/equinix|jarvis/i.test(leftLabel) ? 1000 : 0) - leftRect.left;
      const rightScore = (/equinix|jarvis/i.test(rightLabel) ? 1000 : 0) - rightRect.left;
      return rightScore - leftScore;
    })[0] || null;
  }

  // Measured once per positioning run. The old version re-scanned and re-styled the whole
  // Jarvis DOM for every candidate position (up to ~80 times), which froze the page.
  function collectOccupiedRects(brandAnchor) {
    const candidates = document.querySelectorAll('button,a,input,select,textarea,[role="button"],[tabindex],img,svg');
    const rects = [];
    for (const element of candidates) {
      if (element === host || host.contains(element)) continue;
      if (brandAnchor && (element === brandAnchor || brandAnchor.contains(element) || element.contains(brandAnchor))) continue;
      // Cheap geometry first; only elements inside the top strip need the style check.
      const rect = element.getBoundingClientRect();
      if (!(rect.top < 75 && rect.bottom > 0 && rect.width > 0 && rect.height > 0 && rect.width < 360 && rect.height < 90)) continue;
      if (!isVisible(element)) continue;
      rects.push(rect);
    }
    return rects;
  }

  function overlapsRects(rects, left, top, width, height) {
    const right = left + width;
    const bottom = top + height;
    return rects.some((rect) => left < rect.right + 6 && right > rect.left - 6 && top < rect.bottom + 4 && bottom > rect.top - 4);
  }

  function normalizeLauncherPosition(value) {
    const xRatio = Number(value?.xRatio);
    const yRatio = Number(value?.yRatio);
    if (!Number.isFinite(xRatio) || !Number.isFinite(yRatio)) return null;
    return {
      xRatio: Math.min(1, Math.max(0, xRatio)),
      yRatio: Math.min(1, Math.max(0, yRatio)),
    };
  }

  function getLauncherBounds() {
    const rect = launcher.getBoundingClientRect();
    const width = rect.width || 122;
    const height = rect.height || 34;
    return {
      width,
      height,
      maxLeft: Math.max(0, window.innerWidth - width),
      maxTop: Math.max(0, window.innerHeight - height),
    };
  }

  function applyLauncherPosition(value) {
    const position = normalizeLauncherPosition(value);
    if (!position) return false;
    const bounds = getLauncherBounds();
    const left = Math.round(position.xRatio * bounds.maxLeft);
    const top = Math.round(position.yRatio * bounds.maxTop);
    launcherPosition = position;
    launcher.style.left = `${left}px`;
    launcher.style.top = `${top}px`;
    launcher.style.right = "auto";
    launcher.style.display = "block";
    appMenu.style.left = `${left}px`;
    appMenu.style.top = `${Math.min(bounds.maxTop, top + bounds.height + 7)}px`;
    return true;
  }

  function launcherPositionFromPixels(left, top) {
    const bounds = getLauncherBounds();
    const clampedLeft = Math.min(bounds.maxLeft, Math.max(0, left));
    const clampedTop = Math.min(bounds.maxTop, Math.max(0, top));
    return {
      xRatio: bounds.maxLeft ? clampedLeft / bounds.maxLeft : 0,
      yRatio: bounds.maxTop ? clampedTop / bounds.maxTop : 0,
    };
  }

  function launcherStorageKey() {
    const identity = String(verifiedUser?.id || verifiedUser?.email || "device").toLowerCase();
    return `odinGoLauncherPosition:${identity}`;
  }

  async function persistLauncherPosition(position) {
    const normalized = normalizeLauncherPosition(position);
    if (!normalized) return;
    launcherPosition = normalized;
    await chrome.storage.local.set({
      [launcherStorageKey()]: normalized,
      "odinGoLauncherPosition:device": normalized,
    });
    if (!identityToken) return;
    const response = await chrome.runtime.sendMessage({
      type: "SAVE_ODIN_GO_PREFERENCES",
      identityToken,
      launcherPosition: normalized,
    }).catch(() => null);
    if (!response?.ok) console.warn("ODIN GO: Button-Position konnte nicht mit der VM synchronisiert werden.", response?.message || "");
  }

  async function loadLauncherPosition() {
    return; // fixed placement in the bottom navigation: saved drag positions are ignored
    if (!verifiedUser || !identityToken) return;
    const userKey = launcherStorageKey();
    if (launcherPositionLoadedForUser === userKey) return;
    launcherPositionLoadedForUser = userKey;
    const local = await chrome.storage.local.get([userKey, "odinGoLauncherPosition:device"]);
    const localPosition = normalizeLauncherPosition(local[userKey]) || normalizeLauncherPosition(local["odinGoLauncherPosition:device"]);
    const response = await chrome.runtime.sendMessage({ type: "GET_ODIN_GO_PREFERENCES", identityToken }).catch(() => null);
    const serverPosition = response?.ok ? normalizeLauncherPosition(response.launcherPosition) : null;
    const selected = serverPosition || localPosition;
    if (selected) {
      applyLauncherPosition(selected);
      // A position saved on another screen can lie on top of a Jarvis control here. Then the
      // automatic position is used for this session (the saved one is kept).
      const run = () => {
        const bounds = launcher.getBoundingClientRect();
        const covers = collectOccupiedRects(findBrandAnchor()).some((rect) => bounds.left < rect.right && bounds.right > rect.left && bounds.top < rect.bottom && bounds.bottom > rect.top);
        if (covers) {
          log("Gespeicherte Button-Position verdeckt ein Jarvis-Element; automatische Position wird verwendet.");
          launcherPosition = null;
          positionLauncher();
        }
      };
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(run, { timeout: 3_000 });
      else window.setTimeout(run, 1_500);
    }
    if (response?.ok && !serverPosition && localPosition) void persistLauncherPosition(localPosition);
  }

  // Strict overlay-only integration: never add pseudo-slots, attributes or styles
  // to the native Mendix navigation container. Reflowing the native bar can cause
  // repeated Mendix widget resize and event lifecycle work.

  let cachedNavAnchor = null;
  let cachedNavAnchorAt = 0;
  let cachedNavLabel = null;
  let lastLauncherPlacement = "";
  function findBottomNavAnchor() {
    // The text search walks the whole page: reuse the entry while it is still on the page and
    // search again only when it is gone or after 30 seconds.
    if (cachedNavAnchor && cachedNavAnchor.isConnected && Date.now() - cachedNavAnchorAt < 4_000) return cachedNavAnchor;
    cachedNavAnchor = null;
    cachedNavLabel = null;
    cachedNavAnchorAt = Date.now();
    const result = document.evaluate("//*[normalize-space(text())='Priority List']", document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    for (let index = 0; index < result.snapshotLength; index++) {
      const label = result.snapshotItem(index);
      if (!label || host.contains(label)) continue;
      const rect = label.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0 || rect.top < window.innerHeight * 0.75) continue;
      // The navigation entry: the widest ancestor that is still a single item (not the whole bar).
      let item = label;
      while (item.parentElement && item.parentElement.getBoundingClientRect().width < window.innerWidth * 0.3) item = item.parentElement;
      cachedNavAnchor = item;
      cachedNavLabel = label;
      return item;
    }
    return null;
  }

  function reportDiagnosticMode(mode, event) {
    activeDiagnosticMode = mode;
    console.info('[ODIN GO][TEST START] ' + JSON.stringify({
      mode, at: new Date().toISOString(),
      hasJarvisFocus: document.hasFocus(),
      target: event ? (event.altKey ? 'Alt' : event.shiftKey ? 'Shift' : event.ctrlKey ? 'Ctrl' : 'Normal') : 'Normal'
    }));
  }

  // Isolation fix: the normal launcher NEVER inserts a remote browsing context
  // into the Jarvis/Mendix tab. Background opens a separate extension popup,
  // whose address contains an opaque session ID, not the application key.
  let openingIsolatedWorkspace = false;
  async function openWorkspace() {
    if (openingIsolatedWorkspace) return;
    openingIsolatedWorkspace = true;
    reportDiagnosticMode('ISOLATED-popup');
    try {
      // Opening must never wait for the backend: when it is slow or down (504) the click would otherwise do
      // nothing at all. Identity and admin session are tried briefly; the popup opens in any case.
      const withTimeout = (promise, ms, label) => Promise.race([
        Promise.resolve(promise).catch((error) => { console.warn('[ODIN GO][OPEN] ' + label + ' fehlgeschlagen: ' + String(error?.message || error)); return null; }),
        new Promise((resolve) => setTimeout(() => { console.warn('[ODIN GO][OPEN] ' + label + ' nach ' + ms + ' ms übersprungen'); resolve(null); }, ms)),
      ]);
      await withTimeout(loadSettings(), 2500, 'Einstellungen');
      if (!identityToken) await withTimeout(verifyJarvisIdentity({ showPrompt:false, forceRetry:true }), 3000, 'Identitätsprüfung');
      await withTimeout(restoreAdminAccess(), 2500, 'Admin-Sitzung');
      const error = plannerUrlError();
      if (error) throw new Error(error);
      const workspaceUrl = buildUrl(remoteWorkspacePath);
      const response = await chrome.runtime.sendMessage({
        type: 'OPEN_ISOLATED_WORKSPACE', workspaceUrl
      });
      if (!response?.ok) throw new Error(response?.message || 'Chrome-Fenster konnte nicht geöffnet werden.');
      console.info('[ODIN GO][ISOLATED] ' + JSON.stringify({ok:true,iframeInsideJarvis:iframe.isConnected}));
    } catch (error) {
      const message = String(error?.message || error);
      console.error('[ODIN GO][ISOLATED ERROR] ' + message);
      visualProbeTitle.textContent = 'ODIN GO konnte nicht geöffnet werden';
      visualProbeText.textContent = message;
      setWorkspaceOpen(true,{probe:true});
    } finally {
      openingIsolatedWorkspace = false;
    }
  }

  // C: Exercise the entire extension-side startup (settings, Mendix identity
  // lookup, admin session), but NEVER create or load a remote iframe.
  // A/B alone did not distinguish the remote page from this startup work.
  async function openIdentityOnly() {
    if (backdrop.classList.contains('open')) return;
    reportDiagnosticMode('C-startup-without-iframe');
    visualProbeTitle.textContent = 'ODIN GO – Test C: Initialisierung ohne iframe';
    visualProbeText.textContent = 'Die normale Erweiterungs-Initialisierung wird ausgeführt, aber die ODIN-GO-Webseite NICHT geladen. Bitte das Fenster schließen und Jarvis testen.';
    setWorkspaceOpen(true, {probe:true});
    const generation = workspaceGeneration;
    try {
      await loadSettings();
      if (generation !== workspaceGeneration) return;
      await verifyJarvisIdentity({showPrompt:false});
      if (generation !== workspaceGeneration) return;
      await restoreAdminAccess();
      if (generation !== workspaceGeneration) return;
      console.info('[ODIN GO][TEST C READY] ' + JSON.stringify({
        mode:'C-startup-without-iframe', iframeConnected:iframe.isConnected,
        identityAvailable:!!identityToken
      }));
      visualProbeText.textContent = 'Initialisierung abgeschlossen. Kein iframe geladen. Testfenster schließen und die Jarvis-Buttons prüfen.';
    } catch(error) {
      console.warn('[ODIN GO][TEST C ERROR]',String(error?.message||error));
    }
  }

  // D: Load ODIN GO into the isolated iframe without running the extra
  // identity/admin startup normally performed when opening the workspace.
  // A previously established user session may still be reused.
  async function openIframeOnly() {
    if (backdrop.classList.contains('open')) return;
    reportDiagnosticMode('D-iframe-without-new-identity');
    setWorkspaceOpen(true);
    const generation = workspaceGeneration;
    try {
      await loadSettings();
      if (generation !== workspaceGeneration) return;
      selectTab('shiftplan',remoteWorkspacePath);
      console.info('[ODIN GO][TEST D READY] ' + JSON.stringify({
        mode:'D-iframe-without-new-identity', iframeConnected:iframe.isConnected,
        frameHasSrc:!!iframe.getAttribute('src')
      }));
    } catch(error) {
      console.warn('[ODIN GO][TEST D ERROR]',String(error?.message||error));
    }
  }
  // E: A completely local, interactive iframe. No ODIN-GO app, credentials,
  // identity lookup or network traffic. Click INSIDE the frame to give it focus.
  function openBlankInteractiveFrame() {
    if (backdrop.classList.contains('open')) return;
    reportDiagnosticMode('E-blank-interactive-iframe');
    diagnosticFrameMode = 'blank-interactive';
    iframeDiagnosticText.textContent = 'Test E: In die graue iframe-Fläche klicken, dann hier schließen.';
    setWorkspaceOpen(true);
    iframe.srcdoc = `<!doctype html><html lang="de"><meta charset="utf-8"><title>ODIN GO Test E</title>
      <body style="font:18px Arial,sans-serif;background:#dce2ea;color:#152235;padding:48px;">
      <h2>Test E – Leeres iframe</h2><p>Bitte hier hineinklicken, dann oben rechts „Test schließen“ wählen.</p>
      <button type="button" style="font:inherit;padding:10px 18px;">Fokus im iframe testen</button>
      <p>Keine ODIN-GO-Webanwendung geladen.</p></body></html>`;
    console.info('[ODIN GO][TEST E READY] ' + JSON.stringify({iframeConnected:iframe.isConnected, mode:activeDiagnosticMode}));
  }

  // F: Load the actual ODIN-GO page but prevent interaction or frame focus.
  // It still loads and may postMessage; only the application itself is not operated.
  async function openPassiveRemoteFrame() {
    if (backdrop.classList.contains('open')) return;
    reportDiagnosticMode('F-remote-loaded-no-interaction');
    diagnosticFrameMode = 'remote-passive';
    iframeDiagnosticText.textContent = 'Test F: ODIN GO nur laden lassen, NICHT darin klicken. Hier schließen.';
    setWorkspaceOpen(true);
    const generation = workspaceGeneration;
    try {
      await loadSettings();
      if (generation !== workspaceGeneration) return;
      selectTab('shiftplan', remoteWorkspacePath);
      // selectTab can change display: it must never reenable mouse / keyboard.
      iframe.inert = true;
      iframe.style.pointerEvents = 'none';
      iframe.tabIndex = -1;
      console.info('[ODIN GO][TEST F READY] ' + JSON.stringify({iframeConnected:iframe.isConnected, srcPresent:!!iframe.getAttribute('src'), mode:activeDiagnosticMode}));
    } catch(error) {
      console.warn('[ODIN GO][TEST F ERROR] ' + String(error?.message||error));
    }
  }

  // NAVIGATION: Visual-only mimic of native Jarvis footer.
  // The extension never edits a Mendix element or creates a placeholder slot.
  // Separate popup launch is intentionally untouched.
  // 10 equal virtual footer slots: visual alignment ONLY. The native DOM is not
  // moved, copied or reparented; CSS individual `translate` leaves Mendix layout
  // dimensions and click handlers intact. All original inline styles are kept for
  // restoration; never style a parent that contains more than one footer item.
  const NAV_CAPTIONS = [
    'Priority List', 'Smart Hands', 'Trouble Tickets', 'CC Installs',
    'Installs', 'Deinstalls', 'Other Activities', 'IBX Request Central',
    'Equinix Service Hub'
  ];
  const nativeSlotOffsets = new Map();
  let uniformFooterEnabled = false;
  let lastFooterDiagnostic = '';
  function restoreFooterEntries(keep = new Set()) {
    for (const [node, meta] of nativeSlotOffsets) {
      if (keep.has(node)) continue;
      if (node.isConnected && node.style.translate === meta.ownedValue) {
        if (meta.oldValue) node.style.setProperty('translate', meta.oldValue, meta.oldPriority);
        else node.style.removeProperty('translate');
      }
      nativeSlotOffsets.delete(node);
    }
  }
  function locateFooterItem(caption, captions) {
    const others = captions.filter(x => x.node !== caption.node).map(x => x.node);
    let current = caption.node;
    let chosen = null;
    for (let step = 0; current && step < 10; step++, current = current.parentElement) {
      if (current === document.body || current === document.documentElement) break;
      if (others.some(n => current.contains(n))) break;
      const r = current.getBoundingClientRect();
      if (r.width > Math.max(350, window.innerWidth * .27) || r.height > 110) break;
      // The whole item must contain the icon above the caption, not just the text.
      if (r.width >= Math.max(60, caption.rect.width + 14) &&
          r.height >= caption.rect.height + 17 &&
          r.top <= caption.rect.top - 16 &&
          r.bottom >= caption.rect.bottom - 2) chosen = current;
    }
    return chosen;
  }
  function alignFooterTenSlots() {
    if (window.innerWidth < 1120) {
      restoreFooterEntries();
      uniformFooterEnabled = false;
      return false;
    }
    const captions = NAV_CAPTIONS.map(nativeCaption);
    if (captions.some(x => !x) ||
        captions.some((x,i) => i && Math.abs(x.rect.top - captions[0].rect.top) > 7)) {
      restoreFooterEntries();
      uniformFooterEnabled = false;
      return false;
    }
    const items = captions.map(c => locateFooterItem(c, captions));
    if (items.some(x => !x) || new Set(items).size !== items.length) {
      restoreFooterEntries();
      uniformFooterEnabled = false;
      return false;
    }
    // Never override preexisting per-element translate rules from Jarvis.
    for (const node of items) {
      const prior = nativeSlotOffsets.get(node);
      if (!prior && node.style.translate && node.style.translate !== 'none') {
        restoreFooterEntries();
        uniformFooterEnabled = false;
        return false;
      }
      if (prior && node.style.translate !== prior.ownedValue) {
        restoreFooterEntries();
        uniformFooterEnabled = false;
        return false;
      }
    }
    // Positions are based on unshifted centers, so repeated scans cannot drift.
    const slot = window.innerWidth / (NAV_CAPTIONS.length + 1);
    const proposed = items.map((node, i) => {
      const old = nativeSlotOffsets.get(node);
      const actualCenter = (captions[i].rect.left + captions[i].rect.right) / 2;
      const originalCenter = actualCenter - (old?.offset || 0);
      return Math.round((slot * (i + 1.5) - originalCenter) * 100) / 100;
    });
    // Fail closed if Jarvis has changed the bottom menu unexpectedly.
    if (proposed.some((px) => !Number.isFinite(px) || Math.abs(px) > window.innerWidth * .28)) {
      restoreFooterEntries();
      uniformFooterEnabled = false;
      return false;
    }
    const current = new Set(items);
    restoreFooterEntries(current);
    items.forEach((node, i) => {
      const old = nativeSlotOffsets.get(node) || {
        oldValue:node.style.getPropertyValue('translate'),
        oldPriority:node.style.getPropertyPriority('translate'), offset:0, ownedValue:''
      };
      const value = `${proposed[i]}px`;
      if (old.ownedValue !== value) node.style.translate = value;
      nativeSlotOffsets.set(node, {...old, offset:proposed[i], ownedValue:value});
    });
    uniformFooterEnabled = true;
    const report = `${Math.round(window.innerWidth)}:${proposed.map(x=>Math.round(x)).join(',')}`;
    if (lastFooterDiagnostic !== report) {
      lastFooterDiagnostic = report;
      console.info('[ODIN GO][TEN SLOTS] '+JSON.stringify({
        slotWidth:Math.round(slot*10)/10, nativeOffsets:proposed.map(Math.round),
        nativeEntries:NAV_CAPTIONS.length, overlaySlot:0
      }));
    }
    return true;
  }
  let stableLauncherGeometry = null;
  let stableLauncherViewport = '';
  let lastMeasurement = null;
  let lastMeasurementKey = '';
  let measuredTwoConsecutiveFrames = false;
  let navLastSeenAt = 0;

  function nativeCaption(text) {
    const matches = document.evaluate("//*[normalize-space(text())='" + text + "']", document,
      null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    let best = null;
    for (let index=0; index<matches.snapshotLength; index++) {
      const node=matches.snapshotItem(index);
      if (!(node instanceof Element) || host.contains(node)) continue;
      const r=node.getBoundingClientRect();
      if (r.width < 23 || r.width > 175 || r.height < 8 || r.height > 34 ||
          r.top < window.innerHeight - 145 || r.bottom > window.innerHeight+3) continue;
      if (getComputedStyle(node).visibility==='hidden') continue;
      // Prefer the actual leaf text over an enclosing menu wrapper.
      if (!best || r.width<best.rect.width) best={node,rect:r};
    }
    return best;
  }

  function findNavigationIcon(caption) {
    // Native Jarvis icons can be SVGs, font icons (<i>) or icons using ::before.
    // Pick the centered, visibly sized icon immediately above this caption.
    // Jarvis footer items are <a> with a .glyphicon span or an <img> followed by the label text.
    const anchor=caption.node.closest ? caption.node.closest('a') : null;
    const direct=anchor && anchor.querySelector(':scope > .glyphicon, :scope > img, :scope > svg, :scope > i');
    if (direct) {
      const dr=direct.getBoundingClientRect();
      if (dr.width>=12 && dr.width<=56 && dr.height>=10) {
        // <img> is height-limited (16px) but 20px wide: the glyph box is the wider side.
        const size=Math.max(dr.width,dr.height);
        return {left:dr.left+(dr.width-size)/2,top:dr.top+(dr.height-size)/2,width:size,height:size,right:dr.right,bottom:dr.bottom};
      }
    }
    const labelCenter=caption.rect.left+caption.rect.width/2;
    let container=caption.node.parentElement;
    let winner=null, winnerScore=Infinity;
    for (let level=0; container && level<6; level++,container=container.parentElement) {
      const cr=container.getBoundingClientRect();
      if (cr.width > Math.min(420,window.innerWidth*.27) || cr.height > 135) break;
      for (const el of container.querySelectorAll('svg,img,i,[class*="fa-"],[class*="icon"]')) {
        if (caption.node.contains(el) || el===caption.node) continue;
        const r=el.getBoundingClientRect();
        if (r.width < 17 || r.height < 17 || r.width > 56 || r.height > 56 ||
            r.bottom > caption.rect.top+5 || r.top < caption.rect.top-87) continue;
        const center=r.left+r.width/2;
        const dx=Math.abs(center-labelCenter);
        if (dx>46) continue;
        const gap=Math.abs(caption.rect.top-r.bottom);
        const score=dx*2.3+Math.abs(gap-3)*.38+Math.abs(Math.max(r.width,r.height)-30)*.10;
        if (score<winnerScore) {winner=r;winnerScore=score;}
      }
    }
    return winner;
  }

  function fontSizeForIcon(caption) {
    return parseFloat(getComputedStyle(caption.node).fontSize)||12;
  }

  function measureNativeNavigation() {
    const priority=nativeCaption('Priority List');
    const smart=nativeCaption('Smart Hands');
    if (!priority || !smart ||
        Math.abs(priority.rect.top-smart.rect.top)>3 ||
        smart.rect.left<=priority.rect.left ||
        priority.rect.left < 68) return null;
    const iconA=findNavigationIcon(priority), iconB=findNavigationIcon(smart);
    if (iconA && iconB && Math.abs(iconA.top-iconB.top)>4) return null;
    const cssA=getComputedStyle(priority.node),cssB=getComputedStyle(smart.node);
    // Active Jarvis section is green. Mirror the *inactive* button typography,
    // so ODIN GO does not incorrectly look selected when Priority List is active.
    const isAccent=(color)=>{const m=String(color).match(/\d+(?:\.\d+)?/g);if(!m||m.length<3)return false;const rgb=m.slice(0,3).map(Number);return Math.max(...rgb)-Math.min(...rgb)>35;};
    const captionCss=isAccent(cssA.color)&&!isAccent(cssB.color)?cssB:cssA;
    const iconSize=iconA ? Math.round(Math.max(iconA.width,iconA.height)) : 31;
    // Native icons are ~2.5x the caption size; never render ours visibly smaller than that.
    const visualSize=Math.max(14,Math.min(42,iconSize));
    const iconY=iconA ? iconA.top+(iconA.height-visualSize)/2 : priority.rect.top-visualSize-4;
    // Match positions in viewport coordinates; both icon and caption move as one unit.
    const top=Math.max(0,Math.floor(Math.min(iconY,priority.rect.top)-1));
    const labelTop=Math.round(priority.rect.top-top);
    const captionCenter=priority.rect.left+priority.rect.width/2;
    const available=Math.floor(priority.rect.left-8);
    // The native first item starts too close to the left edge for another equal-width slot.
    // Keep the overlay left-aligned and preserve every original navigation button.
    const width=uniformFooterEnabled ? window.innerWidth / 10 : Math.max(68,Math.min(100,available));
    // Effective rendered size: calibrate against the real text width so CSS zoom,
    // transforms or nested wrappers in Jarvis cannot make the label smaller than the native ones.
    const textWidth=(node)=>{try{const r=document.createRange();r.selectNodeContents(node);return r.getBoundingClientRect().width;}catch{return 0;}};
    const computedSize=parseFloat(captionCss.fontSize)||12;
    let fontSize=computedSize;
    try {
      const ctx=document.createElement('canvas').getContext('2d');
      ctx.font=`${captionCss.fontStyle||'normal'} ${captionCss.fontWeight||'400'} ${computedSize}px ${captionCss.fontFamily||'Arial,sans-serif'}`;
      const ref=ctx.measureText('Priority List').width;
      const real=textWidth(priority.node);
      if (ref>0 && real>0) {
        const ratio=real/ref;
        if (ratio>0.6 && ratio<1.8) fontSize=Math.round(computedSize*ratio*10)/10;
      }
    } catch {}
    const labelLineHeight=(parseFloat(captionCss.lineHeight)||Math.round(fontSize*1.2));
    return {
      left:0, top, width,
      height:Math.max(44,Math.min(80,Math.ceil(priority.rect.bottom-top+2))),
      iconTop:Math.round(iconY-top),iconSize:visualSize,
      labelTop,
      fontFamily:captionCss.fontFamily||'Arial,sans-serif',
      fontSize:Math.max(10,Math.min(18,fontSize)),
      fontWeight:captionCss.fontWeight||'400',
      fontSpacing:captionCss.letterSpacing||'normal',
      fontLineHeight:captionCss.lineHeight==='normal' ? `${labelLineHeight}px`:captionCss.lineHeight,
      fontColor:captionCss.color||'#ffffff',
      nativeIconCenter:iconA ? Math.round(iconA.left+iconA.width/2):Math.round(captionCenter),
      nativeLabelCenter:Math.round(captionCenter)
    };
  }

  function applyNavigationGeometry(layout) {
    if (!layout) return;
    const icon=launcher.querySelector('.lx-icon');
    const label=launcher.querySelector('.lx-text');
    launcher.style.bottom='auto';
    launcher.style.left=`${layout.left}px`;
    launcher.style.top=`${layout.top}px`;
    launcher.style.width=`${layout.width}px`;
    launcher.style.height=`${layout.height}px`;
    icon.style.width=`${layout.iconSize}px`;
    icon.style.height=`${layout.iconSize}px`;
    icon.style.left=`${Math.round((layout.width-layout.iconSize)/2)}px`;
    icon.style.top=`${layout.iconTop}px`;
    label.style.top=`${layout.labelTop}px`;
    label.style.fontFamily=layout.fontFamily;
    label.style.fontSize=`${layout.fontSize}px`;
    label.style.fontWeight=layout.fontWeight;
    label.style.letterSpacing=layout.fontSpacing;
    label.style.lineHeight=layout.fontLineHeight;
    label.style.color=layout.fontColor;
    if (!backdrop.classList.contains('open')) launcher.style.display='block';
    appMenu.style.left=`${layout.left}px`;
    appMenu.style.top=`${Math.max(0,layout.top-8)}px`;
  }

  function positionLauncher() {
    alignFooterTenSlots();
    const viewport=`${window.innerWidth}x${window.innerHeight}`;
    if (stableLauncherViewport!==viewport) {
      stableLauncherViewport=viewport;
      stableLauncherGeometry=null;
      lastMeasurement=null;
      lastMeasurementKey='';
      measuredTwoConsecutiveFrames=false;
    }
    if (!stableLauncherGeometry) {
      const m=measureNativeNavigation();
      if (m) {
        navLastSeenAt=Date.now();
        const key=[m.top,m.iconTop,m.labelTop,m.iconSize,m.fontSize,m.width,m.fontFamily].join(':');
        if (key===lastMeasurementKey) {
          stableLauncherGeometry=m;
          console.info('[ODIN GO][NAV LOCKED] '+JSON.stringify({
            iconY:m.top+m.iconTop,labelY:m.top+m.labelTop,
            iconSize:m.iconSize,fontSize:m.fontSize,width:m.width
          }));
        } else {
          lastMeasurementKey=key;
          lastMeasurement=m;
          if (!measuredTwoConsecutiveFrames) {
            measuredTwoConsecutiveFrames=true;
            requestAnimationFrame(()=>requestAnimationFrame(positionLauncher));
          }
        }
      }
    }
    // No temporary, wrongly aligned button during Jarvis boot or font swaps.
    // If Jarvis has no recognizable footer at all, use a conservative fallback.
    const g=stableLauncherGeometry ||
      ((Date.now()-navigationStartMs>4500) ? lastMeasurement || {
        left:0,top:Math.max(0,window.innerHeight-57),width:(uniformFooterEnabled ? window.innerWidth/10 : 80),height:55,
        iconTop:4,iconSize:30,labelTop:36,
        fontFamily:'Arial,sans-serif',fontSize:12,fontWeight:'400',
        fontSpacing:'normal',fontLineHeight:'13px',fontColor:'#ffffff'
      } : null);
    if (!g) return;
    applyNavigationGeometry(g);
  }
  const navigationStartMs=Date.now();
  const baseTabs = [
    ["shiftplan", "Dienstplan", "/shiftplan"],
    ["drafts", "Drafts", "/drafts"],
    ["week", "Wochenplan", "/shiftplan/week"],
    ["day", "Tagesplan", "/tagesplanung"],
    ["operations", "Operations", "/operations"],
    ["wellbeing", "Wellbeing", "/wellbeing"],
    ["preferences", "Settings", "/preferences"],
    ["admin", "Settings Admin", "/admin-settings"],
    ["projects", "Projekte", "/projects"],
    ["notices", "Notifications", "/jarvis-notifications"],
  ];
  const adminTabs = [
    ["generator", "Generator", "/shiftplan-control"],
    ["users", "User Management", "/users"],
  ];
  const noticeTabs = [["notices", "Notifications", "/jarvis-notifications"]];

  function normalizeBaseUrl() { return String(settings.plannerUrl || DEFAULTS.plannerUrl).replace(/\/+$/, ""); }
  function plannerUrlError() {
    try {
      const url = new URL(normalizeBaseUrl());
      if (location.protocol === "https:" && url.protocol !== "https:") {
        return "ODIN GO muss innerhalb von Jarvis über HTTPS erreichbar sein. Die konfigurierte Planner-URL verwendet HTTP.";
      }
      if (url.protocol !== "https:") return "Die Planner-URL muss HTTPS verwenden.";
      return "";
    } catch {
      return "Die konfigurierte Planner-URL ist ungültig.";
    }
  }
  function hasPasswordlessAdminAccess() {
    return String(verifiedUser?.displayName || "")
      .trim()
      .toLocaleLowerCase("de-DE")
      .replace(/\s+/g, " ") === "patrick brode";
  }

  function renderVerifiedEmployee() {
    if (!verifiedUser) {
      employeeNode.textContent = "Jarvis-SSO wird geprüft";
      return;
    }
    const adminLabel = hasPasswordlessAdminAccess() ? "\nAdmin" : "";
    employeeNode.textContent = `${verifiedUser.displayName} · SSO verifiziert${adminLabel}`;
  }

  function buildUrl(path) {
    const separator = path.includes("?") ? "&" : "?";
    const params = new URLSearchParams({ embed: "1", employee: verifiedUser?.displayName || "Mitarbeiter" });
    if (settings.apiKey) params.set("apiKey", settings.apiKey);
    if (identityToken) params.set("identityToken", identityToken);
    if (adminToken) params.set("adminToken", adminToken);
    return `${normalizeBaseUrl()}${path}${separator}${params}`;
  }

  function frameSessionSignature() {
    return JSON.stringify({
      plannerUrl: normalizeBaseUrl(),
      apiKey: settings.apiKey || "",
      identityToken,
      adminToken,
      employee: verifiedUser?.displayName || "Mitarbeiter",
    });
  }

  function renderTabs() {
    const rows = (adminToken || hasPasswordlessAdminAccess()) ? [...baseTabs, ...adminTabs] : baseTabs;
    tabsNode.replaceChildren(...rows.map(([id, label, path]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `tab${activeTab === id ? " active" : ""}`;
      button.textContent = label;
      button.addEventListener("click", () => selectTab(id, path));
      return button;
    }));
  }

  async function restoreAdminAccess() {
    const response = await chrome.runtime.sendMessage({ type: "GET_ADMIN_SESSION" }).catch(() => null);
    const restoredToken = String(response?.token || "");
    if (response?.ok && restoredToken) {
      adminToken = restoredToken;
      renderTabs();
      return true;
    }
    adminToken = "";
    renderTabs();
    return false;
  }

  function selectTab(id, path) {
    activeTab = id;
    if (id === "admin" && !adminToken && !hasPasswordlessAdminAccess()) {
      adminLogin.classList.add("open");
      iframe.style.display = "none";
      window.setTimeout(() => {
        if (backdrop.classList.contains('open')) adminPasswordInput.focus();
      }, 0);
    } else if (path) {
      const urlError = plannerUrlError();
      if (urlError) {
        iframe.removeAttribute("src");
        iframe.style.display = "none";
        notice.textContent = urlError;
        notice.classList.add("open");
        renderTabs();
        return;
      }
      adminLogin.classList.remove("open");
      iframe.style.display = "block";
      offlineFallback.classList.remove("open");
      iframeAppReady = false;
      window.clearTimeout(iframeLoadTimeout);
      iframeLoadTimeout = window.setTimeout(() => {
        if (!iframeAppReady) offlineFallback.classList.add("open");
      }, 5000);
      const targetUrl = new URL(buildUrl(path));
      const signature = frameSessionSignature();
      if (iframeReady && iframeAppReady && iframeSessionSignature === signature && iframe.contentWindow) {
        iframe.contentWindow.postMessage({
          type: "ODIN_GO_NAVIGATE",
          path: `${targetUrl.pathname}${targetUrl.search}${targetUrl.hash}`,
        }, targetUrl.origin);
      } else {
        iframeReady = false;
        iframeSessionSignature = signature;
      iframe.src = targetUrl.href;
      }
    }
    renderTabs();
  }

  iframe.addEventListener("load", () => {
    iframeReady = iframe.getAttribute("src") !== "about:blank";
    if (activeDiagnosticMode.startsWith('E-') || activeDiagnosticMode.startsWith('F-')) {
      console.info('[ODIN GO][FRAME LOAD] ' + JSON.stringify({
        mode:activeDiagnosticMode, documentHasFocus:document.hasFocus(),
        activeTag:document.activeElement?.tagName || 'none',
        frameInert:iframe.inert, frameConnected:iframe.isConnected,
      }));
    }
  });
  iframe.addEventListener("error", () => {
    if (backdrop.classList.contains('open')) offlineFallback.classList.add('open');
  });

  async function loadSettings() {
    // Policy > values saved on this PC > Chrome sync (merged by the service worker).
    const response = await chrome.runtime.sendMessage({ type: "GET_SETTINGS" }).catch(() => null);
    settings = response?.ok ? response.settings : await chrome.storage.sync.get(DEFAULTS);
    log("Einstellungen geladen", { plannerUrl: settings.plannerUrl, hasApiKey: Boolean(settings.apiKey) });
    renderVerifiedEmployee();
    const urlError = plannerUrlError();
    const missingSettings = Boolean(urlError) || !settings.apiKey;
    notice.textContent = urlError
      ? urlError
      : !settings.apiKey
      ? "Auf diesem PC fehlt der App-Schlüssel. Ohne ihn erreicht ODIN GO das Backend nicht."
      : "";
    if (missingSettings) showNotice(notice.textContent, { withSettings: !urlError });
    else notice.classList.remove("open");
  }

  /** Shows a notice; with `withSettings` it carries a button that opens the extension settings. */
  function showNotice(text, { withSettings = false } = {}) {
    notice.replaceChildren(document.createTextNode(text));
    if (withSettings) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Einstellungen öffnen";
      button.style.cssText = "margin-left:10px;padding:3px 10px;border:1px solid #ffe3a0;border-radius:6px;background:transparent;color:#ffe3a0;cursor:pointer;font:inherit";
      button.addEventListener("click", () => chrome.runtime.sendMessage({ type: "OPEN_OPTIONS" }));
      notice.appendChild(button);
    }
    notice.classList.add("open");
  }

  function textWithoutChildren(element) {
    return [...element.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent || "")
      .join(" ")
      .trim();
  }

  function findJarvisProfileButton() {
    const viewportWidth = window.innerWidth;
    const topRightElements = new Set(document.querySelectorAll("button, [role='button'], a, [onclick], [aria-label], [title]"));
    for (let x = viewportWidth - 12; x > viewportWidth * 0.72; x -= 20) {
      for (let y = 10; y < 82; y += 18) {
        for (const element of document.elementsFromPoint(x, y)) topRightElements.add(element);
      }
    }
    const candidates = [...topRightElements]
      .map((element) => {
        const rect = element.getBoundingClientRect();
        const text = String(textWithoutChildren(element) || element.getAttribute("aria-label") || element.getAttribute("title") || "").trim();
        const looksLikeInitials = /^[A-Z]{1,3}$/.test(text);
        const looksLikeProfile = /profile|account|user|benutzer/i.test(`${text} ${element.getAttribute("aria-label") || ""} ${element.getAttribute("title") || ""}`);
        const target = element.closest("button, [role='button'], a, [onclick]") || element.parentElement || element;
        return { element: target, rect, looksLikeInitials, looksLikeProfile };
      })
      .filter(({ rect, looksLikeInitials, looksLikeProfile }) => (looksLikeInitials || looksLikeProfile) && rect.width >= 8 && rect.height >= 8 && rect.top >= 0 && rect.top < 90 && rect.right > viewportWidth * 0.72)
      .sort((left, right) => {
        const leftScore = (left.looksLikeProfile ? 10_000 : 0) + (left.looksLikeInitials ? 5_000 : 0) + left.rect.right;
        const rightScore = (right.looksLikeProfile ? 10_000 : 0) + (right.looksLikeInitials ? 5_000 : 0) + right.rect.right;
        return rightScore - leftScore;
      });
    return candidates[0]?.element || null;
  }

  // 0.9.35: A saved username is NOT proof of the current Jarvis SSO user.
  // This extension is used on shared terminals. Discard the legacy cache and
  // obtain identity from the authenticated Mendix page for each page session.
  async function clearLegacyIdentityCache() {
    try { await chrome.storage.local.remove("odinGoJarvisIdentity"); }
    catch (error) { console.warn("[ODIN GO] Alter Identitätscache konnte nicht gelöscht werden.", error?.message); }
  }

  function performOneTimeProfileProbe() {
    if (profileProbeAttempted || jarvisSessionIdentity || identityToken) return;
    // Never act on Jarvis while the user is working in it (typing, hidden tab).
    const active = document.activeElement;
    if (document.visibilityState !== "visible" || (active instanceof HTMLElement && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)))) return;
    const profileButton = findJarvisProfileButton();
    if (!profileButton) return;
    profileProbeAttempted = true;
    // The menu is already open (opened by the user): only read it, never toggle it.
    if (profileButton.getAttribute("aria-expanded") === "true") {
      window.setTimeout(() => void verifyJarvisIdentity({ showPrompt: false, preferLive: true }), 100);
      return;
    }
    // Never programmatically click a Jarvis profile control. Mendix may treat
    // synthetic clicks as UI state transitions unrelated to ODIN GO.
    // The identity can still be resolved from a saved session or after the
    // user opens their own profile menu.
  }

  function readJarvisIdentity({ preferLive = false } = {}) {
    if (!preferLive && jarvisSessionIdentity) return jarvisSessionIdentity;
    const emailPattern = /[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(?:[a-z0-9-]+\.)*equinix\.com/i;
    const candidates = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    let inspected = 0;
    while ((node = walker.nextNode()) && inspected < 5000) {
      inspected += 1;
      const visibleText = String(node.textContent || "").trim();
      const email = visibleText.match(emailPattern)?.[0]?.toLowerCase();
      const element = node.parentElement;
      if (!email || !element || !isVisible(element)) continue;
      candidates.push({ element, email, rect: element.getBoundingClientRect() });
    }
    const matches = candidates
      .filter(({ rect }) => rect.top >= 0 && rect.top < 300 && rect.left > window.innerWidth * 0.50 && rect.width >= 1 && rect.width < 900 && rect.height < 300)
      .sort((left, right) => (right.rect.left - left.rect.left) || (left.rect.width * left.rect.height) - (right.rect.width * right.rect.height));

    const match = matches[0];
    if (!match?.email) return null;

    let container = match.element.parentElement;
    while (container && container !== document.body) {
      const rect = container.getBoundingClientRect();
      if (rect.width >= 180 && rect.width <= 520 && rect.height >= 50 && rect.height <= 520) break;
      container = container.parentElement;
    }

    const lines = String(container?.innerText || "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const emailIndex = lines.findIndex((line) => line.toLowerCase().includes(match.email));
    const possibleNames = lines.slice(Math.max(0, emailIndex - 3), emailIndex)
      .filter((line) => !/@/.test(line) && /^[\p{L}][\p{L} .'-]{2,80}$/u.test(line));
    return { email: match.email, displayName: possibleNames.at(-1) || "", jarvisUserName: "" };
  }

  let lastPageSessionProbeAt = 0;
  /**
   * Read the CURRENT authenticated Mendix session instead of trusting cached
   * profile text. A short in-memory cache only avoids repeated page injections.
   * Never reuse this information across Jarvis page reloads or different users.
   */
  async function readJarvisSessionFromPage({ force = false } = {}) {
    if (!force && Date.now() - lastPageSessionProbeAt < 30_000) return jarvisSessionIdentity;
    lastPageSessionProbeAt = Date.now();
    const response = await chrome.runtime.sendMessage({ type: "READ_JARVIS_SESSION" }).catch(() => null);
    if (!response?.ok) return null;
    const { email, userName, displayName } = response.session || {};
    const identity = {
      email: String(email || "").trim().toLowerCase(),
      displayName: String(displayName || "").trim(),
      jarvisUserName: String(userName || "").trim(),
    };
    if (!identity.jarvisUserName && !identity.email) return null;
    // Preserve the exact Mendix login name; do not synthesize a corporate email
    // or guess a staff member from the display name.
    jarvisSessionIdentity = identity;
    log("Aktuelle Jarvis-Sitzung erkannt", {
      jarvisUserName: identity.jarvisUserName, hasEmail: Boolean(identity.email)
    });
    return identity;
  }

  // Without a recognised Jarvis user the scans must not run forever: back off 15 s, 30 s ... up to 5 min.
  let identityFailures = 0;
  let identityBackoffUntil = 0;
  function noteIdentityFailure() {
    identityFailures += 1;
    identityBackoffUntil = Date.now() + Math.min(300_000, 15_000 * 2 ** Math.min(identityFailures - 1, 5));
  }

  async function verifyJarvisIdentity({ showPrompt = true, preferLive = false, forceRetry = false } = {}) {
    if (identityVerificationPending) return false;
    if (!forceRetry && !showPrompt && !preferLive && Date.now() < identityBackoffUntil) return false;
    // Prefer current SSO in the Mendix client. A visible profile menu is a
    // fallback, NEVER a saved identity from an earlier Chrome session.
    const pageIdentity = await readJarvisSessionFromPage({ force: forceRetry || preferLive || showPrompt });
    const identity = pageIdentity || readJarvisIdentity({ preferLive: true });
    if (!identity) {
      log("Kein Jarvis-Profil erkannt; Backend-Aufruf wird noch nicht gestartet.");
      noteIdentityFailure();
      verifiedUser = null;
      identityToken = "";
      employeeNode.textContent = "Jarvis-Profil nicht erkannt";
      if (showPrompt) {
        notice.textContent = "Bitte oben rechts einmal dein Jarvis-Profil öffnen. Danach wird deine SSO-Identität automatisch übernommen.";
        notice.classList.add("open");
      }
      return false;
    }

    const rejectionKey = `${identity.jarvisUserName.toLowerCase()}|${identity.email.toLowerCase()}`;
    if (!forceRetry && rejectionKey === lastRejectedEmail && Date.now() - lastRejectedAt < 30_000 && !showPrompt) return false;

    identityVerificationPending = true;
    const response = await chrome.runtime.sendMessage({ type: "VERIFY_JARVIS_IDENTITY", identity })
      .catch(() => null)
      .finally(() => { identityVerificationPending = false; });
    log("Identitätsprüfung beendet", { ok: Boolean(response?.ok), message: response?.message || "" });
    if (!response?.ok) {
      verifiedUser = null;
      identityToken = "";
      lastRejectedEmail = rejectionKey;
      lastRejectedAt = Date.now();
      noteIdentityFailure();
      employeeNode.textContent = identity.email || identity.jarvisUserName || "Jarvis-Benutzer";
      const keyProblem = /application key/i.test(String(response?.message || ""));
      showNotice(keyProblem
        ? "Der App-Schlüssel auf diesem PC fehlt oder ist veraltet. Bitte den aktuellen Schlüssel eintragen (oder von der IT zentral verteilen lassen)."
        : (response?.message || "Jarvis-Benutzer konnte nicht verifiziert werden."), { withSettings: keyProblem });
      return false;
    }

    identityFailures = 0;
    identityBackoffUntil = 0;
    verifiedUser = response.user;
    identityToken = response.token;
    lastRejectedEmail = "";
    lastRejectedAt = 0;
    // Deliberately do NOT persist SSO usernames across page sessions or staff.
    // The VM remains authoritative for employee mapping and permissions.
    // Close the menu again when ODIN GO opened it only for the first read.
    if (profileButtonUsedForProbe) {
      // Close the menu only when it is still open; a click on a closed menu would reopen it.
      if (profileButtonUsedForProbe.isConnected && profileButtonUsedForProbe.getAttribute("aria-expanded") !== "false") profileButtonUsedForProbe.click();
      profileButtonUsedForProbe = null;
    }
    renderVerifiedEmployee();
    notice.classList.remove("open");
    // Patrick Brode receives the configured passwordless admin access as soon
    // as the Jarvis identity has been verified.
    renderTabs();
    await loadReceivedNotificationKeys();
    void loadLauncherPosition();
    void loadJarvisNotifications();
    void loadStaffing();
    return true;
  }

  function getNotificationKey(item) {
    return `${Number(item?.id)}:${String(item?.occurrence_key || (item?.preview ? "preview" : "current"))}`;
  }

  // The notification is shown in its own Chrome window (notification.html), not inside Jarvis. The in-page card
  // below is only the fallback when Chrome refuses to open the window.
  let notificationWindowOpen = false;
  function closeCurrentNotification() {
    if (notificationWindowOpen) {
      notificationWindowOpen = false;
      void chrome.runtime.sendMessage({ type: "CLOSE_NOTIFICATION_WINDOW" }).catch(() => {});
    }
    notificationPopup.classList.remove("open");
    notificationPopup.classList.remove("instruction");
    if (activeNotificationKey) queuedNotificationIds.delete(activeNotificationKey);
    activeNotificationId = null;
    activeNotificationKey = null;
    activeNotification = null;
  }

  function showNextJarvisNotification() {
    if (notificationPopup.classList.contains("open") || notificationWindowOpen) return;
    const item = pendingNotifications.shift();
    if (!item) return;
    markNotificationReceived(item);
    activeNotificationId = Number(item.id);
    activeNotificationKey = getNotificationKey(item);
    activeNotification = item;
    notificationTitle.textContent = item.title || "Notification";
    notificationBody.textContent = item.body || "";
    notificationMeta.textContent = `Erstellt von ${item.created_by || "Unbekannt"}${item.created_at ? ` · ${new Date(item.created_at).toLocaleString("de-DE")}` : ""}`;
    notificationWindowOpen = true;
    void chrome.runtime.sendMessage({ type: "OPEN_NOTIFICATION_WINDOW", item, identityToken }).catch(() => null).then((response) => {
      if (response?.ok) return;
      // Fallback: show the card inside the page.
      notificationWindowOpen = false;
      console.warn("ODIN GO: Notification-Fenster konnte nicht geöffnet werden, Anzeige in der Seite.", response?.message || "");
      notificationPopup.classList.toggle("instruction", item.notification_kind === "instruction");
      notificationPopup.classList.add("open");
    });
    notificationClose.onclick = async () => {
      const notificationKey = getNotificationKey(item);
      closeCurrentNotification();
      if (!item.preview) {
        const response = await chrome.runtime.sendMessage({ type: "DISMISS_JARVIS_NOTIFICATION", id: item.id, identityToken }).catch(() => null);
        if (!response?.ok) {
          sessionSnoozedNotifications.add(notificationKey);
          console.warn("ODIN GO: Notification konnte nicht bestätigt werden und bleibt für diese Sitzung ausgeblendet.", response?.message || "Unbekannter Fehler");
        }
      }
      window.setTimeout(() => {
        showNextJarvisNotification();
        if (!item.preview) void loadJarvisNotifications();
      }, 180);
    };
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type !== "NOTIFICATION_WINDOW_CLOSED") return;
    if (!notificationWindowOpen && !activeNotification) return;
    const item = activeNotification;
    const key = message.key || (item ? getNotificationKey(item) : "");
    notificationWindowOpen = false;
    closeCurrentNotification();
    // Closed without confirming: hidden for this session; it returns after the next page load.
    if (!message.dismissed && key) sessionSnoozedNotifications.add(key);
    window.setTimeout(() => {
      showNextJarvisNotification();
      if (item && !item.preview) void loadJarvisNotifications();
    }, 180);
  });

  async function loadJarvisNotifications() {
    if (!identityToken || notificationLoadPending) return;
    notificationLoadPending = true;
    try {
      const response = await chrome.runtime.sendMessage({ type: "GET_JARVIS_NOTIFICATIONS", identityToken });
      if (!response?.ok) {
        if (Number(response?.status) === 401) {
          identityToken = "";
          const refreshed = await verifyJarvisIdentity({ showPrompt: false });
          if (refreshed) window.setTimeout(() => void loadJarvisNotifications(), 0);
          return;
        }
        console.warn("ODIN GO: Notifications konnten nicht geladen werden.", response?.message || "Unbekannter Fehler");
        return;
      }
      const notifications = Array.isArray(response.notifications) ? response.notifications : [];
      if (response.enabled === false) {
        pendingNotifications = [];
        queuedNotificationIds.clear();
        if (activeNotification && !activeNotification.preview) closeCurrentNotification();
        return;
      }

      const availableKeys = new Set(notifications.map(getNotificationKey));
      pendingNotifications = pendingNotifications.filter((item) => item.preview || availableKeys.has(getNotificationKey(item)));
      if (activeNotification && !activeNotification.preview && !availableKeys.has(getNotificationKey(activeNotification))) {
        closeCurrentNotification();
      }

      queuedNotificationIds.clear();
      if (activeNotificationKey) queuedNotificationIds.add(activeNotificationKey);
      for (const item of pendingNotifications) queuedNotificationIds.add(getNotificationKey(item));

      for (const item of notifications) {
        const notificationId = Number(item?.id);
        const notificationKey = getNotificationKey(item);
        if (!Number.isInteger(notificationId) || notificationId === activeNotificationId || queuedNotificationIds.has(notificationKey) || sessionSnoozedNotifications.has(notificationKey) || receivedNotificationKeys.has(notificationKey)) continue;
        queuedNotificationIds.add(notificationKey);
        pendingNotifications.push(item);
      }
      showNextJarvisNotification();
    } finally {
      notificationLoadPending = false;
    }
  }

  async function loadStaffing() {
    if (!identityToken) return;
    const response = await chrome.runtime.sendMessage({ type: "GET_JARVIS_STAFFING", identityToken }).catch(() => null);
    if (!response?.ok) return;
    staffingNode.querySelector(".early").textContent = `Früh ${response.staffing?.early ?? 0}`;
    staffingNode.querySelector(".late").textContent = `Spät ${response.staffing?.late ?? 0}`;
    staffingNode.querySelector(".night").textContent = `Nacht ${response.staffing?.night ?? 0}`;
  }

  function isTrustedPlannerMessage(event) {
    try {
      return event.source === iframe.contentWindow && event.origin === new URL(normalizeBaseUrl()).origin;
    } catch {
      return false;
    }
  }

  // Single place for the window size: panel class, button label and persisted state stay in sync.
  function setWindowExpanded(expanded) {
    panel.classList.toggle("expanded", expanded);
    const label = expanded ? "Fenster verkleinern" : "Fenster vergroessern";
    expandButton.title = label;
    expandButton.setAttribute("aria-label", label);
    void chrome.storage.local.set({ odinGoWindowExpanded: expanded });
  }

  window.addEventListener("message", (event) => {
    if (!isTrustedPlannerMessage(event) || !event.data || typeof event.data !== "object") return;
    if (event.data.type === "ODIN_GO_EXTENSION_PING") {
      event.source?.postMessage({ type: "ODIN_GO_EXTENSION_PONG", requestId: event.data.requestId }, event.origin);
      return;
    }
    if (event.data.type === "ODIN_GO_APP_READY") {
      iframeAppReady = true;
      window.clearTimeout(iframeLoadTimeout);
      offlineFallback.classList.remove("open");
      // The app restarts with a collapsed button; tell it the real window state.
      event.source?.postMessage({ type: "ODIN_GO_EXPAND_STATE", expanded: panel.classList.contains("expanded") }, event.origin);
      event.source?.postMessage({ type: "ODIN_GO_PANEL_VISIBLE", visible: backdrop.classList.contains("open") }, event.origin);
      return;
    }
    if (event.data.type === "ODIN_GO_CLOSE") {
      setWorkspaceOpen(false);
      return;
    }
    if (event.data.type === "ODIN_GO_TOGGLE_EXPAND") {
      setWindowExpanded(event.data.expanded === true);
      return;
    }
    if (event.data.type === "ODIN_GO_ACTIVE_PATH") {
      try {
        const path = new URL(String(event.data.path || ""), normalizeBaseUrl()).pathname;
        if (path.startsWith("/odin-go/")) remoteWorkspacePath = path;
      } catch {
        // Ignore malformed navigation state from the embedded application.
      }
      return;
    }
    if (event.data.type === "ODIN_GO_ADMIN_SESSION") {
      const token = String(event.data.token || "").trim();
      if (!token) return;
      adminToken = token;
      void chrome.runtime.sendMessage({ type: "SET_ADMIN_SESSION", token });
      return;
    }
    if (event.data.type === "ODIN_GO_NOTIFICATION_PREVIEW") {
      const item = event.data.notification;
      if (!item || typeof item !== "object" || !String(item.title || "").trim()) return;
      const preview = { ...item, id: Number(item.id) || -Date.now(), preview: true, occurrence_key: `preview-${Date.now()}` };
      const previewKey = getNotificationKey(preview);
      queuedNotificationIds.add(previewKey);
      pendingNotifications.unshift(preview);
      showNextJarvisNotification();
      return;
    }
    if (event.data.type === "ODIN_GO_NOTIFICATIONS_CHANGED") {
      void (async () => {
        if (!identityToken) await verifyJarvisIdentity({ showPrompt: false });
        await loadJarvisNotifications();
      })();
    }
  });

  // Launcher is stationary. Do not capture or cancel Jarvis pointer events.

  // Stable entry point: modifier keys no longer reopen a cross-origin iframe
  // inside the Mendix document. Old diagnostics are kept as inert code for audit.
  launcher.addEventListener("click", (event) => {
    if (suppressLauncherClick) return;
    event.preventDefault();
    void openWorkspace();
  });
  iframeDiagnosticClose.addEventListener('click', () => setWorkspaceOpen(false));
  visualProbeClose.addEventListener('click', () => setWorkspaceOpen(false));
  closeButton.addEventListener("click", () => setWorkspaceOpen(false));
  offlineFallbackClose.addEventListener("click", () => setWorkspaceOpen(false));
  backdrop.addEventListener("click", (event) => { if (event.target === backdrop) setWorkspaceOpen(false); });
  optionsButton.addEventListener("click", () => chrome.runtime.sendMessage({ type: "OPEN_OPTIONS" }));
  expandButton.addEventListener("click", () => setWindowExpanded(!panel.classList.contains("expanded")));

  // Deliberately do NOT swallow pointerdown/mousedown/mouseup/click at the document boundary.
  // The overlay physically covers Jarvis, and native Mendix controls aren't the target.
  // Swallowing only part of a pointer sequence may leave global Mendix state hanging.
  for (const eventName of ['keydown', 'keyup', 'keypress', 'beforeinput', 'input']) {
    root.querySelector('.panel').addEventListener(eventName, (event) => event.stopPropagation());
  }

  adminForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    adminError.textContent = "Prüfe Passwort ...";
    const password = new FormData(adminForm).get("password");
    const response = await chrome.runtime.sendMessage({ type: "UNLOCK_ADMIN", password });
    if (!response?.ok) {
      adminError.textContent = response?.message || "Admin-Freigabe fehlgeschlagen.";
      return;
    }
    adminToken = response.token;
    adminForm.reset();
    adminError.textContent = "";
    selectTab("admin", "/admin-settings");
  });

  // The profile menu can already be open when the content script starts. Verify
  // immediately and keep checking briefly until Jarvis exposes the SSO profile.
  loadSettings().then(() => verifyJarvisIdentity({ showPrompt: false }));
  void restoreAdminAccess();
  chrome.storage.local.get("odinGoWindowExpanded").then((saved) => {
    if (saved?.odinGoWindowExpanded === true) setWindowExpanded(true);
  }).catch(() => {});
  void clearLegacyIdentityCache();
  window.setTimeout(performOneTimeProfileProbe, 900);
  // Jarvis is a DOM-heavy single-page app. Everything below runs on its main
  // thread, so the identity scans must stay rare and must never run inside a
  // click handler: they walk thousands of nodes and force layout.
  const IDENTITY_SCAN_MIN_INTERVAL_MS = 5_000;
  let identityVerificationTimer = null;
  let lastIdentityScanAt = 0;
  function scheduleIdentityVerification(delay = 700) {
    if (identityToken || identityVerificationTimer) return;
    const sinceLastScan = Date.now() - lastIdentityScanAt;
    const wait = Math.max(delay, IDENTITY_SCAN_MIN_INTERVAL_MS - sinceLastScan);
    identityVerificationTimer = window.setTimeout(() => {
      identityVerificationTimer = null;
      if (identityToken) return;
      lastIdentityScanAt = Date.now();
      // Run when the page is idle so a click in Jarvis is never queued behind the scan.
      const run = () => void verifyJarvisIdentity({ showPrompt: false });
      if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(run, { timeout: 2_000 });
      else run();
    }, wait);
  }
  // Jarvis mutates its DOM constantly; once verified the observer is pointless.
  const identityObserver = new MutationObserver(() => {
    if (identityToken) {
      identityObserver.disconnect();
      return;
    }
    scheduleIdentityVerification();
  });
  identityObserver.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("click", (event) => {
    if (identityToken) return;
    // The profile button sits in the top-right corner: ignore every other click
    // without touching the DOM, and defer the lookup out of the click handler.
    if (event.clientY > 90 || event.clientX < window.innerWidth * 0.72) return;
    const target = event.target;
    window.setTimeout(() => {
      const profileButton = findJarvisProfileButton();
      if (profileButton && target instanceof Node && (target === profileButton || profileButton.contains(target))) {
        preferLiveProfileIdentity = true;
        window.setTimeout(() => {
          if (!preferLiveProfileIdentity) return;
          preferLiveProfileIdentity = false;
          void verifyJarvisIdentity({ showPrompt: false, preferLive: true });
        }, 550);
        return;
      }
      scheduleIdentityVerification(150);
    }, 0);
  }, { passive: true });
  window.setInterval(() => {
    if (identityToken || document.visibilityState !== "visible") return;
    void verifyJarvisIdentity({ showPrompt: false });
    performOneTimeProfileProbe();
  }, 10_000);
  window.setInterval(() => {
    if (document.visibilityState === "visible") void loadJarvisNotifications();
  }, 15_000);
  window.addEventListener("focus", () => {
    if (identityToken) void loadJarvisNotifications();
    else scheduleIdentityVerification(0);
  }, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void loadJarvisNotifications();
  });
  positionLauncher();
  let resizeFrame = 0;
  window.addEventListener('resize', () => {
    if (resizeFrame) return;
    resizeFrame = window.requestAnimationFrame(() => {
      resizeFrame = 0;
      positionLauncher();
    });
  }, { passive: true });
  window.setTimeout(positionLauncher, 800);
  window.setTimeout(positionLauncher, 2000);
  window.setTimeout(positionLauncher, 7000);
  window.setTimeout(positionLauncher, 15000);
  // Recalculate the floating overlay as Jarvis navigates. No DOM injection.
  // Jarvis may replace its navigation after the first paint. Two verified readings
  // are required before adopting any *real* layout change. No native DOM writes.
  let pendingNavChangeKey = '';
  function refreshNativeNavigation() {
    if (document.visibilityState !== 'visible' || backdrop.classList.contains('open')) return;
    if (!stableLauncherGeometry) { positionLauncher(); return; }
    alignFooterTenSlots();
    const newer = measureNativeNavigation();
    if (!newer) { pendingNavChangeKey=''; return; }
    const old=stableLauncherGeometry;
    const needsUpdate = Math.abs(newer.top-old.top)>2 ||
      Math.abs(newer.iconTop-old.iconTop)>2 ||
      Math.abs(newer.labelTop-old.labelTop)>2 ||
      Math.abs(newer.iconSize-old.iconSize)>2 ||
      Math.abs(newer.width-old.width)>3 ||
      Math.abs(newer.fontSize-old.fontSize)>.5 || newer.fontFamily!==old.fontFamily;
    if (!needsUpdate) {pendingNavChangeKey='';return;}
    const key=[newer.top,newer.iconTop,newer.labelTop,newer.iconSize,newer.fontSize,newer.fontFamily,newer.width].join(':');
    if (key!==pendingNavChangeKey) {
      pendingNavChangeKey=key;
      window.setTimeout(refreshNativeNavigation,300);
      return;
    }
    stableLauncherGeometry=newer;
    pendingNavChangeKey='';
    applyNavigationGeometry(newer);
    console.info('[ODIN GO][NAV ADJUSTED] '+JSON.stringify({iconY:newer.top+newer.iconTop,labelY:newer.top+newer.labelTop}));
  }
  window.setInterval(refreshNativeNavigation,5000);
})();
