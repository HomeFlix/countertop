# How a theme becomes what you see

Every color, size and shape on the dashboard comes from one of these layers. A later layer wins over an earlier one.

1. **Built-in defaults.** What Everyday and the built-in themes start from (`THEMELIB.BASE` in `tools/shared/themes.js`).
2. **The active theme.** The theme in use, or the one a schedule rule picks. It fills in every theme setting.
3. **Tile presets and tile designs.** A tile's own colors, such as the Clock's time color or a tile design's part colors. These beat the theme.
4. **Theme colors win over tile colors.** When this theme switch is on, layer 3's colors are ignored and the theme's text and big-number colors are used.
5. **Holiday accents.** On a holiday's day the accent color is replaced by the holiday's. Nothing else changes.

Meaningful colors do not follow the theme: green for savings and prices, red for alerts, amber for warnings, the Team tile's team colors, and the photo tiles' white text over pictures.

## One resolver

`THEMELIB.resolve(values)` (in `tools/shared/themes.js`) turns a theme's values into the final colors: text, dimmer text, big numbers, tile background, border and accent. The dashboard (`themeApply` in `tools/dash/looks.js`) and the Controls previews (`lookColors` in `tools/control/look.js`) both call it, so the preview and the real screen agree.

## Tokens

`tools/dash/style.css` defines semantic tokens on `:root` (and `html.light`): `--text`, `--text-dim`, `--text-faint`, `--surface`, `--surface-line`, `--inset`, `--accent`, the status colors `--ok`, `--info`, `--warn`, `--bad`, and the shape tokens `--font`, `--radius`, `--pad-y`, `--pad-x`, `--gap`, `--shadow`. The older names (`--fg`, `--dim`, `--card`, `--line` and so on) stay as they are, because community tiles and tile designs use them. Use a token instead of a hard-coded color in tile styles. The editor's own controls keep their fixed colors.

## Box appearance

A box can override the theme for its own frame: `surface`, `opacity`, `edge`, `title`, `titleAlign`, `pad`, `align`, `tint` and `accent` (`tools/shared/boxlook.js`; the values are listed in `docs/sharing-layouts.md`). A field left out follows the theme, so a box with none looks exactly as before. The box owns it, so every tile in a stack shares it and a tile taking its turn changes nothing. `BOXLOOK.resolve(appearance, themeValues)` turns it into CSS variables and `data-ap-*` attributes on the box (the dashboard's `boxLook` in `tools/dash/grid.js` applies it, and again whenever the theme changes). Nothing uses `color-mix`: a tint and a scrim are overlays.

Accent, for anything colored with it: **1.** the box's own accent, inside that box; **2.** the theme's accent when "Theme colors win" is on; **3.** a color the tile or its Tile Designer design chose for itself; **4.** the theme's accent. A box accent only replaces the theme's accent: a color a tile chose for itself stays, and so do the meaning colors (ok, warning, alert, rain, live).

Contrast: a tint is eased back until text keeps 4.5:1 on it; a scrim is never lighter than 70%, and its text color is chosen to suit it (light on a dark scrim, dark on a light one) rather than taken from the theme.

## Track and scrim

Two optional theme colors, both empty (derived) by default so every existing theme looks the same. `track` is the empty part of a bar, ring or arc; derived from the text color (or black/white) at a strength that gives 3:1 on a solid tile. `scrim` is the layer under text on pictures; derived black, which must give 4.5:1 with white text. The resolver returns both (`THEMELIB.resolve`), the dashboard sets `--track` and `--scrim`, and the editor warns when a chosen color misses its ratio. Built-in tiles do not use them yet.

## Icons

Settings → **Icons** chooses how the dashboard draws the pictures in its text: **Follow theme**, **Color emoji**, **Simple symbols**, **Line icons**, **Accent line icons**, **Selective color** (line icons, with colored weather, sun and moon) or **Words only**. Follow theme is the default for a new install. A theme recommends an icon style with its `icons` value (`Emoji`, `Simple symbols`, `Line`, `Accent line`, `Selective color` or `No emoji`; the built-in Newspaper and Minimal recommend `Line`, Japandi `Accent line`, every other theme `Emoji`). Precedence: **a saved choice other than Follow theme always wins**; Follow theme, or nothing saved, takes the active theme's recommendation; no recommendation is color emoji. `ICONLIB.resolve(saved, themeIcons)` in `tools/shared/icons.js` does exactly this, and the dashboard (`themeValues`) and Controls both use it.

Settings schema 6 added this. Before it, "Emoji" was the default and a saved file could not tell a choice from an untouched default, so the upgrade step (`_upgrade_icons`, with a copy of the old file in `work/backups` first) writes every existing install's current choice down as explicit. Only a new install starts on Follow theme.

The icons are [Lucide](https://lucide.dev) (ISC license, `docs/third-party/lucide-LICENSE.txt`): 61 line icons stored as path data in `tools/shared/icons.js`, drawn as inline SVG in text and with `Path2D` on the Next hours chart canvas, so there is no font or network request. In line modes a text node's emoji become `<span class="icn">` icons (`lookApply` in `tools/dash/looks.js`), sized to the text (`1em`) and colored by the text, `--accent` or the weather colors (`--ic-sun`, `--ic-moon` and the others: darker on light themes so a thin stroke keeps 3:1, checked by `tests/icons-map-check.js`).

Every emoji has a **role** in the `MAP` in `tools/shared/icons.js`:

- **Functional**: a button or control (play, pause, skip, refresh, lock, unlock). It never depends on the preference: it is drawn as an icon in every line mode, and Words only and Simple symbols keep its plain-text stand-in (`data-fx`).
- **Informational**: weather, sun, moon, devices, planes, the space station. Follows the preference.
- **Decorative**: a cake by a birthday, sparkles, confetti. Follows the preference and goes in Words only.

Emoji with no icon (holiday and food emoji, flags) are in `DROP`: the line modes leave them out, as Words only does, so a screen never mixes line icons with color emoji. `tests/icons-map-check.js` fails when a tile uses an emoji that is in neither list, so a new tile's emoji has to be classified. Swapped emoji (Settings → Icons → Swap emoji) are applied before the icons are drawn and only shown for color emoji. The emoji effects (falling leaves and so on) rest in every mode but Color emoji, as they did with Simple symbols and Words only.

Community tiles can match the style: the theme they receive has an `icons` value (`emoji`, `symbols`, `line`, `accent`, `color` or `none`), which the frame also sets as `data-icons` on its root element. It is additive and carries nothing else.

## Tile style families and Follow theme

A theme can say how information is *presented*, not just how it is coloured: its `tileStyle` is **Standard** (what Countertop has always drawn, and what every existing theme is), **Editorial** (quiet and typographic: tables, rules, headlines) or **Instrument** (gauges, range bars, rings, timelines). A theme with no `tileStyle` is Standard. The theme editor gets a **Tile styles** row on its Surfaces tab (hidden until a built-in tile offers Follow theme, `FAMILYLIB.SHOWN`), and the dashboard sets `data-family` (`standard`, `editorial` or `instrument`) on the page.

A tile that offers several looks lists them in its `style` setting. When that list contains **Follow theme**, the tile can take the look its theme's family asks for; the tile declares its answers next to the list (`fam:{editorial:"Table", instrument:"Range bars"}`), and a family it has no answer for gets the tile's usual look, so Standard changes nothing. Precedence, in `FAMILYLIB.resolve` (`tools/shared/families.js`):

1. a saved **Tile Designer design** keeps the tile;
2. an **explicit style** someone picked wins over the theme;
3. **Follow theme** takes the family's answer.

The resolved style is only ever drawn. It is never saved over Follow theme, so a theme change, or a schedule that switches themes, restyles those tiles, and a shared layout shares "Follow theme", not whatever it resolved to. The tile editor shows what it means ("Follow theme: Range bars"). Tiles whose style list doesn't include Follow theme (Clock and Weather today) are untouched. This is the groundwork: no built-in tile offers Follow theme yet, so nothing on screen changes. `tests/families-check.js` and `tests/families-browser-check.js` cover it.

## Theme options

A theme carries these settings besides its colors (all in `THEMELIB.BASE`; `THEMELIB.tokens(values)` turns them into the tokens above, and the dashboard and the Controls previews both use it):

- **Fonts.** Text font (five that read well small) and Big numbers font (all eight bundled fonts, or Default: each tile's own). A font picked in a Clock or Weather design beats the theme's Big numbers font. Community tiles get both through `fontDisplay` in the theme they receive.
- **Tile edges and corners.** Edges: Classic (as before), Flat, Soft, Outline, Glass (a bright edge and a shine, no blur). Corners: Square, Rounded (as before), Soft.
- **Spacing.** Compact, Normal (as before) or Roomy: the gap between tiles, the padding in tiles and the margin around the page. The grid editor reads the gap through `gapPx()`, so boxes are placed the way they are drawn.
- **Background.** Sky, Color, Gradient, Texture (drawn in CSS over the background color), Wallpaper, or Photos (an album of your choice, changing every few minutes), then an optional tint over it and the existing dimming. There is no blur.
- **Effects.** A theme can name the effects it plays; none named means the ones turned on in Effects.

An old theme has none of these keys and gets the defaults, which draw exactly what it drew before (`tests/theme-compat-check.js`).

## The editor

Themes → a theme → Customize (or New theme) opens a draft with six tabs: Colors (palette presets, accent, text colors), Type, Surfaces, Spacing, Background and Effects. Each choice is a picture, the preview beside it follows the draft, and **Reset this section** puts one tab back to how the theme was. Nothing is saved until Save. In a Clock design or the tile designer, a **Theme** swatch makes a color follow the theme (Theme colors win still decides who wins). `tools/control/look-editor.js` holds the tabs; a new theme setting needs a place in `LTAB_KEYS` there.

![The Colors tab](screenshots/theme-editor-colors.png)

## What may leave this Countertop

A **wallpaper** is a picture uploaded to this Countertop's own data folder (PNG, JPEG or WebP, up to 8 MB, checked by its first bytes; `tools/server/wallpaper.py`). A theme only names its id, and a **photo album** is only named by its id too. Neither may travel. Everything that leaves goes through `THEMELIB.portable(values)`: a shared theme, a shared layout, a gallery submission and a Theme Studio prompt all call it, so a setting can't leak by being forgotten in one place. It drops the settings listed in `THEMELIB.LOCAL`, turns a theme on a wallpaper into a gradient one, and keeps only effects everyone has. Files and codes coming in are read with the same list: a wallpaper or album named in a shared file is ignored.

## The six newer built-in themes

Retro digital, Newspaper, Mid-century, Japandi, Nordic and After hours use the options above to look like different products, not one dashboard in six colors. Each is a plain entry in `THEMELIB.L` with a fixed `builtin-` id.

| Theme | Fonts (text / big numbers) | Edges, corners, spacing | Background |
| --- | --- | --- | --- |
| Retro digital | Space Grotesk / JetBrains Mono | Outline, Square, Normal | Grid texture on near-black, amber numbers, stars |
| Newspaper | Fraunces / DM Serif Display | Outline, Square, Normal | Paper texture, red accent, no effects |
| Mid-century | Nunito / Fraunces | Soft, Soft corners, Normal | Walnut tan with see-through cream tiles |
| Japandi | Outfit / Outfit | Flat, Soft corners, Roomy | Linen texture, no tile boxes |
| Nordic | Nunito / Space Grotesk | Glass, Soft corners, Normal | Mist gradient, snow and clouds |
| After hours | Outfit / Bebas Neue | Soft, Rounded, Normal | Deep violet, dimmed, stars |

![Retro digital](screenshots/theme-retro-digital.png)
![Newspaper](screenshots/theme-newspaper.png)
![Mid-century](screenshots/theme-mid-century.png)
![Japandi](screenshots/theme-japandi.png)
![Nordic](screenshots/theme-nordic.png)
![After hours](screenshots/theme-after-hours.png)

`node tests/theme-contrast-check.js` works out the color a tile really draws (its see-through surface over the theme's background, the worst end of a gradient) and requires the text to reach 7:1, dimmer lines and the accent 4.5:1, for these six. Adding a built-in theme means passing that check. The older ten are left as they were (Light's accent is 3.8:1 on its tiles; it is not changed because people's saved looks and schedules name it).

## Stress matrix

`node tests/stress-matrix-check.js` draws the dashboard on four screens (1920x1080, 1280x800 and two portrait sizes) in the six themes, Dark, Light, a Compact and a Roomy theme, with the demo data, with extremes (long names, nine events a day, a 45-item list with a long note, a team with a long name) and with nothing at all. Every combination must draw without errors, not scroll, keep every tile on the screen and off its neighbors, and keep each tile's main content in view. `SHOTS=<folder>` saves a screenshot of each combination.

A theme's font arrives after the first draw and changes how tall lines are, so tiles fit again when fonts finish loading (`tools/dash/grid.js`); the Month and Week tiles, which fit their own events, draw again too.

## Keeping it unchanged

`node tests/theme-compat-check.js` loads the dashboard in every built-in theme and a few custom ones and compares the computed colors, borders, radius, padding, gaps and shadows of the elements with `tests/fixtures/theme-compat.json`. If a change should alter the look, regenerate the file with `--write` and say why in the pull request.

## Theme Studio

Themes → Theme Studio makes a new theme without touching every setting. Countertop has no AI of its own and sends nothing anywhere:

1. Describe the look and copy the prompt. It lists every setting a theme has and, as a starting point, the theme you picked (never your wallpaper, photo album or anything else private: it goes through the same portable-theme step as sharing). If your AI can look at pictures, attach a photo of your kitchen.
2. Paste back what it writes. Countertop checks it setting by setting: only known settings with allowed values (the same lists as the theme editor), colors as six-digit hex, whole numbers in range, text up to 60 or 500 characters. Anything with links, CSS or code anywhere in the reply, or a reply over 20,000 characters, is refused outright. A setting that doesn't pass is left out and listed; the rest opens.
3. **Open in the editor** starts an ordinary new-theme draft: the same live preview, Save, Save & use and Cancel as a theme made by hand. Nothing is saved until you press Save.

Or choose a picture under "Or start from a wallpaper": Countertop picks a palette from it on this device (light or dark, a background color and an accent that reads on it) and opens it the same way. The picture isn't uploaded or stored.

A theme can be filed under one category when you share it (Minimalist, Cozy, Retro, Seasonal, Nature, Futuristic, High Contrast). It's optional, travels in the share file and the gallery submission, and is ignored if it isn't one of those.

![Theme Studio](screenshots/theme-studio.png)
![A checked reply, ready to open](screenshots/theme-studio-checked.png)
![The same theme in the editor](screenshots/theme-studio-editor.png)
