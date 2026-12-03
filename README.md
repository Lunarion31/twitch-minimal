# twitch–minimal

A Chrome extension that restyles twitch.tv in place, in the spirit of [x–minimal](https://github.com/os6/x-minimal): hairlines instead of boxes, your system's own type, words instead of icons, and a calm chat.

It runs only on twitch.tv, asks for one permission (`storage`, to remember your settings), and makes no requests of its own.

## Install

Build it from source with [Bun](https://bun.sh):

```sh
bun install
bun run build            # writes .output/chrome-mv3
```

Open `chrome://extensions`, turn on Developer mode, click **Load unpacked**, and pick `.output/chrome-mv3`.

## What it does

- Color: jet black with stark white words. Twitch's purple leaves the chrome; live is the one accent, and video, emotes and thumbnails keep every color they have.
- Layout: x–minimal's. A rail of words at the left (`home`, `following`, `browse`, `notifications`, `whispers`, then `search` and `tune` with their keys, then your live channels with viewer counts behind a hairline), with a dot by the page you're on. Channel pages keep the full width for video and chat. Below 1000px wide, Twitch's own bar and sidebar come back, restyled. In theatre mode the rail steps aside.
- Home: shelves read like a timeline, one row per stream with a small thumbnail; categories are small box art. The autoplaying front-page video goes with recommendations off.
- Notifications and whispers: each opens as a page beside the rail, in one centered column.
- Account: your picture opens the palette on your account's rows. Drops, settings, subscriptions and wallet open inside the palette itself, over the page you're on.
- Channel page: follow, subscribe and gift are plain words; image panels and tags are off.
- Chat: system type, softened name colors, no badges, and no leaderboard, pinned highlights or hype trains above it. Subs and redemptions get a hairline rule instead of a colored box.

## Keys

| | |
|---|---|
| `⌘K` / `Ctrl+K` | The palette: go to a channel, search, or change any setting |
| `/` | The palette, when you aren't typing in a field or chat |
| `⌥⇧T` / `Alt+Shift+T`, or the toolbar icon | Turn twitch–minimal on or off |

## Settings

All in the palette. The default comes first.

| Setting | Options |
|---|---|
| chat text size | 13 · 12 to 16 |
| chatter names | soft · color · ink |
| chat badges | hide · show |
| chat extras | hide · show |
| avatars | hide · show |
| recommendations | hide · show |
| channel panels | hide · show |
| tags | hide · show |
| labels | lower · twitch |

## License

GPL-3.0-only. Not affiliated with Twitch.
