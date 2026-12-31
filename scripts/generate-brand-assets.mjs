/**
 * Generates FlowDesk brand assets (app icon + splash screens) for Android.
 *
 * Design: brand navy gradient with a gold "LayoutGrid" mark (matches the
 * FlowDesk header logo). All Android mipmaps, adaptive icon layers and
 * splash drawables are written directly, and source PNGs are saved under
 * `assets/` for reuse (e.g. Play Store listing icon).
 *
 * Usage: npm run android:assets
 */
import sharp from 'sharp';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'assets');
const RES_DIR = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');

// Brand palette (from src/index.css: navy primary gradient + gold accent)
const GOLD_STOPS = [
  ['0', '#FFDC87'],
  ['0.45', '#F1B64B'],
  ['1', '#D0851F'],
];
const NAVY_STOPS = [
  ['0', '#35568F'],
  ['0.5', '#1C3568'],
  ['1', '#061534'],
];
const SPLASH_BG = '#071A42';

const GOLD_DEFS = `<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
  ${GOLD_STOPS.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}
</linearGradient>`;

const GLYPH_CELLS = [
  [3, 3],
  [14, 3],
  [14, 14],
  [3, 14],
];

/** Returns an SVG layer containing the FlowDesk LayoutGrid mark. */
function glyphLayerSvg(canvasW, canvasH, glyphSize, cx, cy, { fill = 'url(#gold)', opacity = 1 } = {}) {
  const scale = glyphSize / 18; // the mark spans 18 units in Lucide's 24x24 grid
  const tx = cx - 12 * scale;
  const ty = cy - 12 * scale;
  const rects = GLYPH_CELLS.map(
    ([x, y]) => `<rect x="${x}" y="${y}" width="7" height="7" rx="1.2"/>`
  ).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}">
    <defs>${GOLD_DEFS}</defs>
    <g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${scale.toFixed(4)})" fill="${fill}" fill-opacity="${opacity}">
      ${rects}
    </g>
  </svg>`;
}

/** Composites the gold mark (with a soft drop shadow) onto a sharp pipeline. */
async function withMark(base, canvasW, canvasH, glyphSize, cx, cy) {
  const shadowOpacity = 0.55;
  const shadowOffset = Math.round(glyphSize * 0.035);
  const blurSigma = Math.max(1.2, glyphSize * 0.032);

  const shadow = await sharp(
    Buffer.from(
      glyphLayerSvg(canvasW, canvasH, glyphSize, cx, cy, {
        fill: '#010817',
        opacity: shadowOpacity,
      })
    )
  )
    .blur(blurSigma)
    .png()
    .toBuffer();

  const mark = await sharp(Buffer.from(glyphLayerSvg(canvasW, canvasH, glyphSize, cx, cy)))
    .png()
    .toBuffer();

  return base.composite([
    { input: shadow, left: 0, top: shadowOffset },
    { input: mark, left: 0, top: 0 },
  ]);
}

const GOLD_GRADIENT_DEFS = GOLD_DEFS;

/** Base app icon background (full square, rounded square or circle crop). */
function iconBaseSvg({ shape = 'square' } = {}) {
  const clipShape =
    shape === 'circle'
      ? '<circle cx="512" cy="512" r="512"/>'
      : shape === 'rounded'
        ? '<rect x="0" y="0" width="1024" height="1024" rx="224"/>'
        : '<rect x="0" y="0" width="1024" height="1024"/>';

  const innerBorder =
    shape === 'rounded'
      ? '<rect x="9" y="9" width="1006" height="1006" rx="216" fill="none" stroke="#ffffff" stroke-opacity="0.16" stroke-width="5"/>'
      : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <defs>
      <clipPath id="shape">${clipShape}</clipPath>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        ${NAVY_STOPS.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}
      </linearGradient>
      <radialGradient id="coolGlow" cx="0.18" cy="0.1" r="0.95">
        <stop offset="0" stop-color="#A9C6FF" stop-opacity="0.3"/>
        <stop offset="0.55" stop-color="#A9C6FF" stop-opacity="0.06"/>
        <stop offset="1" stop-color="#A9C6FF" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="warmGlow" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stop-color="#F1B64B" stop-opacity="0.18"/>
        <stop offset="1" stop-color="#F1B64B" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <g clip-path="url(#shape)">
      <rect width="1024" height="1024" fill="url(#bg)"/>
      <rect width="1024" height="1024" fill="url(#coolGlow)"/>
      <circle cx="880" cy="940" r="480" fill="url(#warmGlow)"/>
    </g>
    ${innerBorder}
  </svg>`;
}

/** Renders one of the 1024px icon variants (full square, rounded, circle, or foreground). */
async function renderIcon({ shape = 'square', foregroundOnly = false } = {}) {
  const glyphSize = 560;
  if (foregroundOnly) {
    const canvas = sharp({
      create: { width: 1024, height: 1024, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    });
    const composed = await withMark(canvas, 1024, 1024, glyphSize, 512, 512);
    return composed.png().toBuffer();
  }
  const base = sharp(Buffer.from(iconBaseSvg({ shape })));
  const composed = await withMark(base, 1024, 1024, glyphSize, 512, 512);
  return composed.png().toBuffer();
}

/** Base splash screen SVG (everything except the gold mark, which is composited separately). */
function splashBaseSvg(w, h) {
  const M = Math.min(w, h);
  const cx = w / 2;
  const cy = h / 2;

  const tile = 0.34 * M;
  const glyphSize = 0.57 * tile;
  const radius = 0.225 * tile;

  const titleSize = 0.105 * M;
  const taglineSize = 0.032 * M;
  const gap1 = 0.078 * M;
  const gap2 = 0.05 * M;
  const titleCap = 0.72 * titleSize;
  const tagCap = 0.72 * taglineSize;

  const blockH = tile + gap1 + titleCap + gap2 + tagCap;
  const top = cy - blockH / 2 - 0.01 * M;
  const tileX = cx - tile / 2;
  const tileY = top;
  const tileCenterY = tileY + tile / 2;
  const titleY = tileY + tile + gap1 + titleCap;
  const taglineY = titleY + gap2 + tagCap;

  const inset = Math.max(1, 0.011 * tile);
  const borderW = Math.max(1, 0.0022 * M);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <linearGradient id="sbg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#22417A"/>
        <stop offset="0.5" stop-color="#10275A"/>
        <stop offset="1" stop-color="#051330"/>
      </linearGradient>
      <radialGradient id="scool" cx="0.12" cy="0.08" r="1">
        <stop offset="0" stop-color="#8FB4FF" stop-opacity="0.28"/>
        <stop offset="0.55" stop-color="#8FB4FF" stop-opacity="0.05"/>
        <stop offset="1" stop-color="#8FB4FF" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="sglow" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stop-color="#F1B64B" stop-opacity="0.18"/>
        <stop offset="0.6" stop-color="#F1B64B" stop-opacity="0.05"/>
        <stop offset="1" stop-color="#F1B64B" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="tileShadow" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stop-color="#010714" stop-opacity="0.55"/>
        <stop offset="0.65" stop-color="#010714" stop-opacity="0.22"/>
        <stop offset="1" stop-color="#010714" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#3B5F9E"/>
        <stop offset="0.5" stop-color="#1E3A70"/>
        <stop offset="1" stop-color="#07193D"/>
      </linearGradient>
      <linearGradient id="tileShine" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ffffff" stop-opacity="0.18"/>
        <stop offset="0.45" stop-color="#ffffff" stop-opacity="0"/>
      </linearGradient>
      ${GOLD_GRADIENT_DEFS}
    </defs>
    <rect width="${w}" height="${h}" fill="url(#sbg)"/>
    <rect width="${w}" height="${h}" fill="url(#scool)"/>
    <circle cx="${cx}" cy="${tileCenterY}" r="${tile * 1.75}" fill="url(#sglow)"/>
    <ellipse cx="${cx}" cy="${tileCenterY + tile * 0.14}" rx="${tile * 0.98}" ry="${tile * 0.82}" fill="url(#tileShadow)"/>
    <rect x="${tileX}" y="${tileY}" width="${tile}" height="${tile}" rx="${radius}" fill="url(#tile)"/>
    <rect x="${tileX}" y="${tileY}" width="${tile}" height="${tile}" rx="${radius}" fill="url(#tileShine)"/>
    <rect x="${tileX + inset}" y="${tileY + inset}" width="${tile - inset * 2}" height="${tile - inset * 2}" rx="${Math.max(1, radius - inset)}" fill="none" stroke="#ffffff" stroke-opacity="0.16" stroke-width="${borderW}"/>
    <text x="${cx}" y="${titleY.toFixed(2)}" text-anchor="middle" font-family="'Segoe UI', 'Segoe UI Semibold', Arial, sans-serif" font-weight="700" font-size="${titleSize.toFixed(2)}" fill="#FFFFFF">FlowDesk</text>
    <text x="${cx}" y="${taglineY.toFixed(2)}" text-anchor="middle" font-family="'Segoe UI', Arial, sans-serif" font-weight="400" font-size="${taglineSize.toFixed(2)}" fill="#B9C8E8" letter-spacing="${(0.02 * taglineSize).toFixed(2)}">Work with clarity.</text>
  </svg>`;

  return { svg, cx, cy: tileCenterY, glyphSize };
}

async function renderSplash(w, h) {
  const { svg, cx, cy, glyphSize } = splashBaseSvg(w, h);
  const base = sharp(Buffer.from(svg));
  const composed = await withMark(base, w, h, glyphSize, cx, cy);
  return composed.png().toBuffer();
}

async function writePng(file, buffer) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, buffer);
  console.log('  wrote', path.relative(ROOT, file));
}

async function main() {
  console.log('Generating FlowDesk brand assets...');
  await mkdir(ASSETS_DIR, { recursive: true });

  // --- 1024px source assets ---
  const iconFull = await renderIcon({ shape: 'square' });
  const iconRounded = await renderIcon({ shape: 'rounded' });
  const iconCircle = await renderIcon({ shape: 'circle' });
  const iconForeground = await renderIcon({ foregroundOnly: true });
  const iconBackground = await sharp(Buffer.from(iconBaseSvg({ shape: 'square' })))
    .png()
    .toBuffer();

  await writePng(path.join(ASSETS_DIR, 'icon-only.png'), iconRounded);
  await writePng(path.join(ASSETS_DIR, 'icon-foreground.png'), iconForeground);
  await writePng(path.join(ASSETS_DIR, 'icon-background.png'), iconBackground);
  await writePng(
    path.join(ASSETS_DIR, 'play-store-icon-512.png'),
    await sharp(iconFull).resize(512, 512).png().toBuffer()
  );

  // --- Android legacy / adaptive icons ---
  const legacyDensities = [
    ['mdpi', 48],
    ['hdpi', 72],
    ['xhdpi', 96],
    ['xxhdpi', 144],
    ['xxxhdpi', 192],
  ];
  const adaptiveDensities = [
    ['mdpi', 108],
    ['hdpi', 162],
    ['xhdpi', 216],
    ['xxhdpi', 324],
    ['xxxhdpi', 432],
  ];

  for (const [density, size] of legacyDensities) {
    const dir = path.join(RES_DIR, `mipmap-${density}`);
    await writePng(
      path.join(dir, 'ic_launcher.png'),
      await sharp(iconRounded).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer()
    );
    await writePng(
      path.join(dir, 'ic_launcher_round.png'),
      await sharp(iconCircle).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer()
    );
  }

  for (const [density, size] of adaptiveDensities) {
    const dir = path.join(RES_DIR, `mipmap-${density}`);
    await writePng(
      path.join(dir, 'ic_launcher_foreground.png'),
      await sharp(iconForeground).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer()
    );
    await writePng(
      path.join(dir, 'ic_launcher_background.png'),
      await sharp(iconBackground).resize(size, size, { kernel: 'lanczos3' }).png().toBuffer()
    );
  }

  const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background>
        <inset android:drawable="@mipmap/ic_launcher_background" android:inset="16.7%" />
    </background>
    <foreground>
        <inset android:drawable="@mipmap/ic_launcher_foreground" android:inset="16.7%" />
    </foreground>
</adaptive-icon>
`;
  const anydpiDir = path.join(RES_DIR, 'mipmap-anydpi-v26');
  await mkdir(anydpiDir, { recursive: true });
  await writeFile(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml);
  await writeFile(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml);

  // Remove unused default vector icon resources that shipped with Capacitor
  await rm(path.join(RES_DIR, 'drawable', 'ic_launcher_background.xml'), { force: true });
  await rm(path.join(RES_DIR, 'drawable-v24', 'ic_launcher_foreground.xml'), { force: true });
  await rm(path.join(RES_DIR, 'values', 'ic_launcher_background.xml'), { force: true });

  // --- Splash screens ---
  const splashTargets = [
    ['drawable', 320, 480],
    ['drawable-port-mdpi', 320, 480],
    ['drawable-port-hdpi', 480, 800],
    ['drawable-port-xhdpi', 720, 1280],
    ['drawable-port-xxhdpi', 960, 1600],
    ['drawable-port-xxxhdpi', 1280, 1920],
    ['drawable-land-mdpi', 480, 320],
    ['drawable-land-hdpi', 800, 480],
    ['drawable-land-xhdpi', 1280, 720],
    ['drawable-land-xxhdpi', 1600, 960],
    ['drawable-land-xxxhdpi', 1920, 1280],
  ];

  for (const [dirName, w, h] of splashTargets) {
    await writePng(
      path.join(RES_DIR, dirName, 'splash.png'),
      await renderSplash(w, h)
    );
  }

  // 2732px master splash for reuse / other platforms
  await writePng(path.join(ASSETS_DIR, 'splash.png'), await renderSplash(2732, 2732));

  // Android 12+ system splash background colour
  await mkdir(path.join(RES_DIR, 'values'), { recursive: true });
  await writeFile(
    path.join(RES_DIR, 'values', 'colors.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="splashBackground">${SPLASH_BG}</color>
</resources>
`
  );
  await mkdir(path.join(RES_DIR, 'values-v31'), { recursive: true });
  await writeFile(
    path.join(RES_DIR, 'values-v31', 'styles.xml'),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:background">@drawable/splash</item>
        <item name="windowSplashScreenBackground">@color/splashBackground</item>
    </style>
</resources>
`
  );

  console.log('Brand assets generated successfully.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
