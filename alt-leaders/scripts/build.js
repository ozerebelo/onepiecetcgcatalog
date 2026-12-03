// Builds the GitHub Pages site into alt-leaders/dist.
//
//   node scripts/build.js                  fetch every collection's sheet tab + copy card images
//   node scripts/build.js --offline        use the copies in data/<id>.csv, no images (quick check)
//   node scripts/build.js --csv-dir <dir>  use <dir>/<id>.csv instead of the sheet (local tests)
//
// 1. Copies the static files (index.html, app.js, …).
// 2. For each collection in config.js, fetches its sheet tab as CSV; on success it becomes the
//    page's fallback copy (dist/data/<id>.csv), so the site still shows recent data if Google is
//    unreachable.
// 3. Copies each card's official image once, resized to WebP, into dist/img/ (all collections).
//    Why: the official card-list site refuses images embedded on other websites
//    (see packages/ingest/src/mirror.ts). Downloads are ordinary, identified requests,
//    cached between runs in .cache/img, so each image is fetched only once.
//    dist/img/index.json lists the copies; the page uses the official address for the rest.

import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { COLLECTIONS, csvUrls, JAPANESE_IMAGE_SETS } from '../config.js';
import { imageSources, parseSheet } from '../lib.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const CACHE = join(ROOT, '.cache', 'img');
const STATIC = ['index.html', 'styles.css', 'app.js', 'lib.js', 'config.js', 'favicon.svg'];
const IMAGE_WIDTH = 480; // 2× the widest grid column
const IMAGE_QUALITY = 75;
const USER_AGENT = 'Yonko-alt-leaders/1.0 (+https://github.com/ozerebelo/onepiecetcgcatalog)';

const offline = process.argv.includes('--offline');
const csvDirArg = process.argv.indexOf('--csv-dir');
const localCsvDir = csvDirArg === -1 ? null : process.argv[csvDirArg + 1];
const log = (msg) => console.log(msg);
const warn = (msg) => console.log(process.env.GITHUB_ACTIONS ? `::warning::${msg}` : `aviso: ${msg}`);

async function fetchWithTimeout(url, init = {}, ms = 30_000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, headers: { 'User-Agent': USER_AGENT, ...init.headers } });
  } finally {
    clearTimeout(timer);
  }
}

async function loadSheet(collection) {
  const snapshotPath = join(ROOT, 'data', `${collection.id}.csv`);
  if (localCsvDir) {
    const text = await readFile(join(localCsvDir, `${collection.id}.csv`), 'utf8');
    return { text, cards: parseSheet(text).cards };
  }
  if (!offline) {
    for (const url of csvUrls(collection)) {
      try {
        const res = await fetchWithTimeout(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        const { cards } = parseSheet(text); // throws if it is not the sheet (e.g. a sign-in page)
        if (cards.length === 0) throw new Error('a folha não tem cartas');
        log(`${collection.title}: folha lida em ${url}: ${cards.length} cartas.`);
        return { text, cards };
      } catch (err) {
        log(`${collection.title}: folha indisponível em ${url} (${err.message}).`);
      }
    }
    warn(`${collection.title}: não consegui ler a folha; uso a cópia em data/${collection.id}.csv.`);
  }
  const text = await readFile(snapshotPath, 'utf8');
  return { text, cards: parseSheet(text).cards };
}

// Source language, size and quality are in the name, so changing any of them makes a new copy.
const cacheFile = (code, lang) => join(CACHE, `${code}.${lang}.w${IMAGE_WIDTH}q${IMAGE_QUALITY}.webp`);

async function exists(path) {
  try {
    return (await stat(path)).size > 0;
  } catch {
    return false;
  }
}

async function copyImages(cards) {
  let sharp;
  try {
    sharp = (await import('sharp')).default;
  } catch {
    warn('sharp não está instalado: sem cópias das imagens (a página usa o endereço oficial).');
    return [];
  }
  await mkdir(CACHE, { recursive: true });
  // One entry per code (the first row wins), skipping codes that aren't safe file names.
  const byCode = new Map();
  for (const card of cards) {
    if (/^[A-Za-z0-9_-]+$/.test(card.code) && !byCode.has(card.code)) byCode.set(card.code, card);
  }
  const done = new Map(); // code → cached file
  let downloaded = 0;
  const failed = [];

  /** First official source that has the image (cached copies count), or throws. */
  async function copyOf(card) {
    const errors = [];
    for (const { lang, url } of imageSources(card, JAPANESE_IMAGE_SETS)) {
      const file = cacheFile(card.code, lang);
      if (await exists(file)) return file;
      try {
        const res = await fetchWithTimeout(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (!(res.headers.get('content-type') ?? '').startsWith('image/')) throw new Error('não é uma imagem');
        const png = Buffer.from(await res.arrayBuffer());
        const webp = await sharp(png).resize({ width: IMAGE_WIDTH, withoutEnlargement: true }).webp({ quality: IMAGE_QUALITY }).toBuffer();
        await writeFile(file, webp);
        downloaded++;
        return file;
      } catch (err) {
        errors.push(`${lang}: ${err.message}`);
      }
    }
    throw new Error(errors.join('; '));
  }

  const queue = [...byCode.values()];
  async function worker() {
    for (let card = queue.shift(); card; card = queue.shift()) {
      try {
        done.set(card.code, await copyOf(card));
      } catch (err) {
        failed.push(`${card.code} (${err.message})`);
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));

  await mkdir(join(DIST, 'img'), { recursive: true });
  for (const [code, file] of done) await cp(file, join(DIST, 'img', `${code}.webp`));
  log(`Imagens: ${done.size}/${byCode.size} (${downloaded} novas).`);
  if (failed.length) warn(`Imagens que falharam (a página usa o endereço oficial): ${failed.join(', ')}`);
  return [...done.keys()].sort();
}

async function main() {
  await rm(DIST, { recursive: true, force: true });
  await mkdir(join(DIST, 'data'), { recursive: true });
  for (const file of STATIC) await cp(join(ROOT, file), join(DIST, file));

  const cards = [];
  for (const collection of COLLECTIONS) {
    const sheet = await loadSheet(collection);
    await writeFile(join(DIST, 'data', `${collection.id}.csv`), sheet.text);
    cards.push(...sheet.cards);
  }

  const images = offline || process.argv.includes('--no-images') ? [] : await copyImages(cards);
  await mkdir(join(DIST, 'img'), { recursive: true });
  await writeFile(join(DIST, 'img', 'index.json'), JSON.stringify(images));
  await writeFile(join(DIST, '.nojekyll'), '');

  const files = await readdir(DIST, { recursive: true });
  log(`dist/ pronto: ${files.length} ficheiros.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
