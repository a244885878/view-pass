// 森屿学社的独立示例插画。相同的种子保证每次场景重放一致。
function illustrations() {
  let seed = 48
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const repeat = (n: number, f: (i: number) => string) =>
    Array.from({ length: n }, (_, i) => f(i)).join('')
  const pine = (x: number, y: number, h: number, fill: string) =>
    `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(h / 100).toFixed(2)})" fill="${fill}"><path d="M-1 0L0 -100L2 0Z"/>${repeat(12, (i) => `<path d="M0 ${i * 6 - 100}l${5 + i} 17 -4 -2 6 5 -6 -1 2 3 -${i + 3} -4 -${i + 9} 3 5 -6 -6 2 6 -7 -4 1Z"/>`)}</g>`
  const ridge = (
    left: number,
    right: number,
    bottom: (t: number) => number,
    color: string,
    n: number,
    h: number,
  ) =>
    repeat(n, (i) => {
      const t = i / n,
        x = left + t * (right - left)
      return pine(x, bottom(t) + 7, 10 + (0.2 + rand()) * h * (0.4 + t), color)
    })
  const scene = `<defs>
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
    ${repeat(85, () => `<rect x="${380 + rand() * 521}" y="${191 + rand() * 101}" width="${rand() * 62 + 10}" height="${rand() * 2 + 0.3}" fill="#d7f0d3" opacity=".62"/>`)}
    ${repeat(36, (i) => `<rect x="${624 + rand() * 55}" y="${191 + i * 2.8}" width="${rand() * 75 + 12}" height="${1 + rand()}" fill="#ffe6a3" opacity=".9"/>`)}
    <path fill="#297770" d="M1000 62Q800 171 712 195L1000 202Z"/>
    ${ridge(746, 1000, (t) => 187 - t * 108, '#297770', 120, 35)}
    <path fill="#28746b" d="M110 145Q327 132 480 188L555 207H0Z"/>
    ${ridge(490, 220, (t) => 194 - t * 65, '#28746b', 96, 30)}
    <g transform="translate(650 219)"><path d="M-24 0 Q-5 5 23 0L14 6H-16Z" fill="#7e3f23"/><path d="M0-37V1" stroke="#4f3e2d" stroke-width="1.6"/><path fill="#fff8db" d="M-2-36L-19-1H-2ZM2-28L16 0H2Z"/><path d="M-17 9h41l-30 2Z" fill="#856747" opacity=".6"/></g>
    <path fill="#154f4a" d="M1000 154Q942 155 873 207Q855 217 793 231L1000 242Z"/>
    ${ridge(821, 1001, (t) => 227 - t * 68, '#154f4a', 75, 52)}
    <path fill="#123a35" d="M1000 220Q956 216 900 244L789 268Q737 288 631 300H1000Z"/>
    ${ridge(810, 1000, (t) => 273 - t * 58, '#123a35', 42, 111)}
    ${pine(964, 264, 248, '#103932')}${pine(913, 269, 142, '#103932')}
    <path fill="#1c5b50" d="M150 158Q321 149 446 235L538 266H0Z"/>
    ${ridge(461, 262, (t) => 244 - t * 62, '#1c5b50', 73, 55)}
    <path fill="#15403d" d="M0 175L279 203Q462 255 597 300H0Z"/>
    ${ridge(513, 344, (t) => 280 - t * 42, '#15403d', 38, 68)}
    <g stroke="#214c43" stroke-width="2.2" stroke-linecap="round" fill="none">
    <path d="M552 54q9 0 11 7 4-10 15-12M513 84q7 1 11 5 1-6 10-9M607 74q6 0 8 4 2-5 8-6M478 50q7 0 10 6 3-6 9-8"/></g>
    <rect width="1000" height="300" fill="url(#wash)"/>`
  const shape = `<rect width="320" height="185" fill="#d6cdf9"/><path d="M-10 172L100 63l109 120v11H-10Z" fill="#8974de"/>
    <defs><linearGradient id="v" x2=".6" y2=".7"><stop stop-color="#e9e3ff"/><stop offset="1" stop-color="#7265dc"/></linearGradient><radialGradient id="s" cx=".3" cy=".2" r=".8"><stop stop-color="#fffabe"/><stop offset="1" stop-color="#fa977a"/></radialGradient></defs>
    <path d="M68 185v-56a88 88 0 01176 0v56h-46v-56a42 42 0 00-84 0v56Z" fill="#463d91"/>
    <path d="M43 185v-56a88 88 0 01176 0v56h-46v-56a42 42 0 00-84 0v56Z" fill="url(#v)"/>
    <circle cx="207" cy="57" r="41" fill="url(#s)"/>
    <path fill="#5345a8" d="M143 185v-21h27v-20h27v-20h27v-20h27v-20h27v-20h27v-20h15v141Z"/>
    <path fill="#b7a9fa" d="M166 185v-21h27v-20h27v-20h27v-20h27v-20h27v-20h30v121Z"/>
    <g fill="#fffae9"><path d="M65 10q0 22 22 22-22 0-22 22 0-22-22-22 22 0 22-22M279 21l4 11 11 4-11 3-4 11-3-11-11-3 11-4Z"/></g>`
  const fruit = `<rect width="320" height="185" fill="#f7c69b"/><circle cx="53" cy="48" r="96" fill="#ffdeaf"/>
    <path d="M27 185q187-44 290-161M136 157Q162 84 61 26" fill="none" stroke="#37301e" stroke-width="4"/>
    <path d="M243 87Q198-25 111 14q16 58 132 73M153 120Q56 89 25 160q71 23 128-40M203 132Q280 63 344 139q-78 44-141-7M103 67Q21 52 10-12q64-11 93 79" fill="#275546"/>
    <circle cx="120" cy="118" r="56" fill="#fc5827"/><circle cx="203" cy="144" r="50" fill="#ed8038"/><ellipse cx="199" cy="94" rx="49" ry="52" fill="#ff7138"/>
    <path d="M182 44q11-30 45-25l-24 28 15 15-25-8-18 10 10-15-21-6Z" fill="#194838"/>
    <g fill="#ffcc6b">${repeat(42, () => `<circle cx="${160 + rand() * 45}" cy="${68 + rand() * 35}" r="${rand() * 2}"/>`)}</g>
    <path d="M99 67Q77 55 74 74l22 4 13 13 4-18q43-18 64-58-65-3-78 52" fill="#437052"/>`
  const arch = `<rect width="320" height="185" fill="#89c9ed"/><circle cx="207" cy="48" r="32" fill="#fff4ce"/>
    <path d="M0 130L75 97l81 34 126-51 50 26v79H0Z" fill="#3d95c6"/><path fill="#176aaa" d="M0 143h320v43H0Z"/>
    <path fill="#fcaca3" d="M261-3h59v188h-76V31Z"/><path fill="#fff0dc" d="M290-7h40v192h-60V31Z"/>
    <path fill="#fff0dc" d="M-4-8H167v200h-49v-89a42 42 0 00-84 0v89H-4Z"/>
    <path fill="#f09a80" d="M167 0l19 15v151h-19ZM43 185v-83a40 40 0 0130-39q-37-14-54 28v95Z"/>
    <path d="M137 185v-14h21v-13h21v-13h21v-13h21v-13h21v-13h21v-13h57v92Z" fill="#ffccb8"/>
    <path d="M172 185v-14h21v-13h21v-13h21v-13h21v-13h21v-13h21v-13h22v92Z" fill="#fff2cf"/>`
  // 将纹理封在每张矢量图中，避免预览与修复对照共用标识。
  return [scene, shape, fruit, arch].map((body, i) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${i ? '320 185' : '1000 300'}" preserveAspectRatio="xMidYMid slice">${body}
      <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".52" numOctaves="3" stitchTiles="stitch"/></filter>
      <rect width="100%" height="100%" filter="url(#grain)" opacity=".20" style="mix-blend-mode:multiply"/></svg>`
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg).replaceAll("'", '%27')
  })
}
export const art = illustrations()
