const fs = require('fs');
const path = require('path');
const sharp = require('/home/barath/Codes/web-monorepo/apps/shuchu/node_modules/sharp');

const outDir = path.resolve(__dirname, '../public');

/**
 * Generates the warm editorial Shelf app icon SVG.
 * - isMaskable: keeps books inside the Android adaptive icon 68% safe zone.
 * - rounded: adds a squircle corner radius for standalone favicon.svg.
 */
function createShelfIconSvg({ isMaskable = false, rounded = false } = {}) {
  const scale = isMaskable ? 0.72 : 0.92;
  const rx = rounded ? 112 : 0;

  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <!-- Rich Candlelit Espresso Background -->
    <radialGradient id="bgGrad" cx="48%" cy="32%" r="72%">
      <stop offset="0%" stop-color="#352920" />
      <stop offset="55%" stop-color="#211A14" />
      <stop offset="100%" stop-color="#140F0C" />
    </radialGradient>

    <!-- Subtle Ambient Warm Glow behind books -->
    <radialGradient id="warmAura" cx="50%" cy="46%" r="44%">
      <stop offset="0%" stop-color="#E3AE58" stop-opacity="0.18" />
      <stop offset="65%" stop-color="#B55239" stop-opacity="0.07" />
      <stop offset="100%" stop-color="#140F0C" stop-opacity="0" />
    </radialGradient>

    <!-- Terracotta Book Gradient -->
    <linearGradient id="bookTerra" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#D8694C" />
      <stop offset="22%" stop-color="#C2563A" />
      <stop offset="85%" stop-color="#9E3F27" />
      <stop offset="100%" stop-color="#7B2F1D" />
    </linearGradient>

    <!-- Burnished Amber Book Gradient -->
    <linearGradient id="bookAmber" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#F0C274" />
      <stop offset="24%" stop-color="#DEAA54" />
      <stop offset="85%" stop-color="#B9802B" />
      <stop offset="100%" stop-color="#8F601C" />
    </linearGradient>

    <!-- Forest Sage Book Gradient -->
    <linearGradient id="bookSage" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#7BB79B" />
      <stop offset="24%" stop-color="#5E9A7E" />
      <stop offset="85%" stop-color="#3E6E58" />
      <stop offset="100%" stop-color="#2B4F3F" />
    </linearGradient>

    <!-- Warm Parchment / Oak Shelf Rail -->
    <linearGradient id="shelfPlank" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FAF3E6" />
      <stop offset="55%" stop-color="#E8D8C0" />
      <stop offset="100%" stop-color="#C8B294" />
    </linearGradient>

    <!-- Subtle Inner Border -->
    <linearGradient id="frameGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#F5DFB8" stop-opacity="0.28" />
      <stop offset="100%" stop-color="#B55239" stop-opacity="0.08" />
    </linearGradient>
  </defs>

  <!-- Full Background -->
  <rect width="512" height="512" rx="${rx}" fill="url(#bgGrad)" />
  <rect width="512" height="512" rx="${rx}" fill="url(#warmAura)" />

  ${
    rounded
      ? `<rect x="6" y="6" width="500" height="500" rx="${rx - 4}" fill="none" stroke="url(#frameGrad)" stroke-width="3" />`
      : ''
  }

  <g transform="translate(256 262) scale(${scale}) translate(-256 -262)">
    <!-- Soft shadow beneath shelf -->
    <ellipse cx="256" cy="408" rx="164" ry="12" fill="#090705" opacity="0.55" />

    <!-- Book 1: Terracotta Hardcover (Left) -->
    <g>
      <rect x="108" y="138" width="76" height="236" rx="14" fill="url(#bookTerra)" />
      <!-- Spine highlight -->
      <rect x="114" y="142" width="10" height="228" rx="5" fill="#FFFFFF" opacity="0.16" />
      <!-- Gold embossed spine bands -->
      <rect x="118" y="168" width="56" height="7" rx="3.5" fill="#F6D8A4" opacity="0.85" />
      <rect x="118" y="182" width="56" height="4" rx="2" fill="#F6D8A4" opacity="0.55" />
      <rect x="118" y="336" width="56" height="7" rx="3.5" fill="#F6D8A4" opacity="0.85" />
      <!-- Center diamond emblem -->
      <polygon points="146,238 158,256 146,274 134,256" fill="#FAF2E4" opacity="0.82" />
    </g>

    <!-- Book 2: Burnished Amber Tall Folio (Center) -->
    <g>
      <rect x="196" y="96" width="84" height="278" rx="14" fill="url(#bookAmber)" />
      <!-- Spine highlight -->
      <rect x="203" y="100" width="11" height="270" rx="5.5" fill="#FFFFFF" opacity="0.22" />
      <!-- Classic cream title plate -->
      <rect x="210" y="136" width="56" height="62" rx="8" fill="#FAF5EB" opacity="0.92" />
      <rect x="220" y="152" width="36" height="6" rx="3" fill="#2A2018" opacity="0.72" />
      <rect x="224" y="166" width="28" height="5" rx="2.5" fill="#B55239" opacity="0.8" />
      <rect x="226" y="178" width="24" height="4" rx="2" fill="#2A2018" opacity="0.35" />
      <!-- Bottom bands -->
      <rect x="208" y="324" width="60" height="6" rx="3" fill="#2A2018" opacity="0.22" />
      <rect x="208" y="338" width="60" height="6" rx="3" fill="#2A2018" opacity="0.22" />
    </g>

    <!-- Book 3: Forest Sage Linen Leaning Right -->
    <g transform="rotate(-7 308 374)">
      <rect x="304" y="152" width="76" height="222" rx="14" fill="url(#bookSage)" />
      <!-- Spine highlight -->
      <rect x="310" y="156" width="10" height="214" rx="5" fill="#FFFFFF" opacity="0.18" />
      <!-- Cream linen bands -->
      <rect x="314" y="182" width="56" height="6" rx="3" fill="#FAF5EB" opacity="0.78" />
      <rect x="314" y="195" width="56" height="3.5" rx="1.75" fill="#FAF5EB" opacity="0.45" />
      <circle cx="342" cy="264" r="14" fill="none" stroke="#FAF5EB" stroke-width="4.5" opacity="0.78" />
      <rect x="314" y="338" width="56" height="6" rx="3" fill="#FAF5EB" opacity="0.78" />
    </g>

    <!-- Terracotta Ribbon Bookmark Peeking Over Shelf -->
    <path d="M 228 374 L 252 374 L 252 434 L 240 422 L 228 434 Z" fill="#C85A3D" />
    <path d="M 232 374 L 236 374 L 236 425 L 232 429 Z" fill="#F0B99E" opacity="0.35" />

    <!-- Warm Oak / Parchment Shelf Plank -->
    <rect x="78" y="372" width="356" height="24" rx="12" fill="url(#shelfPlank)" />
    <!-- Subtle top bevel highlight on shelf -->
    <rect x="86" y="374" width="340" height="4" rx="2" fill="#FFFFFF" opacity="0.55" />
  </g>
</svg>
`.trim();
}

async function main() {
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  console.log('Generating Shelf PWA icons...');

  const standardSvg = createShelfIconSvg({ isMaskable: false, rounded: false });
  const maskableSvg = createShelfIconSvg({ isMaskable: true, rounded: false });
  const faviconSvg = createShelfIconSvg({ isMaskable: false, rounded: true });

  fs.writeFileSync(path.join(outDir, 'favicon.svg'), faviconSvg);

  const targets = [
    { file: 'favicon-32x32.png', size: 32, svg: faviconSvg },
    { file: 'apple-touch-icon.png', size: 180, svg: standardSvg },
    { file: 'icon-192.png', size: 192, svg: standardSvg },
    { file: 'icon-512.png', size: 512, svg: standardSvg },
    { file: 'icon-maskable-192.png', size: 192, svg: maskableSvg },
    { file: 'icon-maskable-512.png', size: 512, svg: maskableSvg },
  ];

  for (const t of targets) {
    await sharp(Buffer.from(t.svg))
      .resize(t.size, t.size)
      .png({ quality: 100, compressionLevel: 9 })
      .toFile(path.join(outDir, t.file));
    console.log(`  ✓ ${t.file} (${t.size}x${t.size})`);
  }

  console.log('Done!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
