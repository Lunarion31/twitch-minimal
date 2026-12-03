import { KEY, sanitize } from '../lib/settings';

// The toolbar icon and ⌥⇧T both flip twitch–minimal on and off. The content script
// listens to storage, so every open twitch.tv tab follows at once.
export default defineBackground(() => {
  async function stored() {
    const got = await browser.storage.local.get(KEY);
    return sanitize(got[KEY]);
  }
  async function badge(on: boolean) {
    await browser.action.setBadgeText({ text: on ? '' : 'off' });
    await browser.action.setBadgeBackgroundColor({ color: '#111111' });
  }
  async function toggle() {
    const s = await stored();
    s.enabled = !s.enabled;
    await browser.storage.local.set({ [KEY]: s });
    await badge(s.enabled);
  }

  browser.action.onClicked.addListener(() => void toggle());
  browser.commands.onCommand.addListener((c) => {
    if (c === 'toggle') void toggle();
  });
  browser.runtime.onInstalled.addListener(async () => badge((await stored()).enabled));
  browser.runtime.onStartup.addListener(async () => badge((await stored()).enabled));
});
