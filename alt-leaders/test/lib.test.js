import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  filterCards,
  imageSources,
  parseCsv,
  parseEuro,
  parseOwned,
  parseSheet,
  setsOf,
  summarize,
} from '../lib.js';

const snapshot = readFileSync(new URL('../data/alt-leaders.csv', import.meta.url), 'utf8');

test('parseCsv handles quotes, doubled quotes, newlines in fields and CRLF', () => {
  const rows = parseCsv('a,"b, c","say ""hi"""\r\n"multi\nline",,x\n');
  assert.deepEqual(rows, [
    ['a', 'b, c', 'say "hi"'],
    ['multi\nline', '', 'x'],
  ]);
});

test('parseCsv drops a byte-order mark and keeps a last line without newline', () => {
  assert.deepEqual(parseCsv('﻿Set,Código\nOP-01,OP01-001_p1'), [
    ['Set', 'Código'],
    ['OP-01', 'OP01-001_p1'],
  ]);
});

test('parseEuro reads the formats Google Sheets produces', () => {
  assert.equal(parseEuro('576,00 €'), 576);
  assert.equal(parseEuro('4 319,97 €'), 4319.97); // normal space
  assert.equal(parseEuro('4 319,97 €'), 4319.97); // no-break space
  assert.equal(parseEuro('4 319,97 €'), 4319.97); // narrow no-break space
  assert.equal(parseEuro('1.234,50 €'), 1234.5);
  assert.equal(parseEuro('€1,234.50'), 1234.5);
  assert.equal(parseEuro('34.41'), 34.41);
  assert.equal(parseEuro('12'), 12);
  assert.equal(parseEuro(''), null);
  assert.equal(parseEuro('—'), null);
  assert.equal(parseEuro(undefined), null);
});

test('parseOwned accepts checkbox and yes/no values', () => {
  for (const v of ['TRUE', 'true', 'VERDADEIRO', 'Sim', 'x', '✓']) assert.equal(parseOwned(v), true, v);
  for (const v of ['FALSE', 'FALSO', 'Não', '', undefined]) assert.equal(parseOwned(v), false, String(v));
});

test('parseSheet finds the header below the summary rows and reads every card', () => {
  const { cards, priceNote } = parseSheet(snapshot);
  assert.equal(cards.length, 67);
  assert.match(priceNote, /^Preços Cardmarket: média das 5 ofertas mais baratas/);
  assert.deepEqual(cards[0], {
    number: '',
    set: 'OP-01',
    code: 'OP01-001_p1',
    name: 'Roronoa Zoro',
    owned: false,
    priceEn: 576,
    priceJp: 143.98,
    priceCn: null,
    paid: null,
    notes: '',
  });
  const buggy = cards.find((c) => c.code === 'OP09-042_p1');
  assert.equal(buggy.owned, true);
  assert.equal(buggy.paid, 34.41);
  assert.equal(buggy.notes, 'Inglês');
});

test('parseSheet copes with moved/reordered columns and blank rows', () => {
  const csv = [
    'Notas,Leader,Código,Tenho,Preço de compra,Cardmarket JP,Cardmarket EN,Set',
    'Japonês,Sabo,OP05-001_p1,TRUE,"10,00 €","7,84 €","12,36 €",OP-05',
    ',,,,,,,',
    ',Enel,OP05-098_p1,FALSE,,,,',
  ].join('\n');
  const { cards, priceNote } = parseSheet(csv);
  assert.equal(priceNote, null);
  assert.deepEqual(
    cards.map((c) => [c.set, c.code, c.name, c.owned, c.priceEn, c.priceJp, c.paid, c.notes]),
    [
      ['OP-05', 'OP05-001_p1', 'Sabo', true, 12.36, 7.84, 10, 'Japonês'],
      ['OP05', 'OP05-098_p1', 'Enel', false, null, null, null, ''],
    ],
  );
});

test('parseSheet explains what is wrong when the header is missing', () => {
  assert.throws(() => parseSheet('<html>Sign in</html>'), /cabeçalho/);
});

test('summarize matches the totals on the sheet', () => {
  const s = summarize(parseSheet(snapshot).cards);
  assert.equal(s.total, 67);
  assert.equal(s.owned, 1);
  assert.equal(s.valueEn, 4319.97);
  assert.equal(s.valueJp, 1386.33);
  assert.equal(s.paid, 34.41);
  assert.equal(s.ownedEn, 33.18);
  assert.equal(s.missingEn, 4286.79);
  assert.equal(s.unpricedEn, 0);
});

test('setsOf keeps sheet order and counts owned cards', () => {
  const sets = setsOf(parseSheet(snapshot).cards);
  assert.equal(sets[0].set, 'OP-01');
  assert.equal(sets.at(-1).set, 'PRB-01');
  assert.deepEqual(
    sets.find((s) => s.set === 'OP-09'),
    { set: 'OP-09', total: 6, owned: 1 },
  );
});

test('filterCards combines set, status, search and sort', () => {
  const { cards } = parseSheet(snapshot);
  assert.equal(filterCards(cards, { set: 'OP-01' }).length, 8);
  assert.deepEqual(
    filterCards(cards, { status: 'owned' }).map((c) => c.name),
    ['Buggy'],
  );
  assert.equal(filterCards(cards, { status: 'missing' }).length, 66);
  assert.equal(filterCards(cards, { query: 'luffy' }).length, 6);
  assert.equal(filterCards(cards, { query: 'LUFFY', set: 'OP-05' }).length, 1);
  assert.equal(filterCards(cards, { query: 'kin emon' }).length, 0);
  assert.equal(filterCards(cards, { query: 'op09-042' })[0].name, 'Buggy');
  assert.equal(filterCards(cards, { sort: 'price-en' })[0].name, 'Monkey.D.Luffy');
  assert.equal(filterCards(cards, { sort: 'price-jp' }).at(-1).name, 'Nefeltari Vivi');
  assert.equal(filterCards(cards, { sort: 'name' })[0].name, 'Belo Betty');
});

test('reads the Chinese price column when the sheet has it (only some cards priced)', () => {
  const csv = [
    'Valor CN (média 5 + baratas),"30,00 €"',
    'Set,Código,Leader,Tenho,Cardmarket EN (média 5 + baratas),Cardmarket JP (média 5 + baratas),Cardmarket CN (média 5 + baratas),Preço de compra,Notas',
    'OP-01,OP01-001_p1,Roronoa Zoro,TRUE,"576,00 €","143,98 €","20,00 €","300,00 €",Chinês',
    'OP-02,OP02-001_p1,Edward.Newgate,FALSE,"106,00 €","18,56 €","10,00 €",,',
    'OP-09,OP09-042_p1,Buggy,FALSE,"33,18 €","9,99 €",,,',
  ].join('\n');
  const { cards, hasCn } = parseSheet(csv);
  assert.equal(hasCn, true);
  assert.deepEqual(cards.map((c) => c.priceCn), [20, 10, null]);
  assert.equal(cards[0].paid, 300, 'purchase price still read after the new column');
  assert.equal(cards[0].notes, 'Chinês');
  const s = summarize(cards);
  assert.deepEqual([s.valueCn, s.ownedCn, s.missingCn, s.pricedCn], [30, 20, 10, 2]);
  assert.deepEqual(filterCards(cards, { sort: 'price-cn' }).map((c) => c.code), ['OP01-001_p1', 'OP02-001_p1', 'OP09-042_p1']);
  assert.equal(parseSheet(snapshot).hasCn, false);
});

test('reads the # column (numbering) and lets the search find "#12"', () => {
  const csv = [
    ',Tenho,7 de 73',
    '#,Set,Código,Leader,Tenho,Cardmarket EN (média 5 + baratas),Cardmarket JP (média 5 + baratas),Cardmarket CN (média 5 + baratas),Preço de compra,Notas,Imagem',
    '1,OP-01,OP01-001_p1,Roronoa Zoro,TRUE,"563,99 €","139,35 €","61,35 €","63,60 €",Chinês,',
    '12,OP-02,OP02-026_p1,Sanji,FALSE,"99,59 €","23,34 €","25,26 €",,,',
    '68,BASE SHOP vol.1,ST21-001_p2,Monkey.D.Luffy,FALSE,,,,,"BASE SHOP Limited Card Collection vol.1, só em japonês",',
  ].join('\n');
  const { cards } = parseSheet(csv);
  assert.deepEqual(cards.map((c) => [c.number, c.set, c.code]), [
    ['1', 'OP-01', 'OP01-001_p1'],
    ['12', 'OP-02', 'OP02-026_p1'],
    ['68', 'BASE SHOP vol.1', 'ST21-001_p2'],
  ]);
  assert.equal(cards[0].paid, 63.6, 'columns after the new first column still line up');
  assert.equal(cards[2].priceEn, null);
  assert.equal(summarize(cards).total, 3);
  assert.deepEqual(filterCards(cards, { query: '#12' }).map((c) => c.name), ['Sanji']);
  assert.deepEqual(filterCards(cards, { query: '#1' }).map((c) => c.number), ['1', '12']);
  assert.deepEqual(filterCards(cards, { set: 'BASE SHOP vol.1' }).map((c) => c.number), ['68']);
});

test('imageSources: English first with Japanese fallback; Japanese-only sets use the Japanese list only', () => {
  const jpSets = ['BASE SHOP vol.1'];
  assert.deepEqual(imageSources({ code: 'OP01-001_p1', set: 'OP-01' }, jpSets), [
    { lang: 'en', url: 'https://en.onepiece-cardgame.com/images/cardlist/card/OP01-001_p1.png' },
    { lang: 'jp', url: 'https://www.onepiece-cardgame.com/images/cardlist/card/OP01-001_p1.png' },
  ]);
  // ST21-001_p2 is a different Luffy on the English site.
  assert.deepEqual(imageSources({ code: 'ST21-001_p2', set: 'BASE SHOP vol.1' }, jpSets), [
    { lang: 'jp', url: 'https://www.onepiece-cardgame.com/images/cardlist/card/ST21-001_p2.png' },
  ]);
});

test('reads a collection tab whose name column is "Carta" and whose note starts with another sentence', () => {
  const text = readFileSync(new URL('../data/akira-egawa.csv', import.meta.url), 'utf8');
  const { cards, priceNote, hasCn } = parseSheet(text);
  assert.equal(cards.length, 22);
  assert.equal(hasCn, false);
  assert.match(priceNote, /^Cartas ilustradas por Akira Egawa .* Preços Cardmarket:/);
  assert.deepEqual(
    [cards[0].number, cards[0].code, cards[0].name, cards[0].priceEn],
    ['1', 'OP17-119_p1', 'Loki', 20.38],
  );
  const promo = cards.at(-1);
  assert.deepEqual([promo.set, promo.code, promo.priceEn, promo.priceJp], ['Promo', 'ST21-015_p2', 59.99, null]);
  const s = summarize(cards);
  assert.deepEqual([s.total, s.owned, s.valueEn, s.valueJp, s.paid, s.unpricedJp], [22, 0, 571.68, 218.7, 0, 1]);
});

test('config: one CSV address list and one fallback copy per collection', async () => {
  const { COLLECTIONS, csvUrls } = await import('../config.js');
  const ids = COLLECTIONS.map((c) => c.id);
  assert.deepEqual(ids, ['alt-leaders', 'akira-egawa']);
  assert.equal(new Set(ids).size, ids.length);
  for (const c of COLLECTIONS) {
    readFileSync(new URL(`../data/${c.id}.csv`, import.meta.url), 'utf8'); // copy exists
    assert.ok(csvUrls(c).every((u) => u.includes(`gid=${c.gid}`)), c.id);
  }
});
