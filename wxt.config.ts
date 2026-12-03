import { defineConfig } from 'wxt';

// twitch–minimal: twitch.tv with hairlines, the system's own type and a quiet chat.
// One content script on Twitch's own site, one permission (storage), no requests of its own.
export default defineConfig({
  manifestVersion: 3,
  vite: () => ({ build: { modulePreload: { polyfill: false } } }),
  manifest: {
    name: 'twitch–minimal: a quiet theme for twitch',
    short_name: 'twitch–minimal',
    description: 'restyles twitch with hairlines, system type and a calm chat. it collects no data.',
    permissions: ['storage'],
    action: { default_title: 'turn twitch–minimal on or off (⌥⇧t)' },
    commands: {
      toggle: {
        suggested_key: { default: 'Alt+Shift+T', mac: 'Alt+Shift+T' },
        description: 'turn twitch–minimal on or off',
      },
    },
  },
});
