import { DEFAULTS, KEY, sanitize, type Settings } from '../../lib/settings';
import { mountUi } from './ui';
import './base.css';

// Everything twitch–minimal changes is in base.css, gated on html[data-tm]. This script
// only writes the switches onto <html> (data-tm, data-tm-names="soft", …) and mounts the
// rail and the ⌘K palette (ui.ts). A copy of the settings lives in twitch.tv's own localStorage so the very
// first paint, before chrome.storage answers, already looks right.
export default defineContentScript({
  matches: ['https://www.twitch.tv/*', 'https://twitch.tv/*'],
  runAt: 'document_start',
  // Frames too, but only ours: the sheet (ui.ts) shows your pages in a frame named
  // tm-sheet. Any other frame Twitch makes is left alone.
  allFrames: true,
  main() {
    const framed = window !== window.top;
    if (framed && window.name !== 'tm-sheet') return;
    const html = document.documentElement;
    if (framed) html.setAttribute('data-tm-frame', '');
    let settings: Settings = readMirror();
    apply(settings);

    browser.storage.local.get(KEY).then((got) => {
      settings = sanitize(got[KEY]);
      apply(settings);
      writeMirror(settings);
    });
    let ui: ReturnType<typeof mountUi> | null = null;
    browser.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[KEY]) return;
      settings = sanitize(changes[KEY].newValue);
      apply(settings);
      writeMirror(settings);
      ui?.update();
    });

    const save = (patch: Partial<Settings>) => {
      settings = { ...settings, ...patch };
      apply(settings);
      writeMirror(settings);
      void browser.storage.local.set({ [KEY]: settings });
    };

    if (framed) {
      sheetFrame();
      return;
    }
    // Mounted at once, before Twitch draws anything: base.css folds Twitch's bar and sidebar
    // only while the rail is on the page (html:has(> twitch-minimal-ui)), so waiting for the
    // page to load let the stock bar flash in the corner first. Everything the rail reads,
    // it reads on its own beat, so an empty page at first is fine.
    ui = mountUi({ settings: () => settings, save });

    function apply(s: Settings) {
      if (!s.enabled) {
        for (const a of [...html.attributes]) if (a.name === 'data-tm' || a.name.startsWith('data-tm-')) html.removeAttribute(a.name);
        return;
      }
      html.setAttribute('data-tm', '');
      for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) {
        if (k === 'enabled') continue;
        html.setAttribute(`data-tm-${k.toLowerCase()}`, String(s[k]));
      }
    }
  },
});

// Inside the sheet: esc closes it, and a link to anywhere that isn't one of your pages
// closes it and goes there in the main window.
const SHEET = /^\/(drops|settings|subscriptions|wallet|inventory)(\/|$)/i;
function sheetFrame() {
  const tell = (msg: { tm: 'close' } | { tm: 'go'; href: string }) => window.top?.postMessage(msg, location.origin);
  // The page's own title says what the palette's bar already says: the heading above the
  // page's tabs is marked, and base.css hides it.
  window.setInterval(() => {
    const tabs = document.querySelector('main [role="tablist"]');
    if (!tabs) return;
    const top = tabs.getBoundingClientRect().top;
    for (const h of document.querySelectorAll('main :is(h1, h2, h3):not([data-tm-dup])')) {
      if (h.getBoundingClientRect().bottom <= top && !h.closest('[role="tablist"]')) h.setAttribute('data-tm-dup', '');
    }
  }, 400);
  window.addEventListener(
    'keydown',
    (e) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if (e.key === 'Escape' && !typing && !document.querySelector('[role="dialog"]')) {
        e.preventDefault();
        tell({ tm: 'close' });
      }
    },
    true,
  );
  document.addEventListener(
    'click',
    (e) => {
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank') return;
      const url = new URL(a.href, location.href);
      if (url.origin === location.origin && SHEET.test(url.pathname)) return;
      e.preventDefault();
      e.stopPropagation();
      tell({ tm: 'go', href: url.origin === location.origin ? url.pathname + url.search : url.href });
    },
    true,
  );
}

function readMirror(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    return sanitize(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULTS };
  }
}

function writeMirror(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private window or blocked storage: chrome.storage still has it */
  }
}
