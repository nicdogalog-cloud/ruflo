// Copies the Crease Cam web app (../app) into www/ and adds the iPhone-app-only bits.
// Run: npm run www   (or npm run sync, which also copies www into the Xcode project)
// Set APP_SRC to use a different copy of the web app.
import { cpSync, rmSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(root, process.env.APP_SRC || '../app');
const out = join(root, 'www');
const SITE = 'https://nicdogalog-cloud.github.io/ruflo/';
const SKIP = new Set(['demo', 'manifest.webmanifest', '.DS_Store']);

if (!existsSync(join(src, 'index.html'))) {
  console.error(`No web app found at ${src} (set APP_SRC).`);
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
cpSync(src, out, { recursive: true, filter: (p) => !SKIP.has(p.split(/[\\/]/).pop()) });
cpSync(join(root, 'native'), out, { recursive: true });

function edit(file, pairs) {
  const path = join(out, file);
  let text = readFileSync(path, 'utf8');
  for (const [find, replace] of pairs) {
    const hit = find instanceof RegExp ? find.test(text) : text.includes(find);
    if (!hit) {
      console.error(`prepare-www: could not find ${find} in ${file}. The web app changed; update scripts/prepare-www.mjs.`);
      process.exit(1);
    }
    text = text.replace(find, replace);
  }
  writeFileSync(path, text);
}

edit('index.html', [
  // Fonts ship inside the app: no Google request, so "Data Not Collected" stays true and it works offline.
  [/<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com">\s*<link rel="preconnect" href="https:\/\/fonts\.gstatic\.com" crossorigin>\s*<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]*>/,
   '<link rel="stylesheet" href="fonts.css">'],
  [/<link rel="manifest"[^>]*>\s*/, ''],
  // Help, privacy and terms live on the website; the app opens them in Safari.
  [/href="\.\.\/(help|privacy|terms)\.html"/g, (m, page) => `href="${SITE}${page}.html"`],
  ['<link rel="stylesheet" href="app.css">',
   '<link rel="stylesheet" href="app.css">\n<link rel="stylesheet" href="native.css">\n<script src="native.js"></script>'],
]);

// Coach tips: pack the MediaPipe body checker inside the app instead of downloading it.
const MODEL_SHA256 = '4eaa5eb7a98365221087693fcc286334cf0858e2eb6e15b506aa4a7ecdcec4ad';
if (existsSync(join(out, 'coach.js'))) {
  const mp = join(out, 'mediapipe');
  const lib = join(root, 'node_modules', '@mediapipe', 'tasks-vision');
  mkdirSync(mp, { recursive: true });
  cpSync(join(lib, 'vision_bundle.mjs'), join(mp, 'vision_bundle.mjs'));
  cpSync(join(lib, 'wasm'), join(mp, 'wasm'), { recursive: true });
  cpSync(join(root, 'assets', 'mediapipe'), mp, { recursive: true });
  const sum = createHash('sha256').update(readFileSync(join(mp, 'pose_landmarker_full.task'))).digest('hex');
  if (sum !== MODEL_SHA256) { console.error('prepare-www: pose model file does not match its checksum.'); process.exit(1); }
  edit('coach.js', [
    [/const LIB = 'https:\/\/cdn\.jsdelivr\.net\/npm\/@mediapipe\/tasks-vision@0\.10\.21';/, "const LIB = './mediapipe';"],
    [/const MODEL = 'https:\/\/storage\.googleapis\.com\/[^']*pose_landmarker_full\.task';/, "const MODEL = './mediapipe/pose_landmarker_full.task';"],
  ]);
  const html = join(out, 'index.html');
  writeFileSync(html, readFileSync(html, 'utf8').replace(' The first time, the checker downloads once (about 10 MB).', ''));
  // The coach never needs internet in the iPhone app, so drop the "needs internet" hint if present.
  const appJs = join(out, 'app.js');
  writeFileSync(appJs, readFileSync(appJs, 'utf8').replace("'The first time, the coach needs internet to download. Try again with Wi-Fi or data.'", "\"The coach couldn't start. Close Crease Cam and try again.\""));
}

edit('app.js', [
  ["Try Safari's latest version.", 'Update your iPhone, then try again.'],
]);

const left = readFileSync(join(out, 'index.html'), 'utf8').match(/https?:\/\/[^"'\s)]+/g) || [];
console.log(`www ready from ${src}${left.length ? `\nweb links still in index.html: ${left.join(', ')}` : ''}`);
