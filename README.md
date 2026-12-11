# Moonlit for Steam

A dark theme for the Steam desktop window on Linux: night blue, gold and ivory, Cormorant headings, Manrope text, rounded cards, and a moonlit sky behind the window (twinkling stars, slowly drifting aurora, a fixed crescent moon).

![Steam's settings window with the Moonlit theme](docs/screenshot.png)

Steam's settings window with the theme on.

Steam has no official themes. This one is loaded by a helper called **Millennium**. It is unofficial and not affiliated with Valve.

**Status:** tried on one Linux setup only (Arch-based, Steam from the distribution, Millennium from the AUR). Other setups may need changes.

## What it covers

- The main Steam window: library, game pages, downloads.
- Settings and other dialogs, right-click menus and drop-down lists, the friends list and chat.
- Store and community pages, with matching colours and type only (they are Valve's web pages).

Not covered: Big Picture mode and the in-game overlay keep Steam's own look. Game covers, banners and store pictures are never changed.

## Needs

- Steam for Linux
- [Millennium](https://github.com/SteamClientHomebrew/Millennium) (on Arch: `paru -S millennium`; it builds for a few minutes)
- Node 22 or newer, only if you want to use the helper scripts in `tools/`

## Install

1. Install Millennium, then start Steam once so Millennium's folders exist.
2. Link this theme into Millennium's theme folder, from the folder you cloned this repo into:

   ```bash
   ln -s "$PWD/theme" ~/.local/share/Steam/millennium/themes/moonlit
   ```

3. In Steam: Steam menu, Millennium, Themes, choose **Moonlit**, and let Steam restart.

To update: `git pull`, then restart Steam.

## Switch it off or remove it

- **Just the theme:** Steam menu, Millennium, Themes, choose **Default**.
- **If Steam will not open properly:** close Steam, open `~/.config/millennium/config.json`, change `"activeTheme": "moonlit"` to `"activeTheme": "default"`, save, start Steam.
- **Remove the theme:** `unlink ~/.local/share/Steam/millennium/themes/moonlit` (the cloned folder is untouched).
- **Remove Millennium:** follow Millennium's own instructions (on Arch: `paru -Rns millennium`). Its settings stay in `~/.config/millennium/` until you delete them.

## The sky

The sky moves only while the Steam window is in front; otherwise it freezes to a still picture. It measured about 1.5% of one processor core per Steam window process while moving. To freeze it for good: Steam menu, Millennium, Themes, the settings button next to Moonlit, **Still sky**, yes.

## Known limits

- A Steam update can rename parts of Steam's interface. Then one screen may show Steam's old colours or hard-to-read text until the theme is fixed. Steam keeps working.
- If that happens: switch the theme off, update Millennium, run `git pull`, restart Steam. Each screen has its own file in `theme/css/` (`library.css`, `gamepage.css`, `downloads.css`, `dialogs.css`, `friends.css`, `menus.css`, `webkit.css`), so a fix is usually one rule in one file.
- Steam's class names change often; the theme prefers readable names Millennium adds, and partial matches, over hashed ones.
- If Steam does not start at all after an update, Millennium's two links in the Steam folder may be the cause. Remove them and start Steam (reinstalling Millennium puts them back):

  ```bash
  unlink ~/.local/share/Steam/ubuntu12_64/libXtst.so.6; unlink ~/.local/share/Steam/steamrt64/libXtst.so.6
  ```

## Layout

| Path | What |
|---|---|
| `theme/skin.json` | Tells Millennium which style sheet goes to which Steam window |
| `theme/css/` | `tokens.css` holds colours and typefaces; one file per screen |
| `theme/js/sky.js` | The sky, built from `tools/sky/` with `node tools/build-sky.mjs`; do not edit by hand |
| `theme/fonts/` | Cormorant and Manrope, with their licences |
| `tools/` | Helpers for working on the theme (inspect a running Steam, swap styles in) |

## Credits and licence

- Fonts: Cormorant (The Cormorant Project Authors) and Manrope (The Manrope Project Authors), both under the SIL Open Font License 1.1. The licence texts are in `theme/fonts/`. The fonts load from the theme folder, never from the internet.
- Requires Millennium, which is a separate project with its own licence.
- Steam and the Steam logo are trademarks of Valve Corporation. No Valve artwork is included.
- Everything else: MIT, see `LICENSE`.
