/* ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
 */
const icons = {
  "FolderOpen": "<path d=\"m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2\"/>",
  "Folder": "<path d=\"M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z\"/>",
  "Layers": "<path d=\"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z\"/><path d=\"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12\"/><path d=\"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17\"/>",
  "Search": "<path d=\"m21 21-4.34-4.34\"/><circle cx=\"11\" cy=\"11\" r=\"8\"/>",
  "SlidersHorizontal": "<path d=\"M10 5H3\"/><path d=\"M12 19H3\"/><path d=\"M14 3v4\"/><path d=\"M16 17v4\"/><path d=\"M21 12h-9\"/><path d=\"M21 19h-5\"/><path d=\"M21 5h-7\"/><path d=\"M8 10v4\"/><path d=\"M8 12H3\"/>",
  "ListFilter": "<path d=\"M2 5h20\"/><path d=\"M6 12h12\"/><path d=\"M9 19h6\"/>",
  "ListChecks": "<path d=\"M13 5h8\"/><path d=\"M13 12h8\"/><path d=\"M13 19h8\"/><path d=\"m3 17 2 2 4-4\"/><path d=\"m3 7 2 2 4-4\"/>",
  "CircleCheck": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"m9 12 2 2 4-4\"/>",
  "CircleDashed": "<path d=\"M10.1 2.182a10 10 0 0 1 3.8 0\"/><path d=\"M13.9 21.818a10 10 0 0 1-3.8 0\"/><path d=\"M17.609 3.721a10 10 0 0 1 2.69 2.7\"/><path d=\"M2.182 13.9a10 10 0 0 1 0-3.8\"/><path d=\"M20.279 17.609a10 10 0 0 1-2.7 2.69\"/><path d=\"M21.818 10.1a10 10 0 0 1 0 3.8\"/><path d=\"M3.721 6.391a10 10 0 0 1 2.7-2.69\"/><path d=\"M6.391 20.279a10 10 0 0 1-2.69-2.7\"/>",
  "CircleAlert": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><line x1=\"12\" x2=\"12\" y1=\"8\" y2=\"12\"/><line x1=\"12\" x2=\"12.01\" y1=\"16\" y2=\"16\"/>",
  "ChevronLeft": "<path d=\"m15 18-6-6 6-6\"/>",
  "ChevronRight": "<path d=\"m9 18 6-6-6-6\"/>",
  "ChevronDown": "<path d=\"m6 9 6 6 6-6\"/>",
  "ChevronsUpDown": "<path d=\"m7 15 5 5 5-5\"/><path d=\"m7 9 5-5 5 5\"/>",
  "ArrowRight": "<path d=\"M5 12h14\"/><path d=\"m12 5 7 7-7 7\"/>",
  "ArrowLeft": "<path d=\"m12 19-7-7 7-7\"/><path d=\"M19 12H5\"/>",
  "ArrowUpRight": "<path d=\"M7 7h10v10\"/><path d=\"M7 17 17 7\"/>",
  "PanelLeft": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"M9 3v18\"/>",
  "PanelRight": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"M15 3v18\"/>",
  "FileText": "<path d=\"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z\"/><path d=\"M14 2v5a1 1 0 0 0 1 1h5\"/><path d=\"M10 9H8\"/><path d=\"M16 13H8\"/><path d=\"M16 17H8\"/>",
  "BookOpen": "<path d=\"M12 7v14\"/><path d=\"M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z\"/>",
  "User": "<path d=\"M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2\"/><circle cx=\"12\" cy=\"7\" r=\"4\"/>",
  "UserRound": "<circle cx=\"12\" cy=\"8\" r=\"5\"/><path d=\"M20 21a8 8 0 0 0-16 0\"/>",
  "Monitor": "<rect width=\"20\" height=\"14\" x=\"2\" y=\"3\" rx=\"2\"/><line x1=\"8\" x2=\"16\" y1=\"21\" y2=\"21\"/><line x1=\"12\" x2=\"12\" y1=\"17\" y2=\"21\"/>",
  "Tablet": "<rect width=\"16\" height=\"20\" x=\"4\" y=\"2\" rx=\"2\" ry=\"2\"/><line x1=\"12\" x2=\"12.01\" y1=\"18\" y2=\"18\"/>",
  "Smartphone": "<rect width=\"14\" height=\"20\" x=\"5\" y=\"2\" rx=\"2\" ry=\"2\"/><path d=\"M12 18h.01\"/>",
  "Maximize": "<path d=\"M8 3H5a2 2 0 0 0-2 2v3\"/><path d=\"M21 8V5a2 2 0 0 0-2-2h-3\"/><path d=\"M3 16v3a2 2 0 0 0 2 2h3\"/><path d=\"M16 21h3a2 2 0 0 0 2-2v-3\"/>",
  "Minimize": "<path d=\"M8 3v3a2 2 0 0 1-2 2H3\"/><path d=\"M21 8h-3a2 2 0 0 1-2-2V3\"/><path d=\"M3 16h3a2 2 0 0 1 2 2v3\"/><path d=\"M16 21v-3a2 2 0 0 1 2-2h3\"/>",
  "Scan": "<path d=\"M3 7V5a2 2 0 0 1 2-2h2\"/><path d=\"M17 3h2a2 2 0 0 1 2 2v2\"/><path d=\"M21 17v2a2 2 0 0 1-2 2h-2\"/><path d=\"M7 21H5a2 2 0 0 1-2-2v-2\"/>",
  "SquareCheckBig": "<path d=\"M21 10.656V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12.344\"/><path d=\"m9 11 3 3L22 4\"/>",
  "MessageSquarePlus": "<path d=\"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z\"/><path d=\"M12 8v6\"/><path d=\"M9 11h6\"/>",
  "CircleHelp": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3\"/><path d=\"M12 17h.01\"/>",
  "GitBranch": "<path d=\"M15 6a9 9 0 0 0-9 9V3\"/><circle cx=\"18\" cy=\"6\" r=\"3\"/><circle cx=\"6\" cy=\"18\" r=\"3\"/>",
  "GitCompareArrows": "<circle cx=\"5\" cy=\"6\" r=\"3\"/><path d=\"M12 6h5a2 2 0 0 1 2 2v7\"/><path d=\"m15 9-3-3 3-3\"/><circle cx=\"19\" cy=\"18\" r=\"3\"/><path d=\"M12 18H7a2 2 0 0 1-2-2V9\"/><path d=\"m9 15 3 3-3 3\"/>",
  "Network": "<rect x=\"16\" y=\"16\" width=\"6\" height=\"6\" rx=\"1\"/><rect x=\"2\" y=\"16\" width=\"6\" height=\"6\" rx=\"1\"/><rect x=\"9\" y=\"2\" width=\"6\" height=\"6\" rx=\"1\"/><path d=\"M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3\"/><path d=\"M12 12V8\"/>",
  "Database": "<ellipse cx=\"12\" cy=\"5\" rx=\"9\" ry=\"3\"/><path d=\"M3 5V19A9 3 0 0 0 21 19V5\"/><path d=\"M3 12A9 3 0 0 0 21 12\"/>",
  "Inbox": "<polyline points=\"22 12 16 12 14 15 10 15 8 12 2 12\"/><path d=\"M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z\"/>",
  "LoaderCircle": "<path d=\"M21 12a9 9 0 1 1-6.219-8.56\"/>",
  "Loader": "<path d=\"M12 2v4\"/><path d=\"m16.2 7.8 2.9-2.9\"/><path d=\"M18 12h4\"/><path d=\"m16.2 16.2 2.9 2.9\"/><path d=\"M12 18v4\"/><path d=\"m4.9 19.1 2.9-2.9\"/><path d=\"M2 12h4\"/><path d=\"m4.9 4.9 2.9 2.9\"/>",
  "RefreshCw": "<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\"/><path d=\"M21 3v5h-5\"/><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\"/><path d=\"M8 16H3v5\"/>",
  "SkipForward": "<path d=\"M21 4v16\"/><path d=\"M6.029 4.285A2 2 0 0 0 3 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z\"/>",
  "X": "<path d=\"M18 6 6 18\"/><path d=\"m6 6 12 12\"/>",
  "Plus": "<path d=\"M5 12h14\"/><path d=\"M12 5v14\"/>",
  "Check": "<path d=\"M20 6 9 17l-5-5\"/>",
  "Info": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 16v-4\"/><path d=\"M12 8h.01\"/>",
  "LockKeyhole": "<circle cx=\"12\" cy=\"16\" r=\"1\"/><rect x=\"3\" y=\"10\" width=\"18\" height=\"12\" rx=\"2\"/><path d=\"M7 10V7a5 5 0 0 1 10 0v3\"/>",
  "ShieldCheck": "<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\"/><path d=\"m9 12 2 2 4-4\"/>",
  "Sparkles": "<path d=\"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z\"/><path d=\"M20 2v4\"/><path d=\"M22 4h-4\"/><circle cx=\"4\" cy=\"20\" r=\"2\"/>",
  "Terminal": "<path d=\"M12 19h8\"/><path d=\"m4 17 6-6-6-6\"/>",
  "SquareTerminal": "<path d=\"m7 11 2-2-2-2\"/><path d=\"M11 13h4\"/><rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\"/>",
  "Clock": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 6v6l4 2\"/>",
  "Play": "<path d=\"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z\"/>",
  "TriangleAlert": "<path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\"/><path d=\"M12 9v4\"/><path d=\"M12 17h.01\"/>",
  "Ban": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M4.929 4.929 19.07 19.071\"/>",
  "Columns2": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"M12 3v18\"/>",
  "AppWindow": "<rect x=\"2\" y=\"4\" width=\"20\" height=\"16\" rx=\"2\"/><path d=\"M10 4v4\"/><path d=\"M2 8h20\"/><path d=\"M6 4v4\"/>",
  "Component": "<path d=\"M15.536 11.293a1 1 0 0 0 0 1.414l2.376 2.377a1 1 0 0 0 1.414 0l2.377-2.377a1 1 0 0 0 0-1.414l-2.377-2.377a1 1 0 0 0-1.414 0z\"/><path d=\"M2.297 11.293a1 1 0 0 0 0 1.414l2.377 2.377a1 1 0 0 0 1.414 0l2.377-2.377a1 1 0 0 0 0-1.414L6.088 8.916a1 1 0 0 0-1.414 0z\"/><path d=\"M8.916 17.912a1 1 0 0 0 0 1.415l2.377 2.376a1 1 0 0 0 1.414 0l2.377-2.376a1 1 0 0 0 0-1.415l-2.377-2.376a1 1 0 0 0-1.414 0z\"/><path d=\"M8.916 4.674a1 1 0 0 0 0 1.414l2.377 2.376a1 1 0 0 0 1.414 0l2.377-2.376a1 1 0 0 0 0-1.414l-2.377-2.377a1 1 0 0 0-1.414 0z\"/>",
  "Box": "<path d=\"M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z\"/><path d=\"m3.3 7 8.7 5 8.7-5\"/><path d=\"M12 22V12\"/>",
  "Type": "<path d=\"M12 4v16\"/><path d=\"M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2\"/><path d=\"M9 20h6\"/>",
  "Text": "<path d=\"M21 5H3\"/><path d=\"M15 12H3\"/><path d=\"M17 19H3\"/>",
  "List": "<path d=\"M3 5h.01\"/><path d=\"M3 12h.01\"/><path d=\"M3 19h.01\"/><path d=\"M8 5h13\"/><path d=\"M8 12h13\"/><path d=\"M8 19h13\"/>",
  "CircleDot": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/>",
  "Calendar": "<path d=\"M8 2v4\"/><path d=\"M16 2v4\"/><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path d=\"M3 10h18\"/>",
  "CalendarDays": "<path d=\"M8 2v4\"/><path d=\"M16 2v4\"/><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path d=\"M3 10h18\"/><path d=\"M8 14h.01\"/><path d=\"M12 14h.01\"/><path d=\"M16 14h.01\"/><path d=\"M8 18h.01\"/><path d=\"M12 18h.01\"/><path d=\"M16 18h.01\"/>",
  "Mail": "<path d=\"m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7\"/><rect x=\"2\" y=\"4\" width=\"20\" height=\"16\" rx=\"2\"/>",
  "AlignLeft": "<path d=\"M21 5H3\"/><path d=\"M15 12H3\"/><path d=\"M17 19H3\"/>",
  "Image": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\"/><circle cx=\"9\" cy=\"9\" r=\"2\"/><path d=\"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21\"/>",
  "Circle": "<circle cx=\"12\" cy=\"12\" r=\"10\"/>",
  "Save": "<path d=\"M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z\"/><path d=\"M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7\"/><path d=\"M7 3v4a1 1 0 0 0 1 1h7\"/>",
  "Send": "<path d=\"M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z\"/><path d=\"m21.854 2.147-10.94 10.939\"/>",
  "Heart": "<path d=\"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5\"/>",
  "RotateCw": "<path d=\"M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8\"/><path d=\"M21 3v5h-5\"/>",
  "Book": "<path d=\"M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20\"/>",
  "CirclePlay": "<path d=\"M9 9.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997A1 1 0 0 1 9 14.996z\"/><circle cx=\"12\" cy=\"12\" r=\"10\"/>",
  "Timer": "<line x1=\"10\" x2=\"14\" y1=\"2\" y2=\"2\"/><line x1=\"12\" x2=\"15\" y1=\"14\" y2=\"11\"/><circle cx=\"12\" cy=\"14\" r=\"8\"/>",
  "Undo2": "<path d=\"M9 14 4 9l5-5\"/><path d=\"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11\"/>",
  "Filter": "<path d=\"M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z\"/>",
  "HardDrive": "<path d=\"M10 16h.01\"/><path d=\"M2.212 11.577a2 2 0 0 0-.212.896V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5.527a2 2 0 0 0-.212-.896L18.55 5.11A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z\"/><path d=\"M21.946 12.013H2.054\"/><path d=\"M6 16h.01\"/>"
};
// 森屿学社的独立示例插画。相同的种子保证每次场景重放一致。
function illustrations(){
  let seed=48
  const rand=()=>((seed=seed*16807%2147483647)/2147483647)
  const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
  const pine=(x,y,h,fill)=>`<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(h/100).toFixed(2)})" fill="${fill}"><path d="M-1 0L0 -100L2 0Z"/>${repeat(12,i=>`<path d="M0 ${i*6-100}l${5+i} 17 -4 -2 6 5 -6 -1 2 3 -${i+3} -4 -${i+9} 3 5 -6 -6 2 6 -7 -4 1Z"/>`)}</g>`
  const ridge=(left,right,bottom,color,n,h)=>repeat(n,i=>{
    let t=i/n,x=left+t*(right-left)
    return pine(x,bottom(t)+7,10+(0.2+rand())*h*(0.4+t),color)
  })
  const scene=`<defs>
    <linearGradient id="sky" x2=".2" y2="1"><stop stop-color="#a7dacf"/><stop offset=".58" stop-color="#f7eac6"/><stop offset="1" stop-color="#ffe0b0"/></linearGradient>
    <linearGradient id="wash"><stop stop-color="#e2eee1"/><stop offset=".25" stop-color="#e2eee1" stop-opacity=".94"/><stop offset=".57" stop-color="#e2eee1" stop-opacity="0"/></linearGradient>
    <linearGradient id="lake" x2="0" y2="1"><stop stop-color="#b6e2cf"/><stop offset="1" stop-color="#559e93"/></linearGradient>
    <linearGradient id="gold" x2="0" y2="1"><stop stop-color="#ffae66"/><stop offset="1" stop-color="#ffd89b"/></linearGradient>
    </defs><rect width="1000" height="300" fill="url(#sky)"/>
    <circle cx="676" cy="100" r="61" fill="url(#gold)"/>
    <g fill="#fffbe4" opacity=".65"><path d="M354 88q26-4 44-11t52-4q24-16 38-6t36 11l88 6Z"/><path d="M703 73l73-9q30-21 58-10 50-13 64-6l70 22Z"/><path d="M565 108l60-4 35 4Z"/></g>
    <path fill="#aecfc0" d="M220 177L410 78 492 115 536 135 560 126 568 128 606 111 614 114 648 132 719 104 744 112 833 77 955 110 1000 145V240H220Z"/>
    <path fill="#76b3a6" d="M95 200L327 92 417 155 457 148 490 133 515 138 542 147 552 146 599 163 620 158 662 162 695 149 742 144 756 138 812 92 890 162 914 110 1000 73V230H95Z"/>
    <path fill="#4c9286" d="M658 190l72-29 53-12 25-18 31-12 66-46 21-3 74-50v185Z"/>
    <path fill="#57998c" d="M0 96L175 72 280 86 360 130 388 128 443 146 468 150 520 174 576 178 621 192H0Z"/>
    <rect x="0" y="191" width="1000" height="109" fill="url(#lake)"/>
    ${repeat(85,()=>`<rect x="${380+rand()*521}" y="${191+rand()*101}" width="${rand()*62+10}" height="${rand()*2+.3}" fill="#d7f0d3" opacity=".62"/>`)}
    ${repeat(36,i=>`<rect x="${624+rand()*55}" y="${191+i*2.8}" width="${rand()*75+12}" height="${1+rand()}" fill="#ffe6a3" opacity=".9"/>`)}
    <path fill="#297770" d="M1000 62Q800 171 712 195L1000 202Z"/>
    ${ridge(746,1000,t=>187-t*108,'#297770',120,35)}
    <path fill="#28746b" d="M110 145Q327 132 480 188L555 207H0Z"/>
    ${ridge(490,220,t=>194-t*65,'#28746b',96,30)}
    <g transform="translate(650 219)"><path d="M-24 0 Q-5 5 23 0L14 6H-16Z" fill="#7e3f23"/><path d="M0-37V1" stroke="#4f3e2d" stroke-width="1.6"/><path fill="#fff8db" d="M-2-36L-19-1H-2ZM2-28L16 0H2Z"/><path d="M-17 9h41l-30 2Z" fill="#856747" opacity=".6"/></g>
    <path fill="#154f4a" d="M1000 154Q942 155 873 207Q855 217 793 231L1000 242Z"/>
    ${ridge(821,1001,t=>227-t*68,'#154f4a',75,52)}
    <path fill="#123a35" d="M1000 220Q956 216 900 244L789 268Q737 288 631 300H1000Z"/>
    ${ridge(810,1000,t=>273-t*58,'#123a35',42,111)}
    ${pine(964,264,248,"#103932")}${pine(913,269,142,"#103932")}
    <path fill="#1c5b50" d="M150 158Q321 149 446 235L538 266H0Z"/>
    ${ridge(461,262,t=>244-t*62,'#1c5b50',73,55)}
    <path fill="#15403d" d="M0 175L279 203Q462 255 597 300H0Z"/>
    ${ridge(513,344,t=>280-t*42,'#15403d',38,68)}
    <g stroke="#214c43" stroke-width="2.2" stroke-linecap="round" fill="none">
    <path d="M552 54q9 0 11 7 4-10 15-12M513 84q7 1 11 5 1-6 10-9M607 74q6 0 8 4 2-5 8-6M478 50q7 0 10 6 3-6 9-8"/></g>
    <rect width="1000" height="300" fill="url(#wash)"/>`
  const shape=`<rect width="320" height="185" fill="#d6cdf9"/><path d="M-10 172L100 63l109 120v11H-10Z" fill="#8974de"/>
    <defs><linearGradient id="v" x2=".6" y2=".7"><stop stop-color="#e9e3ff"/><stop offset="1" stop-color="#7265dc"/></linearGradient><radialGradient id="s" cx=".3" cy=".2" r=".8"><stop stop-color="#fffabe"/><stop offset="1" stop-color="#fa977a"/></radialGradient></defs>
    <path d="M68 185v-56a88 88 0 01176 0v56h-46v-56a42 42 0 00-84 0v56Z" fill="#463d91"/>
    <path d="M43 185v-56a88 88 0 01176 0v56h-46v-56a42 42 0 00-84 0v56Z" fill="url(#v)"/>
    <circle cx="207" cy="57" r="41" fill="url(#s)"/>
    <path fill="#5345a8" d="M143 185v-21h27v-20h27v-20h27v-20h27v-20h27v-20h27v-20h15v141Z"/>
    <path fill="#b7a9fa" d="M166 185v-21h27v-20h27v-20h27v-20h27v-20h27v-20h30v121Z"/>
    <g fill="#fffae9"><path d="M65 10q0 22 22 22-22 0-22 22 0-22-22-22 22 0 22-22M279 21l4 11 11 4-11 3-4 11-3-11-11-3 11-4Z"/></g>`
  const fruit=`<rect width="320" height="185" fill="#f7c69b"/><circle cx="53" cy="48" r="96" fill="#ffdeaf"/>
    <path d="M27 185q187-44 290-161M136 157Q162 84 61 26" fill="none" stroke="#37301e" stroke-width="4"/>
    <path d="M243 87Q198-25 111 14q16 58 132 73M153 120Q56 89 25 160q71 23 128-40M203 132Q280 63 344 139q-78 44-141-7M103 67Q21 52 10-12q64-11 93 79" fill="#275546"/>
    <circle cx="120" cy="118" r="56" fill="#fc5827"/><circle cx="203" cy="144" r="50" fill="#ed8038"/><ellipse cx="199" cy="94" rx="49" ry="52" fill="#ff7138"/>
    <path d="M182 44q11-30 45-25l-24 28 15 15-25-8-18 10 10-15-21-6Z" fill="#194838"/>
    <g fill="#ffcc6b">${repeat(42,()=>`<circle cx="${160+rand()*45}" cy="${68+rand()*35}" r="${rand()*2}"/>`)}</g>
    <path d="M99 67Q77 55 74 74l22 4 13 13 4-18q43-18 64-58-65-3-78 52" fill="#437052"/>`
  const arch=`<rect width="320" height="185" fill="#89c9ed"/><circle cx="207" cy="48" r="32" fill="#fff4ce"/>
    <path d="M0 130L75 97l81 34 126-51 50 26v79H0Z" fill="#3d95c6"/><path fill="#176aaa" d="M0 143h320v43H0Z"/>
    <path fill="#fcaca3" d="M261-3h59v188h-76V31Z"/><path fill="#fff0dc" d="M290-7h40v192h-60V31Z"/>
    <path fill="#fff0dc" d="M-4-8H167v200h-49v-89a42 42 0 00-84 0v89H-4Z"/>
    <path fill="#f09a80" d="M167 0l19 15v151h-19ZM43 185v-83a40 40 0 0130-39q-37-14-54 28v95Z"/>
    <path d="M137 185v-14h21v-13h21v-13h21v-13h21v-13h21v-13h21v-13h57v92Z" fill="#ffccb8"/>
    <path d="M172 185v-14h21v-13h21v-13h21v-13h21v-13h21v-13h21v-13h22v92Z" fill="#fff2cf"/>`
  // 将纹理封在每张矢量图中，避免预览与修复对照共用标识。
  return [scene,shape,fruit,arch].map((body,i)=>{
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${i?'320 185':'1000 300'}" preserveAspectRatio="xMidYMid slice">${body}
      <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".52" numOctaves="3" stitchTiles="stitch"/></filter>
      <rect width="100%" height="100%" filter="url(#grain)" opacity=".20" style="mix-blend-mode:multiply"/></svg>`
    return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg).replaceAll("'","%27")
  })
}
const art=illustrations()
