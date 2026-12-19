(() => {
  'use strict';
  const frame = document.querySelector('#odin');
  const status = document.querySelector('#status');
  const notice = document.querySelector('#notice');
  const noticeText = document.querySelector('#notice-text');
  let origin = '';
  let ready = false;
  const sessionId = new URLSearchParams(location.search).get('session') || '';
  const key = `odinGoIsolatedSession:${sessionId}`;
  const say = (text) => { status.textContent = text; };
  const warn = (text) => {
    noticeText.textContent = text;
    notice.setAttribute('aria-hidden','false');
  };
  document.querySelector('#dismiss').addEventListener('click', () => notice.setAttribute('aria-hidden','true'));
  document.querySelector('#close').addEventListener('click', () => window.close());
  document.querySelector('#reload').addEventListener('click', () => {
    if (!frame.src || frame.src === 'about:blank') return;
    ready = false;
    say('Lädt…');
    frame.src = frame.src;
  });
  if (!/^[0-9a-f-]{36}$/.test(sessionId)) {
    warn('Die ODIN-GO-Sitzung ist ungültig. Bitte über den Button in Jarvis erneut öffnen.');
    say('Nicht verbunden');
    return;
  }
  chrome.storage.session.get(key).then((data) => {
    const session = data[key];
    if (!session || Date.now() - session.createdAt > 12*60*60*1000) {
      warn('Die Sitzung ist abgelaufen. Fenster schließen und über Jarvis erneut starten.');
      say('Abgelaufen');
      return;
    }
    const target = new URL(session.url);
    if (target.protocol !== 'https:' || target.origin !== session.expectedOrigin) {
      warn('Unsichere oder unerwartete ODIN-GO-Adresse blockiert.');
      say('Blockiert');
      return;
    }
    origin = target.origin;
    frame.src = session.url;
    say('Lädt…');
    window.setTimeout(() => {
      if (!ready) {
        say('Ladestatus unbekannt');
        warn('ODIN GO hat noch keinen Ladeabschluss gemeldet. Falls das Fenster leer bleibt, könnte die Webseite die Einbettung in ein Chrome-Erweiterungsfenster verbieten. Jarvis bleibt davon unbeeinträchtigt.');
      }
    },12000);
  }).catch(() => {
    warn('Die Sitzungsdaten konnten nicht geladen werden.');
    say('Fehler');
  });
  window.addEventListener('message', (event) => {
    if (!origin || event.origin !== origin || event.source !== frame.contentWindow ||
        !event.data || typeof event.data !== 'object') return;
    const reply = (data) => event.source?.postMessage(data,origin);
    switch(event.data.type) {
      case 'ODIN_GO_EXTENSION_PING':
        reply({type:'ODIN_GO_EXTENSION_PONG',requestId:event.data.requestId});
        break;
      case 'ODIN_GO_APP_READY':
        ready = true;
        say('Verbunden');
        notice.setAttribute('aria-hidden','true');
        reply({type:'ODIN_GO_PANEL_VISIBLE',visible:true});
        reply({type:'ODIN_GO_EXPAND_STATE',expanded:true});
        break;
      case 'ODIN_GO_CLOSE':
        window.close();
        break;
      case 'ODIN_GO_TOGGLE_EXPAND':
        void chrome.windows.getCurrent().then((win) =>
          chrome.windows.update(win.id, {state:event.data.expanded===true?'maximized':'normal'})
        ).catch(()=>{});
        break;
      case 'ODIN_GO_ADMIN_SESSION':
        if (typeof event.data.token === 'string' && event.data.token.trim()) {
          void chrome.runtime.sendMessage({type:'SET_ADMIN_SESSION',token:event.data.token.trim()});
        }
        break;
      // The Jarvis notification bridge is intentionally NOT emulated here.
      // Browser-side notifications remain owned by the Jarvis content script.
      default: break;
    }
  });
})();
