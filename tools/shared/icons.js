/* ---------- graphical icons: one line-icon set for every emoji the dashboard shows ----------
   Shared by the dashboard (dash/looks.js draws them) and Controls (previews). The icons are from Lucide (ISC license, see
   docs/third-party/lucide-LICENSE.txt): each is a list of path strings on a 24 x 24 grid, drawn as a 1.8 px round-capped stroke, so the
   same data feeds inline SVG in the page and Path2D on a canvas, with no font or network request.

   Icon preference ("Icons" in Settings; a theme recommends one in its `icons` value):
     Follow theme       use the icon style the active theme recommends (the default for new installs)
     Emoji              color emoji (what every earlier version showed)
     Simple symbols     one-color text symbols for weather, sun and moon
     Line               line icons in the text color
     Accent line        line icons in the accent color
     Selective color    line icons; weather, sun and moon carry color, everything else stays in the text color
     Words only         no icons (stored as "No emoji")
   A saved choice other than Follow theme always beats the theme's recommendation.

   Every emoji has a role (MAP, below):
     f  functional     a button or control (play, pause, refresh, lock). Never depends on the preference: in Words only it keeps
                       its plain-text stand-in (data-fx), in every other mode it is drawn as an icon.
     i  informational  weather, sun and moon, devices, planes. Follows the preference.
     d  decorative     a cake by a birthday, sparkles. Follows the preference and goes in Words only.
   Emoji with no icon (holiday and food emoji, flags) are listed in DROP: the line modes leave them out, as Words only does, so a
   screen never mixes line icons with color emoji. tests/icons-check.js fails when a tile uses an emoji that is in neither list. */
const ICONLIB = (function(){
  const PATHS = {
    "battery":["M 22 14 L 22 10","M4 6h12a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2Z"],
    "bell":["M10.268 21a2 2 0 0 0 3.464 0","M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"],
    "blinds":["M3 3h18","M20 7H8","M20 11H8","M10 19h10","M8 15h12","M4 3v14","M2 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"],
    "bot":["M12 8V4H8","M6 8h12a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2Z","M2 14h2","M20 14h2","M15 13v2","M9 13v2"],
    "cake":["M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8","M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1","M2 21h20","M7 8v3","M12 8v3","M17 8v3","M7 4h.01","M12 4h.01","M17 4h.01"],
    "calendar":["M8 2v3","M16 2v3","M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2Z","M3 9h18"],
    "camera":["M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z","M9 13a3 3 0 1 0 6 0a3 3 0 1 0 -6 0"],
    "car":["M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2","M5 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0","M9 17h6","M15 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"],
    "circle-arrow-up":["M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0","m16 12-4-4-4 4","M12 16V8"],
    "clapperboard":["m12.296 3.464 3.02 3.956","M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3z","M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z","m6.18 5.276 3.1 3.899"],
    "cloud":["M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"],
    "cloud-fog":["M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242","M16 17H7","M17 21H9"],
    "cloud-lightning":["M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973","m13 12-3 5h4l-3 5"],
    "cloud-rain":["M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242","M16 14v6","M8 14v6","M12 16v6"],
    "cloud-snow":["M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242","M8 15h.01","M8 19h.01","M12 17h.01","M12 21h.01","M16 15h.01","M16 19h.01"],
    "cloud-sun":["M12 2v2","m4.93 4.93 1.41 1.41","M20 12h2","m19.07 4.93-1.41 1.41","M15.947 12.65a4 4 0 0 0-5.925-4.128","M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"],
    "door-open":["M10 21H2","M10 3H7a2 2 0 00-2 2v16","M14 12h.01","M19 21V5a2 2 0 00-1.675-1.974l-6.163-1.013A1 1 0 0010 3v18a1 1 0 001.124.992z","M22 21h-3"],
    "droplet":["M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"],
    "fan":["M10.827 16.379a6.082 6.082 0 0 1-8.618-7.002l5.412 1.45a6.082 6.082 0 0 1 7.002-8.618l-1.45 5.412a6.082 6.082 0 0 1 8.618 7.002l-5.412-1.45a6.082 6.082 0 0 1-7.002 8.618l1.45-5.412Z","M12 12v.01"],
    "flame":["M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4"],
    "footprints":["M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z","M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z","M16 17h4","M4 13h4"],
    "gift":["M12 7v14","M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8","M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5","M4 7h16a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1Z"],
    "house":["M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8","M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"],
    "lightbulb":["M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5","M9 18h6","M10 22h4"],
    "list-todo":["M13 5h8","M13 12h8","M13 19h8","m3 17 2 2 4-4","M4 4h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1Z"],
    "lock":["M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-7a2 2 0 0 1 2 -2Z","M7 11V7a5 5 0 0 1 10 0v4"],
    "lock-open":["M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-7a2 2 0 0 1 2 -2Z","M7 11V7a5 5 0 0 1 9.9-1"],
    "map-pin":["M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0","M9 10a3 3 0 1 0 6 0a3 3 0 1 0 -6 0"],
    "moon":["M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"],
    "music":["M21 16V3a1 1 0 0 0-1.28-.96l-10 2.917a1 1 0 0 0-.72.96V19","M15 16a3 3 0 1 0 6 0a3 3 0 1 0 -6 0","M3 19a3 3 0 1 0 6 0a3 3 0 1 0 -6 0"],
    "party-popper":["M10 2.015a3 3 0 01.836 3.216","M14.53 8.849c0-.798.37-1.596 1.755-1.596 1.126 0 1.855-.515 1.855-1.684C18.153 2.948 20.6 2 22 2","M15 2h.01","M21 16h.01","M22 11.764a3 3 0 00-4.246.247","M22 7h.01","M3.828 15.828 8.13 20.13","m5.46 11.462 7.001 7","M6 3h.01","M6.591 8.465a1 1 0 011.585-.249l7.595 7.454a1 1 0 01-.341 1.646l-12.134 4.68A1 1 0 012 20.713L6.54 8.579z"],
    "pause":["M15 3h3a1 1 0 0 1 1 1v16a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-16a1 1 0 0 1 1 -1Z","M6 3h3a1 1 0 0 1 1 1v16a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-16a1 1 0 0 1 1 -1Z"],
    "pin":["M12 17v5","M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"],
    "plane":["M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"],
    "play":["M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"],
    "plug":["M12 22v-5","M15 8V2","M17 8a1 1 0 0 1 1 1v4a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1z","M9 8V2"],
    "refresh-cw":["M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8","M21 3v5h-5","M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16","M8 16H3v5"],
    "satellite":["m13.5 6.5-3.148-3.148a1.205 1.205 0 0 0-1.704 0L6.352 5.648a1.205 1.205 0 0 0 0 1.704L9.5 10.5","M16.5 7.5 19 5","m17.5 10.5 3.148 3.148a1.205 1.205 0 0 1 0 1.704l-2.296 2.296a1.205 1.205 0 0 1-1.704 0L13.5 14.5","M9 21a6 6 0 0 0-6-6","M9.352 10.648a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l4.296-4.296a1.205 1.205 0 0 0 0-1.704l-2.296-2.296a1.205 1.205 0 0 0-1.704 0z"],
    "shield-check":["M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z","m9 12 2 2 4-4"],
    "shower-head":["m4 4 2.5 2.5","M13.5 6.5a4.95 4.95 0 0 0-7 7","M15 5 5 15","M14 17v.01","M10 16v.01","M13 13v.01","M16 10v.01","M11 20v.01","M17 14v.01","M20 11v.01"],
    "siren":["M7 18v-6a5 5 0 1 1 10 0v6","M5 21a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-1a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2z","M21 12h1","M18.5 4.5 18 5","M2 12h1","M12 2v1","m4.929 4.929.707.707","M12 12v6"],
    "skip-back":["M17.971 4.285A2 2 0 0 1 21 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432z","M3 20V4"],
    "skip-forward":["M21 4v16","M6.029 4.285A2 2 0 0 0 3 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z"],
    "snowflake":["m10 20-1.25-2.5L6 18","M10 4 8.75 6.5 6 6","m14 20 1.25-2.5L18 18","m14 4 1.25 2.5L18 6","m17 21-3-6h-4","m17 3-3 6 1.5 3","M2 12h6.5L10 9","m20 10-1.5 2 1.5 2","M22 12h-6.5L14 15","m4 10 1.5 2L4 14","m7 21 3-6-1.5-3","m7 3 3 6h4"],
    "sparkles":["M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z","M20 2v4","M22 4h-4","M2 20a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"],
    "sprout":["M14 9.536V7a4 4 0 0 1 4-4h1.5a.5.5 0 0 1 .5.5V5a4 4 0 0 1-4 4 4 4 0 0 0-4 4c0 2 1 3 1 5a5 5 0 0 1-1 3","M4 9a5 5 0 0 1 8 4 5 5 0 0 1-8-4","M5 21h14"],
    "star":["M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"],
    "sun":["M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0","M12 2v2","M12 20v2","m4.93 4.93 1.41 1.41","m17.66 17.66 1.41 1.41","M2 12h2","M20 12h2","m6.34 17.66-1.41 1.41","m19.07 4.93-1.41 1.41"],
    "sunrise":["M12 3v6","M16 17a4 4 0 00-8 0","m19.07 9.93-1.41 1.41","M2 17h2","M20 17h2","M22 21H2","m4.93 9.93 1.41 1.41","m9 6 3-3 3 3"],
    "sunset":["M12 9V3","m15 6-3 3-3-3","M16 17a4 4 0 00-8 0","m19.07 9.93-1.41 1.41","M2 17h2","M20 17h2","M22 21H2","m4.93 9.93 1.41 1.41"],
    "tag":["M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z","M7 7.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0"],
    "thermometer":["M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"],
    "toggle-right":["M12 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0","M9 5h6a7 7 0 0 1 7 7v0a7 7 0 0 1 -7 7h-6a7 7 0 0 1 -7 -7v0a7 7 0 0 1 7 -7Z"],
    "triangle-alert":["m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3","M12 9v4","M12 17h.01"],
    "umbrella":["M12 13v7a2 2 0 0 0 4 0","M12 2v2","M20.992 13a1 1 0 0 0 .97-1.274 10.284 10.284 0 0 0-19.923 0A1 1 0 0 0 3 13z"],
    "user":["M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2","M8 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0"],
    "vibrate":["m2 8 2 2-2 2 2 2-2 2","m22 8-2 2 2 2-2 2 2 2","M10 5h4a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-4a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2Z"],
    "volume-2":["M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z","M16 9a5 5 0 0 1 0 6","M19.364 18.364a9 9 0 0 0 0-12.728"],
    "wifi":["M12 20h.01","M2 8.82a15 15 0 0 1 20 0","M5 12.859a10 10 0 0 1 14 0","M8.5 16.429a5 5 0 0 1 7 0"],
    "wind":["M12.8 19.6A2 2 0 1 0 14 16H2","M17.5 8a2.5 2.5 0 1 1 2 4H2","M9.8 4.4A2 2 0 1 1 11 8H2"],
    "zap":["M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z"]};
  // emoji (without its variation selector) -> [icon, role, color key]
  const MAP = {"☀":["sun","i","sun"],"🌞":["sun","i","sun"],"🌤":["cloud-sun","i","sun"],"⛅":["cloud-sun","i","sun"],"🌥":["cloud-sun","i","sun"],"☁":["cloud","i"],"🌦":["cloud-rain","i","rain"],"🌧":["cloud-rain","i","rain"],"☔":["umbrella","i","rain"],"☂":["umbrella","i","rain"],"⛈":["cloud-lightning","i","bolt"],"🌩":["cloud-lightning","i","bolt"],"🌨":["cloud-snow","i","snow"],"❄":["snowflake","i","snow"],"☃":["snowflake","i","snow"],"🌫":["cloud-fog","i"],"🌬":["wind","i"],"💨":["wind","i"],"🌙":["moon","i","moon"],"🌛":["moon","i","moon"],"🌜":["moon","i","moon"],"🌑":["moon","i","moon"],"🌒":["moon","i","moon"],"🌓":["moon","i","moon"],"🌔":["moon","i","moon"],"🌕":["moon","i","moon"],"🌖":["moon","i","moon"],"🌗":["moon","i","moon"],"🌘":["moon","i","moon"],"🌅":["sunrise","i","sunrise"],"🌄":["sunrise","i","sunrise"],"🌇":["sunset","i","sunset"],"🌆":["sunset","i","sunset"],"💧":["droplet","i","rain"],"🚰":["droplet","i","rain"],"🌡":["thermometer","i","hot"],"⚡":["zap","i","bolt"],"🔥":["flame","i","hot"],"✈":["plane","i"],"📍":["map-pin","i"],"🛰":["satellite","i"],"💡":["lightbulb","i"],"🔌":["plug","i"],"🌀":["fan","i"],"🔘":["toggle-right","i"],"🎬":["clapperboard","i"],"🔒":["lock","f"],"🔓":["lock-open","f"],"🎵":["music","i"],"🧹":["bot","i"],"🌱":["sprout","i"],"🛡":["shield-check","i"],"📷":["camera","i"],"🧑":["user","i"],"🚨":["siren","i"],"⬆":["circle-arrow-up","i"],"📅":["calendar","i"],"📝":["list-todo","i"],"🚿":["shower-head","i"],"🚪":["door-open","i"],"🚗":["car","i"],"🪟":["blinds","i"],"🏃":["footprints","i"],"🏠":["house","i"],"⚠":["triangle-alert","i"],"🔋":["battery","i"],"📶":["wifi","i"],"🔊":["volume-2","i"],"📳":["vibrate","i"],"▶":["play","f"],"⏸":["pause","f"],"⏮":["skip-back","f"],"⏭":["skip-forward","f"],"🔄":["refresh-cw","f"],"↻":["refresh-cw","f"],"🎂":["cake","d"],"🏷":["tag","d"],"📌":["pin","d"],"✨":["sparkles","d"],"🎉":["party-popper","d"],"🥳":["party-popper","d"],"🎁":["gift","d"],"🔔":["bell","d"],"⭐":["star","d"],"★":["star","d"]};
  // emoji the line modes leave out on purpose (no icon, and a color emoji would mix styles)
  const DROP = "🥪👋🔵⚪🔴💕☘🎆🇺🇸🎃🦃🎄🎅🥂🍂🌷🦉☕🍝🍁✝🐣👑🌺🇦🇫🇷🕊⛪🕯";
  const KINDS = ["Emoji", "Simple symbols", "Line", "Accent line", "Selective color", "No emoji"];     // what a theme may recommend, and the saved values
  const PREFS = ["Follow theme"].concat(KINDS);
  const LABELS = {"Follow theme":"Follow theme", "Emoji":"Color emoji", "Simple symbols":"Simple symbols", "Line":"Line icons", "Accent line":"Accent line icons", "Selective color":"Selective color", "No emoji":"Words only"};
  const MODE = {"Emoji":"emoji", "Simple symbols":"symbols", "Line":"line", "Accent line":"accent", "Selective color":"color", "No emoji":"none"};
  const GFX = {line:1, accent:1, color:1};
  // selective color: [dark tiles, light tiles]; the light ones are darker so a thin stroke keeps 3:1 on a light tile (tests/icons-check.js checks)
  const COL = {sun:["#ffc857", "#b36b00"], moon:["#c6b6ff", "#6b4fc2"], rain:["#6cb6ff", "#1f6fc2"], bolt:["#ffd84d", "#a86a00"], snow:["#bfe3ff", "#2d79b5"],
    sunrise:["#ffab5c", "#b34f00"], sunset:["#ff9b73", "#b8420f"], hot:["#ff8a80", "#c0392b"]};
  const key = e => String(e || "").replace(/[\uFE0E\uFE0F]/g, "");
  const kind = v => KINDS.includes(v) ? v : "Emoji";
  /* The icon style that shows: the saved preference, or (Follow theme, also when nothing is saved) what the theme recommends, else color emoji. */
  const resolve = (pref, themeIcons) => PREFS.includes(pref) && pref !== "Follow theme" ? pref : kind(themeIcons);
  const find = e => MAP[key(e)] || null;
  const dropped = e => DROP.includes(key(e));
  const stroke = 1.8;
  const svg = name => PATHS[name] ? '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="' + stroke + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    PATHS[name].map(d => '<path d="' + d + '"/>').join("") + '</svg>' : "";
  // the markup for one emoji (empty when it has no icon); the page's CSS (.icn) sizes it to the text and colors it by the mode
  const html = e => { const m = find(e); return m ? '<span class="icn' + (m[2] ? " icn-" + m[2] : "") + '" data-ic="' + m[0] + '">' + svg(m[0]) + '</span>' : ""; };
  const color = (m, light) => m && m[2] && COL[m[2]] ? COL[m[2]][light ? 1 : 0] : "";
  return {PATHS, MAP, DROP, KINDS, PREFS, LABELS, MODE, GFX, COL, key, kind, resolve, find, dropped, svg, html, color, stroke,
    mode:pref => MODE[kind(pref)], label:v => LABELS[v] || LABELS.Emoji};
})();
