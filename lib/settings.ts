// Every lever twitch–minimal has. Stored in chrome.storage.local and mirrored into
// twitch.tv's localStorage so the first paint at document_start already knows them.

export type Settings = {
  enabled: boolean;
  /** Chat text size in px. */
  chatSize: '12' | '13' | '14' | '15' | '16';
  /** Chatter names: their own colors, the same colors softened, or plain text color. */
  names: 'color' | 'soft' | 'ink';
  /** Sub, mod, prime and other badges in front of chatter names. */
  badges: 'show' | 'hide';
  /** The leaderboard, pinned highlights, hype trains and callouts above and inside chat. */
  extras: 'show' | 'hide';
  /** Avatars in the left rail. */
  avatars: 'show' | 'hide';
  /** "Viewers also watch" and other recommendations in the left rail. */
  recs: 'show' | 'hide';
  /** The image panels under a channel's about section. */
  panels: 'show' | 'hide';
  /** Tags on stream cards and under the stream title. */
  tags: 'show' | 'hide';
  /** Interface labels in lowercase, or as Twitch writes them. Names, titles and chat never change. */
  case: 'lower' | 'twitch';
};

export const DEFAULTS: Settings = {
  enabled: true,
  chatSize: '13',
  names: 'soft',
  badges: 'hide',
  extras: 'hide',
  avatars: 'hide',
  recs: 'hide',
  panels: 'hide',
  tags: 'hide',
  case: 'lower',
};

/** The choices the palette offers for each enumerable setting, in order. */
export const CHOICES = {
  chatSize: ['12', '13', '14', '15', '16'],
  names: ['soft', 'color', 'ink'],
  badges: ['hide', 'show'],
  extras: ['hide', 'show'],
  avatars: ['hide', 'show'],
  recs: ['hide', 'show'],
  panels: ['hide', 'show'],
  tags: ['hide', 'show'],
  case: ['lower', 'twitch'],
} as const satisfies Partial<Record<keyof Settings, readonly string[]>>;

export const KEY = 'tm:settings';

/** Anything stored (or found in the page's own storage, where any script could write) becomes a valid Settings. */
export function sanitize(raw: unknown): Settings {
  const s: Settings = { ...DEFAULTS };
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Record<string, unknown>;
  if (typeof r.enabled === 'boolean') s.enabled = r.enabled;
  for (const [k, list] of Object.entries(CHOICES) as [keyof typeof CHOICES, readonly string[]][]) {
    const v = r[k];
    if (typeof v === 'string' && list.includes(v)) (s as Record<string, unknown>)[k] = v;
  }
  return s;
}
