import { CHOICES, DEFAULTS, type Settings } from '../../lib/settings';

// The rail (a column of words where Twitch's top bar and sidebar were) and the ⌘K
// palette. Both live in one closed shadow root hung off <html>, outside React's
// tree, so Twitch can neither restyle nor re-render them. Colors come from the
// page's --tm-* tokens, which inherit through the shadow boundary.
//
// The live channels in the rail are read off Twitch's own sidebar, which stays in
// the page (out of sight) so Twitch keeps it current.

type Deps = { settings: () => Settings; save: (s: Partial<Settings>) => void };
type Channel = { login: string; name: string; game: string; viewers: string };
type Key = keyof typeof CHOICES | 'enabled';
type Cmd = {
  group: string;
  label: string;
  hint?: string;
  run?: () => void;
  key?: Key;
  note?: string;
  /** The group's heading when it differs from the group's name; '' draws a rule. */
  head?: string;
  /** An on/off switch that isn't one of ours (Twitch's dark theme). */
  flip?: { on: () => boolean; set: (v: boolean) => void };
};
type Tune = { key: Key; label: string; note: string; show?: Record<string, string> };

const TUNE: Tune[] = [
  { key: 'chatSize', label: 'chat text size', note: 'in px' },
  { key: 'names', label: 'chatter names', note: 'their own colors, softened, or plain' },
  { key: 'badges', label: 'chat badges', note: 'sub, mod and prime badges before names' },
  { key: 'extras', label: 'chat extras', note: 'leaderboard, pinned highlights, hype trains' },
  { key: 'avatars', label: 'avatars', note: 'pictures beside channel names' },
  { key: 'recs', label: 'recommendations', note: '“viewers also watch” under your channels' },
  { key: 'panels', label: 'channel panels', note: 'the image panels under about' },
  { key: 'tags', label: 'tags', note: 'on stream cards and under titles' },
  { key: 'case', label: 'labels', note: 'menus, tabs and buttons; names and chat never change', show: { lower: 'lowercase', twitch: 'as twitch writes' } },
  { key: 'enabled', label: 'twitch–minimal', note: 'off is stock twitch (also ⌥⇧t or the toolbar icon)' },
];

// Account rows that open one level deeper in the palette instead of going straight to a page:
// the row's words (matched loosely) and the sections it holds.
const DEEPER: { match: RegExp; title: string; rows: { label: string; path: string }[] }[] = [
  {
    match: /^settings$/i,
    title: 'settings',
    rows: [
      { label: 'profile', path: '/settings/profile' },
      { label: 'notifications', path: '/settings/notifications' },
      { label: 'security and privacy', path: '/settings/security' },
      { label: 'connections', path: '/settings/connections' },
      { label: 'prime gaming', path: '/settings/prime' },
    ],
  },
  {
    match: /drops/i,
    title: 'drops & rewards',
    rows: [
      { label: 'inventory', path: '/drops/inventory' },
      { label: 'campaigns', path: '/drops/campaigns' },
    ],
  },
];

// Your own pages (drops, settings, subscriptions, wallet) open from the account palette inside
// the palette itself: the page, in a frame, with the page you were on still behind it.
const SHEET = /^\/(drops|settings|subscriptions|wallet|inventory)(\/|$)/i;

const MAC = navigator.platform.includes('Mac');
const MOD = MAC ? '⌘' : 'ctrl ';
// A Twitch login: 4–25 letters, digits or underscores.
const LOGIN = /^[a-z0-9_]{4,25}$/i;
// Paths that are Twitch's own pages, never a channel.
const NOT_CHANNEL = /^\/(directory|search|settings|subscriptions|inventory|wallet|drops|videos|downloads|jobs|p|u|turbo|friends|messages|moderator|popout|embed)(\/|$)/i;

const NAV = [
  { label: 'home', path: '/', match: (p: string) => p === '/' },
  { label: 'following', path: '/directory/following', match: (p: string) => p.startsWith('/directory/following') },
  { label: 'browse', path: '/directory', match: (p: string) => p.startsWith('/directory') && !p.startsWith('/directory/following') },
];

export function mountUi(d: Deps) {
  const host = document.createElement('twitch-minimal-ui');
  host.style.cssText = 'all:initial;position:fixed;inset:0 auto auto 0;z-index:2147483000;';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>${STYLE}</style>
    <nav class="rail" aria-label="twitch–minimal">
      <div class="items"></div>
      <div class="inbox"></div>
      <div class="gap"></div>
      <a href="#" data-act="search">search <kbd>/</kbd></a>
      <a href="#" data-act="tune">tune <kbd>${MOD}k</kbd></a>
      <div class="live"></div>
    </nav>
    <div class="scrim" hidden>
      <div class="pal" role="dialog" aria-label="twitch–minimal palette">
        <label class="bar"><kbd>${MOD}k</kbd><input spellcheck="false" autocomplete="off" placeholder="go to a channel, search, tune…"><span class="esc">esc</span></label>
        <div class="list" role="listbox"></div>
        <div class="view"><div class="wait">loading…</div></div>
        <div class="foot"><span>twitch–minimal</span><span>${MAC ? '⌥⇧t' : 'alt+shift+t'} turns it off</span></div>
      </div>
    </div>`;
  document.documentElement.append(host);

  const $ = <T extends Element>(q: string) => root.querySelector(q) as T;
  const rail = $<HTMLElement>('.rail');
  const items = $<HTMLElement>('.items');
  const liveEl = $<HTMLElement>('.live');
  const inboxEl = $<HTMLElement>('.inbox');
  const scrim = $<HTMLElement>('.scrim');
  const input = $<HTMLInputElement>('input');
  const list = $<HTMLElement>('.list');

  // Keys typed into the palette must never reach Twitch's own shortcuts (the player's f, m, k…).
  for (const t of ['keydown', 'keyup', 'keypress'] as const) root.addEventListener(t, (e) => e.stopPropagation());

  // ── Going places ─────────────────────────────────────────────────────────
  // Twitch is one page that swaps its views. Clicking one of its own links to the same
  // place keeps it that way (no reload); with none on the page, an ordinary page load.
  function go(path: string) {
    closePal();
    const own = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')].find((a) => a.getAttribute('href') === path);
    if (own) own.click();
    else location.assign(path);
  }

  // ── The rail ─────────────────────────────────────────────────────────────
  function channels(): Channel[] {
    // The first section is yours (followed channels when signed in, Twitch's live picks when not).
    // Others ("viewers also watch") come along only when recommendations are on.
    // Followed channels first, wherever Twitch puts them.
    const sections = [...document.querySelectorAll('.side-nav-section')].sort(
      (a, b) => Number(/follow/i.test(b.getAttribute('aria-label') ?? '')) - Number(/follow/i.test(a.getAttribute('aria-label') ?? '')),
    );
    const keep = d.settings().recs === 'show' ? sections : sections.slice(0, 1);
    const out: Channel[] = [];
    const seen = new Set<string>();
    for (const sec of keep) {
      for (const card of sec.querySelectorAll('.side-nav-card')) {
        const a = (card.matches('a[href]') ? card : card.querySelector('a[href]')) as HTMLAnchorElement | null;
        const login = (a?.getAttribute('href') ?? '').replace(/^\//, '').split(/[/?#]/)[0] ?? '';
        if (!LOGIN.test(login) || seen.has(login.toLowerCase())) continue;
        // Live channels only: an offline one says so where the viewer count would be.
        const status = card.querySelector('.side-nav-card__live-status')?.textContent ?? '';
        if (/offline/i.test(status)) continue;
        seen.add(login.toLowerCase());
        const title = card.querySelector('[data-a-target="side-nav-title"]');
        out.push({
          login,
          name: title?.getAttribute('title') || title?.textContent?.trim() || card.querySelector('img')?.getAttribute('alt') || login,
          game: card.querySelector('.side-nav-card__metadata p')?.textContent?.trim() ?? '',
          viewers: card.querySelector('.side-nav-card__live-status span[aria-hidden]')?.textContent?.trim() ?? '',
        });
      }
    }
    return out;
  }

  // The channel page you're on, read off the page itself: its name and, when live, the viewer
  // count, shortened the way Twitch's own list writes it (60.2K).
  const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  function current(login: string): Channel {
    const name = document.querySelector('.channel-info-content h1')?.textContent?.trim();
    const raw = document.querySelector('[data-a-target="animated-channel-viewers-count"]')?.textContent?.replace(/[^\d]/g, '') ?? '';
    return {
      login,
      name: name && name.toLowerCase() === login ? name : login,
      game: document.querySelector('[data-a-target="stream-game-link"]')?.textContent?.trim() ?? '',
      viewers: raw ? compact.format(Number(raw)) : '',
    };
  }

  // Notifications and whispers: Twitch's own buttons in the top row (signed in only), found by
  // their labels. The rail shows them as words with Twitch's unread count; a click presses
  // Twitch's button, so its own panel opens. base.css makes the icons invisible (they stay put,
  // so the panels still open by the rail).
  const INBOX = [
    { label: 'notifications', re: /notification/i },
    { label: 'whispers', re: /whisper/i },
  ];
  function inboxButtons(): { label: string; button: HTMLElement; count: string }[] {
    const buttons = [...document.querySelectorAll<HTMLElement>('.top-nav__menu > :last-child button')];
    const out = [];
    for (const it of INBOX) {
      const button = buttons.find((b) => it.re.test(`${b.getAttribute('aria-label') ?? ''} ${b.getAttribute('data-a-target') ?? ''}`));
      if (!button) continue;
      // Hide the badge with the icon: mark the widest wrapper holding this button and no other.
      let box: Element = button;
      while (box.parentElement && !box.parentElement.matches('.top-nav__menu > :last-child') && box.parentElement.querySelectorAll('button').length === 1) box = box.parentElement;
      box.setAttribute('data-tm-inbox', it.label);
      // The unread badge is the only number in the button (or its wrapper); "99+" stays as written.
      const badge = (button.parentElement?.textContent ?? button.textContent ?? '').match(/\d+\+?/)?.[0] ?? '';
      out.push({ label: it.label, button, count: badge });
    }
    return out;
  }

  // Twitch's notifications panel, found by its heading. Twitch draws it in a layer of its own
  // over the page (not beside the bell), inside a box its popover code places (data-popper-placement).
  // That box is marked data-tm-panel, which base.css turns into a page right of the rail. Any box
  // around it that would pin a fixed page inside itself (a transform, filter or containment) is
  // marked data-tm-unpin and let go.
  // Twitch's notifications and whispers both open as popovers in a ReactModal portal, each
  // under a header naming it. Whispers' list may not carry that header on every version, so
  // its search box finds it too.
  function findPanel(): { el: Element; kind: string } | null {
    const box = (e: Element) => e.closest('[data-popper-placement]') ?? e.closest('[data-test-selector="center-window__balloon"]');
    for (const h of document.querySelectorAll('.tw-popover-header h1, .tw-popover-header h2, .tw-popover-header h3')) {
      const kind = h.textContent?.trim().toLowerCase();
      if (kind !== 'notifications' && kind !== 'whispers') continue;
      const el = box(h);
      if (el) return { el, kind };
    }
    const search = document.querySelector('[data-a-target="whisper-search-input"], input[placeholder*="search for people" i]');
    const el = search && box(search);
    return el ? { el, kind: 'whispers' } : null;
  }
  let panel: Element | null = null;
  let panelKind = '';
  function markPanel() {
    const found = findPanel();
    if (found?.el === panel && found?.kind === panelKind) return;
    for (const e of document.querySelectorAll('[data-tm-panel], [data-tm-unpin]')) e.removeAttribute(e.hasAttribute('data-tm-panel') ? 'data-tm-panel' : 'data-tm-unpin');
    panel = found?.el ?? null;
    panelKind = found?.kind ?? '';
    if (!panel) return;
    panel.setAttribute('data-tm-panel', panelKind);
    for (let a = panel.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.transform !== 'none' || cs.filter !== 'none' || cs.contain !== 'none' || cs.willChange.includes('transform') || cs.backdropFilter !== 'none') a.setAttribute('data-tm-unpin', '');
    }
  }
  function panelOpen(label: string): boolean {
    return label === panelKind && !!panel?.isConnected;
  }

  let drawn = '';
  function drawRail() {
    markPanel();
    const path = location.pathname;
    const here = (path.replace(/^\//, '').split('/')[0] ?? '').toLowerCase();
    // Channel pages keep the whole width (video and chat need it); every other page is one centered
    // column with the rail beside it. base.css reads this.
    document.documentElement.setAttribute('data-tm-page', !NOT_CHANNEL.test(path) && LOGIN.test(here) ? 'channel' : 'column');
    const live = channels();
    // The channel you're on always has a line (and the dot), even when Twitch leaves it out of
    // its own list, as it does with the one you're watching when you're signed out.
    const onChannel = !NOT_CHANNEL.test(path) && LOGIN.test(here);
    if (onChannel && !live.some((c) => c.login.toLowerCase() === here)) live.unshift(current(here));
    const inbox = inboxButtons();
    const key = path + '|' + inbox.map((i) => i.label + i.count + panelOpen(i.label)).join(',') + '|' + live.map((c) => c.login + c.viewers + c.game).join(',');
    if (key === drawn) return;
    drawn = key;
    inboxEl.innerHTML = inbox.map((i) => `<a href="#" data-inbox="${i.label}" class="${panelOpen(i.label) ? 'on' : ''}">${i.label}${i.count ? `<span class="n hot">${esc(i.count)}</span>` : ''}</a>`).join('');
    const inboxOn = inbox.some((i) => panelOpen(i.label));
    items.innerHTML = NAV.map((n) => `<a href="${n.path}" data-go="${n.path}" class="${!inboxOn && n.match(path) ? 'on' : ''}">${n.label}</a>`).join('');
    liveEl.innerHTML = live
      .map((c) => {
        const on = !NOT_CHANNEL.test(path) && c.login.toLowerCase() === here;
        return `<a href="/${esc(c.login)}" data-go="/${esc(c.login)}" class="${on ? 'on' : ''}" title="${esc(c.game)}"><span class="nm">${esc(c.name)}</span><span class="n">${esc(c.viewers)}</span></a>`;
      })
      .join('');
    liveEl.hidden = !live.length;
  }

  // Twitch's upsells in the top row (the Turbo "try 1-month ad-free" pill, Prime, bits) carry no
  // stable hook, so they're found by their words and marked; base.css hides what's marked.
  // The mark is an attribute only: nothing of Twitch's is moved or removed.
  const UPSELL = /ad-free|turbo|prime|get bits|buy bits/i;
  function upsells() {
    for (const b of document.querySelectorAll('.top-nav__menu > :last-child :is(button, a):not([data-tm-upsell])')) {
      const words = `${b.textContent ?? ''} ${b.getAttribute('aria-label') ?? ''}`;
      if (!UPSELL.test(words)) continue;
      // The widest wrapper that holds this button and nothing else, so no empty gap is left
      // behind, and your own buttons are never caught with it.
      let box: Element = b;
      while (box.parentElement && !box.parentElement.matches('.top-nav__menu > :last-child') && box.parentElement.querySelectorAll('button, a').length === 1) box = box.parentElement;
      box.setAttribute('data-tm-upsell', '');
    }
  }

  function theatre() {
    // Theatre mode takes the whole window: the rail steps aside.
    const on = !!document.querySelector('.persistent-player--theatre, .channel-page__video-player--theatre-mode');
    rail.classList.toggle('away', on);
    document.documentElement.toggleAttribute('data-tm-theatre', on);
  }

  drawRail();
  theatre();
  upsells();
  // Twitch updates its sidebar every few seconds; reading it on a similar beat is cheap
  // and never touches chat, which changes far more often.
  // A collapsed Twitch sidebar keeps only pictures, no names or viewer counts, so the
  // live list would be empty. It's hidden under the rail anyway: open it once.
  let expanded = false;
  const expand = () => {
    if (expanded || !document.querySelector('.side-nav--collapsed')) return;
    const arrow = document.querySelector<HTMLElement>('[data-a-target="side-nav-arrow"]');
    if (arrow) { arrow.click(); expanded = true; }
  };
  window.setInterval(() => {
    expand();
    drawRail();
    theatre();
    upsells();
  }, 1200);
  window.addEventListener('popstate', () => setTimeout(drawRail, 50));
  // A panel opening or closing moves the dot; a click is the only thing that does either.
  document.addEventListener('click', () => setTimeout(drawRail, 120), true);

  // ── The account menu ─────────────────────────────────────────────────────
  // Your picture opens Twitch's account menu. With the rail up, its rows are read into the
  // palette instead (type to filter, arrows, enter), and Twitch's menu stays mounted but
  // out of sight, so every row still runs Twitch's own code when chosen: links go where
  // Twitch sends them, the theme switch flips, "language" opens its list in the palette.
  const TOGGLE = '[data-a-target="user-menu-toggle"]';
  function findMenu(): Element | null {
    const marked = document.querySelector('[data-tm-menu]');
    if (marked?.isConnected) return marked;
    const mark = document.querySelector('[data-a-target="dark-mode-toggle"], [data-a-target="dropdown-logout"]');
    if (!mark) return null;
    return mark.closest('[data-popper-placement]') ?? mark.closest('.tw-balloon') ?? mark.closest('[role="dialog"], [role="menu"]');
  }
  function markMenu(): Element | null {
    const menu = findMenu();
    if (!menu || menu.hasAttribute('data-tm-menu')) return menu;
    for (const e of document.querySelectorAll('[data-tm-menu]')) e.removeAttribute('data-tm-menu');
    menu.setAttribute('data-tm-menu', '');
    return menu;
  }
  const visible = (e: Element) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 || r.height > 0 || getComputedStyle(e).display !== 'none';
  };
  const words = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
  const lower = (t: string) => (d.settings().case === 'lower' ? t.toLowerCase() : t);

  // The menu's rows, in order, split into groups at Twitch's rules. Your picture and name
  // at the top become the first group's heading.
  function accountRows(): Cmd[] {
    const menu = findMenu();
    if (!menu) return [];
    const out: Cmd[] = [];
    let group = 0;
    let head = '';
    const sep = '[role="separator"], hr, .tw-hr, [class*="Divider"], [class*="divider"]';
    const walker = document.createTreeWalker(menu, NodeFilter.SHOW_ELEMENT);
    const seen = new Set<Element>();
    for (let n = walker.nextNode() as Element | null; n; n = walker.nextNode() as Element | null) {
      if (n.matches(sep)) {
        if (out.length && out[out.length - 1]!.group === `account${group}`) group++;
        continue;
      }
      const toggle = n.matches('[data-a-target="dark-mode-toggle"], .tw-toggle') ? n : null;
      if (toggle && ![...seen].some((s) => s.contains(toggle))) {
        const box = toggle.matches('input') ? (toggle as HTMLInputElement) : toggle.querySelector<HTMLInputElement>('input');
        let row: Element = toggle;
        while (row.parentElement && row.parentElement !== menu && !words(row)) row = row.parentElement;
        seen.add(row);
        if (box) {
          out.push({
            group: `account${group}`,
            label: lower(words(row) || 'dark theme'),
            flip: { on: () => box.checked, set: () => box.click() },
          });
        }
        continue;
      }
      if (!n.matches('a[href], button') || n.closest('.tw-toggle') || [...seen].some((s) => s.contains(n))) continue;
      const label = words(n);
      if (!label || !visible(n)) continue;
      seen.add(n);
      if (!out.length && !head && n.querySelector('.tw-avatar, img')) {
        head = label;
        continue;
      }
      const href = n.getAttribute('href') ?? '';
      // Only what's on twitch.tv itself: rows that leave for the creator dashboard, help,
      // appeals or anywhere else are left out.
      if (href) {
        const url = new URL(href, location.href);
        if (!/^(www\.)?twitch\.tv$/.test(url.hostname)) continue;
      }
      const path = href ? new URL(href, location.href).pathname : '';
      const hint = path || (n.getAttribute('aria-haspopup') || /language/i.test(label) ? '›' : '');
      const deeper = DEEPER.find((x) => x.match.test(label));
      out.push(
        deeper
          ? { group: `account${group}`, label: lower(label), hint: '›', run: () => openDeeper(deeper) }
          : SHEET.test(path)
            ? { group: `account${group}`, label: lower(label), hint, run: () => openSheet(path, lower(label)) }
            : { group: `account${group}`, label: lower(label), hint, run: () => runRow(label, !!href) },
      );
    }
    if (out[0]) out[0].head = head ? `signed in as ${head}` : '';
    for (const c of out) if (c.head === undefined) c.head = '';
    return out;
  }

  // Choose a row: find it again by its words (Twitch may have re-rendered the menu, or
  // closed it when focus moved), reopen the menu if it's gone, and click it.
  function runRow(label: string, link: boolean) {
    const find = () => {
      const menu = findMenu();
      return menu && [...menu.querySelectorAll<HTMLElement>('a[href], button')].find((e) => words(e) === label);
    };
    const press = (el: HTMLElement) => {
      el.click();
      if (link) {
        closePal();
        setTimeout(closeMenu, 300);
        return;
      }
      // A button may open a list in place (language) or do its thing and close (log out).
      setTimeout(() => {
        if (findMenu()) {
          accountMode = true;
          input.value = '';
          sel = 0;
          drawList();
        } else closePal();
      }, 120);
    };
    const now = find();
    if (now) return press(now);
    document.querySelector<HTMLElement>(TOGGLE)?.click();
    let n = 0;
    const wait = () => {
      markMenu();
      const el = find();
      if (el) press(el);
      else if (++n < 40) requestAnimationFrame(wait);
    };
    requestAnimationFrame(wait);
  }
  // One level deeper: the palette lists the row's sections, under a "back" row.
  let deeperRows: Cmd[] | null = null;
  function openDeeper(x: (typeof DEEPER)[number]) {
    deeperRows = [
      { group: 'back', head: '', label: '‹ back', hint: 'esc', run: backOut },
      ...x.rows.map((r) => ({ group: 'deeper', head: lower(x.title), label: lower(r.label), hint: r.path, run: () => openSheet(r.path, lower(`${x.title} · ${r.label}`)) })),
    ];
    input.value = '';
    sel = 1;
    drawList();
    input.focus();
  }
  function backOut() {
    deeperRows = null;
    input.value = '';
    sel = 0;
    drawList();
    input.focus();
  }
  function closeMenu() {
    if (findMenu()) document.querySelector<HTMLElement>(TOGGLE)?.click();
  }

  document.addEventListener(
    'click',
    (e) => {
      if (!(e.target as Element).closest?.(TOGGLE) || !document.documentElement.matches(':has(> twitch-minimal-ui)') || innerWidth < 1000) return;
      // Watch a few frames for the menu to mount, then open the palette on its rows.
      let n = 0;
      const look = () => {
        if (markMenu()) {
          openPal('', 'account');
          // Twitch focuses its menu as it opens; take the focus back for the search field.
          for (const ms of [60, 180]) setTimeout(() => !scrim.hidden && input.focus(), ms);
        }
        else if (++n < 40) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    },
    true,
  );
  // Clicks in the palette are ours: Twitch mustn't read them as a click outside its menu.
  for (const t of ['mousedown', 'pointerdown', 'click'] as const) root.addEventListener(t, (e) => e.stopPropagation());

  rail.addEventListener('click', (e) => {
    const a = (e.target as Element).closest('a');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    if (a.dataset.go) {
      go(a.dataset.go);
      setTimeout(drawRail, 150);
    } else if (a.dataset.inbox) {
      inboxButtons().find((i) => i.label === a.dataset.inbox)?.button.click();
      setTimeout(() => {
        drawn = '';
        drawRail();
      }, 400);
    } else if (a.dataset.act === 'search') openPal('');
    else if (a.dataset.act === 'tune') openPal('', 'tune');
  });

  // ── The palette ──────────────────────────────────────────────────────────
  let shown: Cmd[] = [];
  let sel = 0;
  let tuneOnly = false;
  let accountMode = false;
  let lastAccount: Cmd[] = [];

  function commands(q: string): Cmd[] {
    const query = q.trim().toLowerCase();
    if (accountMode && deeperRows) {
      return query ? deeperRows.filter((c) => c.group !== 'back' && c.label.toLowerCase().includes(query)) : deeperRows;
    }
    if (accountMode) {
      // Twitch may have closed its hidden menu meanwhile (a click in a page shown here);
      // the rows read last time still work, since choosing one reopens the menu.
      const read = accountRows();
      if (read.length) lastAccount = read;
      const rows = read.length ? read : lastAccount;
      return query ? rows.filter((c) => c.label.toLowerCase().includes(query)) : rows;
    }
    const tune: Cmd[] = TUNE.map((t) => ({ group: 'tune', label: t.label, key: t.key, note: t.note }));
    if (tuneOnly && !query) return tune;
    const nav: Cmd[] = [
      ...NAV.map((n) => ({ group: 'go' as const, label: n.label, hint: n.path, run: () => go(n.path) })),
      ...inboxButtons().map((i) => ({ group: 'go' as const, label: i.label, hint: i.count, run: () => (closePal(), i.button.click()) })),
    ];
    const live: Cmd[] = channels().map((c) => ({ group: 'live', label: c.name, hint: c.viewers, note: c.game, run: () => go(`/${c.login}`) }));
    if (!query) return [...nav, ...live, ...tune];
    const hit = (c: Cmd) => c.label.toLowerCase().includes(query) || !!c.note?.toLowerCase().includes(query);
    const hits = [...nav, ...live, ...tune].filter(hit).filter((c) => !tuneOnly || c.group === 'tune');
    if (tuneOnly) return hits;
    const login = query.replace(/^@/, '');
    const extra: Cmd[] = [];
    if (LOGIN.test(login) && !live.some((c) => c.label.toLowerCase() === login)) extra.push({ group: 'go', label: `twitch.tv/${login}`, hint: '↵', run: () => go(`/${login}`) });
    extra.push({ group: 'go', label: `search twitch for “${q.trim()}”`, hint: '↵', run: () => go(`/search?term=${encodeURIComponent(q.trim())}`) });
    // A place whose name begins with what you typed comes first.
    const named = hits.filter((c) => c.label.toLowerCase().startsWith(query));
    return [...named, ...hits.filter((c) => !named.includes(c)), ...extra];
  }

  function value(k: Key): string {
    const v = d.settings()[k];
    return typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v);
  }
  function options(k: Key): readonly string[] {
    return k === 'enabled' ? ['on', 'off'] : CHOICES[k];
  }
  function set(k: Key, opt: string) {
    d.save(k === 'enabled' ? { enabled: opt === 'on' } : ({ [k]: opt } as Partial<Settings>));
    // Once something has changed the backdrop clears, so the page shows what the change did.
    scrim.classList.add('peek');
    drawn = '';
    drawRail();
    drawList();
  }

  function drawList() {
    shown = commands(input.value);
    sel = Math.min(sel, Math.max(shown.length - 1, 0));
    list.textContent = '';
    let group = '';
    shown.forEach((c, i) => {
      if (c.group !== group) {
        group = c.group;
        const head = c.head ?? c.group;
        const g = document.createElement('div');
        g.className = head ? 'g' : 'g rule';
        g.textContent = head;
        // A rule between groups, but none above the first.
        if (head || i > 0) list.append(g);
      }
      const it = document.createElement('div');
      it.className = 'it' + (i === sel ? ' sel' : '');
      it.setAttribute('role', 'option');
      if (c.flip) {
        const flip = c.flip;
        const lab = document.createElement('span');
        lab.className = 'nm';
        lab.textContent = c.label;
        const seg = document.createElement('div');
        seg.className = 'seg';
        for (const o of ['on', 'off']) {
          const sp = document.createElement('span');
          sp.textContent = o;
          if ((o === 'on') === flip.on()) sp.className = 'on';
          sp.addEventListener('click', (e) => {
            e.stopPropagation();
            sel = i;
            if ((o === 'on') !== flip.on()) flip.set(o === 'on');
            setTimeout(drawList, 60);
          });
          seg.append(sp);
        }
        it.append(lab, seg);
      } else if (c.group === 'tune' && c.key) {
        const key = c.key;
        const t = TUNE.find((x) => x.key === key)!;
        const lab = document.createElement('div');
        lab.className = 'lab';
        const name = document.createElement('span');
        name.textContent = c.label;
        const small = document.createElement('small');
        small.textContent = c.note ?? '';
        lab.append(name, small);
        const seg = document.createElement('div');
        seg.className = 'seg';
        const cur = value(key);
        const def = key === 'enabled' ? 'on' : String(DEFAULTS[key]);
        for (const o of options(key)) {
          const s = document.createElement('span');
          s.textContent = t.show?.[o] ?? o;
          if (o === cur) s.className = 'on';
          if (o === def) s.title = 'default';
          s.addEventListener('click', (e) => {
            e.stopPropagation();
            sel = i;
            set(key, o);
          });
          seg.append(s);
        }
        it.append(lab, seg);
      } else {
        const lab = document.createElement('span');
        lab.className = 'nm';
        lab.textContent = c.label;
        if (c.group === 'live' && c.note) {
          const g = document.createElement('small');
          g.textContent = c.note;
          lab.append(g);
        }
        const hint = document.createElement('span');
        hint.className = 'hint';
        hint.textContent = c.hint ?? '';
        it.append(lab, hint);
        it.addEventListener('click', () => c.run?.());
      }
      it.addEventListener('mousemove', () => {
        if (sel !== i) {
          sel = i;
          mark();
        }
      });
      list.append(it);
    });
  }

  function mark() {
    list.querySelectorAll('.it').forEach((r, i) => r.classList.toggle('sel', i === sel));
    list.querySelectorAll('.it')[sel]?.scrollIntoView({ block: 'nearest' });
  }

  function openPal(q: string, mode: 'all' | 'tune' | 'account' = 'all') {
    tuneOnly = mode === 'tune';
    accountMode = mode === 'account';
    scrim.hidden = false;
    scrim.classList.remove('peek');
    input.value = q;
    input.placeholder = mode === 'tune' ? 'tune…' : mode === 'account' ? 'your account…' : 'go to a channel, search, tune…';
    sel = 0;
    drawList();
    input.focus();
  }
  function closePal() {
    closeSheet(false);
    scrim.hidden = true;
    input.blur();
    deeperRows = null;
    if (accountMode) {
      accountMode = false;
      setTimeout(closeMenu, 0);
    }
  }

  input.addEventListener('input', () => {
    if (viewing) {
      const q = input.value;
      closeSheet();
      input.value = q;
    }
    sel = 0;
    scrim.classList.remove('peek');
    drawList();
  });
  input.addEventListener('keydown', (e) => {
    if (viewing) {
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        closeSheet();
      }
      return;
    }
    const c = shown[sel];
    if (e.key === 'ArrowDown') sel = Math.min(sel + 1, shown.length - 1);
    else if (e.key === 'ArrowUp') sel = Math.max(sel - 1, 0);
    else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Enter') && c?.flip) {
      e.preventDefault();
      c.flip.set(!c.flip.on());
      setTimeout(drawList, 60);
      return;
    } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && c?.group === 'tune' && c.key) {
      const opts = options(c.key);
      const at = opts.indexOf(value(c.key));
      e.preventDefault();
      return set(c.key, opts[(at + (e.key === 'ArrowRight' ? 1 : opts.length - 1)) % opts.length] ?? opts[0]!);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (c?.group === 'tune' && c.key) {
        const opts = options(c.key);
        set(c.key, opts[(opts.indexOf(value(c.key)) + 1) % opts.length] ?? opts[0]!);
      } else c?.run?.();
      return;
    } else if (e.key === 'Escape') return deeperRows ? backOut() : closePal();
    else if (e.key === 'Backspace' && deeperRows && !input.value) return backOut();
    else return;
    e.preventDefault();
    mark();
  });
  scrim.addEventListener('mousedown', (e) => {
    if (e.target === scrim) closePal();
  });

  // ── Pages in the palette ─────────────────────────────────────────────────
  // One of your pages, loaded whole in a frame (twitch.tv frames itself), shown in the
  // palette itself: it widens, the list gives way to the page, and the bar names where you
  // are. Esc, or typing, goes back to the list. The extension runs in that frame too
  // (index.ts), which drops Twitch's bar and sidebar there and reports esc and links here.
  const pal = $<HTMLElement>('.pal');
  const view = $<HTMLElement>('.view');
  let viewing = false;
  function openSheet(path: string, title: string) {
    view.querySelector('iframe')?.remove();
    const f = document.createElement('iframe');
    f.name = 'tm-sheet';
    f.src = path;
    f.addEventListener('load', () => f.classList.add('ready'), { once: true });
    view.append(f);
    viewing = true;
    pal.classList.add('big');
    input.value = '';
    input.placeholder = title;
    input.focus();
  }
  function closeSheet(redraw = true) {
    if (!viewing) return;
    viewing = false;
    view.querySelector('iframe')?.remove();
    pal.classList.remove('big');
    input.placeholder = accountMode ? 'your account…' : 'go to a channel, search, tune…';
    if (redraw) {
      drawList();
      input.focus();
    }
  }
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || typeof e.data !== 'object' || !e.data) return;
    const m = e.data as { tm?: string; href?: string };
    if (m.tm === 'close') closeSheet();
    else if (m.tm === 'go' && m.href) {
      closePal();
      if (m.href.startsWith('/')) go(m.href);
      else location.assign(m.href);
    }
  });

  // ⌘K anywhere; / when you aren't typing (chat's box is a contenteditable, and stays yours).
  window.addEventListener(
    'keydown',
    (e) => {
      const mod = MAC ? e.metaKey : e.ctrlKey;
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        e.stopPropagation();
        if (scrim.hidden) openPal('');
        else closePal();
        return;
      }
      if (e.key === '/' && !mod && !e.altKey && scrim.hidden && !typing(e)) {
        e.preventDefault();
        e.stopPropagation();
        openPal('');
      }
    },
    true,
  );

  return {
    /** Settings changed elsewhere (another tab, the toolbar icon). */
    update() {
      drawn = '';
      drawRail();
      if (!scrim.hidden) drawList();
    },
  };
}

function typing(e: Event): boolean {
  for (const t of e.composedPath()) {
    if (!(t instanceof HTMLElement)) continue;
    if (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true;
  }
  return false;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const STYLE = `
:host { color-scheme: inherit; }
* { box-sizing: border-box; }
a { color: inherit; text-decoration: none; }
kbd { font: inherit; color: var(--tm-ink-3); }
[hidden] { display: none !important; }

/* The rail, set as x–minimal sets it: 176px of words, 13.5px on a 28px line, gray until
 * pointed at or current. Its left edge comes from the page (--tm-rail-left in base.css), so
 * it sits 60px left of the content column, or 28px from the window's edge when there's no
 * room. Twitch's own mark and account buttons make the row above (top 32px, 29px tall,
 * 30px of air under it), so the first word's line starts at 91px. */
.pal { transition: width .2s cubic-bezier(.2,.8,.2,1); }
.pal.big { width: min(760px, calc(100vw - 64px)); background: var(--tm-bg, #000000); }
.pal.big .list, .pal.big .foot { display: none; }
.view { display: none; position: relative; height: calc(84vh - 56px); }
.pal.big .view { display: block; }
.view iframe { all: unset; display: block; position: absolute; inset: 0; width: 100%; height: 100%; border: 0; opacity: 0; transition: opacity .15s ease-out; }
.view iframe.ready { opacity: 1; }
.wait { position: absolute; inset: 0; display: grid; place-items: center; font: 400 13px/1 var(--tm-sans); color: var(--tm-ink-3); }
.rail {
  position: fixed;
  top: 91px;
  left: var(--tm-rail-left, 28px);
  width: 176px;
  max-height: calc(100vh - 91px - 24px);
  display: flex; flex-direction: column;
  font: 400 13.5px/28px var(--tm-sans);
  color: var(--tm-ink-2);
  -webkit-font-smoothing: antialiased;
  transition: opacity 240ms var(--tm-ease);
}
:host-context(html:not([data-tm])) .rail { display: none; }
@media (max-width: 999px) { .rail { display: none; } }
.rail.away { opacity: 0; pointer-events: none; }
.rail a { display: flex; justify-content: space-between; align-items: baseline; min-width: 0; transition: color var(--tm-fast) var(--tm-ease); }
.rail a:hover, .rail a.on { color: var(--tm-ink); }
/* The dot: bottom on the baseline, lifted so its middle is 0.31em up. It takes no room: the
 * margins put it 14px left of the word. */
.rail a.on { justify-content: flex-start; }
.rail a.on .n { margin-inline-start: auto; }
.rail a.on::before { content: ''; flex: none; align-self: baseline; margin-inline: -14px 10px; transform: translateY(calc(2px - 0.31em)); width: 4px; height: 4px; border-radius: 50%; background: var(--tm-ink); }
.rail .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Viewer counts in tabular figures where x–minimal puts unread counts; gray, since they are
 * facts about the channel, not something waiting for you. */
.rail .n { flex: none; margin-inline-start: 12px; color: var(--tm-ink-3); font-variant-numeric: tabular-nums; }
.rail a:hover .n, .rail a.on .n { color: var(--tm-ink-2); }
.rail .n.hot { color: var(--tm-ink); }
.rail .gap { height: 20px; flex: none; }
/* Live channels: below the keys, behind a hairline, as x–minimal sets its "aside" note. */
.rail .live { margin-top: 22px; padding-top: 12px; border-top: 1px solid var(--tm-line); display: flex; flex-direction: column; overflow-y: auto; scrollbar-width: none; min-height: 0; }

.scrim {
  position: fixed; inset: 0; width: 100vw; height: 100vh;
  background: color-mix(in srgb, var(--tm-bg, #000000) 55%, transparent);
  backdrop-filter: blur(3px);
  animation: in .14s ease-out;
  transition: background-color .2s ease-out, backdrop-filter .2s ease-out;
}
.scrim.peek { background: transparent; backdrop-filter: none; }
.pal {
  position: absolute; left: 50%; top: 11vh; width: min(620px, calc(100vw - 32px)); transform: translateX(-50%);
  background: color-mix(in srgb, var(--tm-bg, #000000) 74%, transparent); color: var(--tm-ink, #ffffff);
  backdrop-filter: blur(20px) saturate(1.4); -webkit-backdrop-filter: blur(20px) saturate(1.4);
  border-radius: 12px;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tm-ink) 9%, transparent), inset 0 1px 0 color-mix(in srgb, var(--tm-ink) 6%, transparent), var(--tm-shadow);
  overflow: hidden;
  font: 400 14px/20px var(--tm-sans);
  -webkit-font-smoothing: antialiased;
  animation: rise .18s cubic-bezier(.2,.8,.2,1);
}
.bar { display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 18px; border-bottom: 1px solid var(--tm-line); }
.bar kbd, .bar .esc { font: 400 11px/1 var(--tm-sans); color: var(--tm-ink-3); }
.bar kbd { border: 1px solid var(--tm-line-2); border-radius: 3px; padding: 5px 6px 6px; text-box: trim-both cap alphabetic; }
input { all: unset; flex: 1; font: 400 17px/24px var(--tm-sans); letter-spacing: -0.01em; color: var(--tm-ink); caret-color: var(--tm-accent); }
input::placeholder { color: var(--tm-ink-3); }
.list { max-height: min(62vh, 560px); overflow-y: auto; overscroll-behavior: contain; padding: 4px 0 8px; scrollbar-width: thin; scrollbar-color: var(--tm-line-2) transparent; scrollbar-gutter: stable; }
.g { padding: 12px 18px 4px; font: 400 12px/16px var(--tm-sans); color: var(--tm-ink-3); }
.g.rule { padding: 0; margin: 6px 0; border-top: 1px solid var(--tm-line); }
.it { display: flex; justify-content: space-between; align-items: center; gap: 16px; min-height: 38px; padding: 0 18px; cursor: pointer; transition: background-color .06s; }
.it.sel { background: var(--tm-hover); }
.it:active { background: color-mix(in srgb, var(--tm-ink) 10%, transparent); }
.it .nm { display: flex; align-items: baseline; gap: 8px; min-width: 0; white-space: nowrap; overflow: hidden; }
.it .nm small { font-size: 12.5px; color: var(--tm-ink-3); overflow: hidden; text-overflow: ellipsis; }
.hint { flex: none; font: 400 12.5px/1 var(--tm-sans); color: var(--tm-ink-3); font-variant-numeric: tabular-nums; }
.it.sel .hint { color: var(--tm-ink-2); }
.lab { display: flex; flex-direction: column; gap: 3px; min-width: 0; padding: 9px 0; }
.lab small { font: 400 11.5px/1.35 var(--tm-sans); color: var(--tm-ink-3); }
.seg { flex: none; display: flex; gap: 2px; font: 400 12.5px/1 var(--tm-sans); margin-inline-end: -8px; }
.seg span { color: var(--tm-ink-3); cursor: pointer; padding: 7px 8px 8px; text-box: trim-both cap alphabetic; border-radius: 4px; transition: background-color .06s, color .06s; }
.seg span:hover { color: var(--tm-ink); background: color-mix(in srgb, var(--tm-ink) 7%, transparent); }
.seg span:active { background: color-mix(in srgb, var(--tm-ink) 16%, transparent); transform: translateY(0.5px); }
.seg span.on { color: var(--tm-ink); background: color-mix(in srgb, var(--tm-ink) 12%, transparent); font-weight: 500; }
.foot { display: flex; justify-content: space-between; gap: 16px; margin-top: 6px; padding: 12px 18px; border-top: 1px solid var(--tm-line); font: 400 12px/16px var(--tm-sans); color: var(--tm-ink-3); }
@keyframes in { from { opacity: 0; } }
@keyframes rise { from { opacity: 0; transform: translate(-50%, 6px) scale(.99); } }
@media (prefers-reduced-motion: reduce) { .scrim, .pal { animation: none; transition: none; } }
`;
