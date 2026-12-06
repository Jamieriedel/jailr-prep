// rekordbox-XML-Adapter: liest wie v4.0, schreibt verlustfrei zurück. Prüfstein: Jamies echte, anonymisierte Collection.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseXml, writeXml, XmlError } from '../../src/core/formats/xml.js';
import { readRekordboxXml, writeRekordboxXml } from '../../src/core/adapters/rekordbox-xml.js';
import { parseKey, CAM2KEY } from '../../src/core/keys.js';
import * as M from '../../src/core/model/index.js';

const REAL = 'tests/fixtures/real/collection-anon.xml';
const SYN = 'tests/fixtures/generated/collection.xml';
const GOLDEN = 'tests/e2e/golden/real-collection.json';

/** Inhalt eines XML-Baums ohne Formatierung: Name, Attribute (sortiert), Kinder in Reihenfolge. */
const canon = (e) => {
  if ('text' in e) return { text: e.text };
  const c = [];
  for (const k of e.children) { const last = c[c.length - 1]; if ('text' in k && last && 'text' in last) last.text += k.text; else c.push(canon(k)); }
  return { n: e.name, a: Object.fromEntries([...e.attrs].sort((x, y) => (x[0] < y[0] ? -1 : 1))), c };
};

test('XML-Parser: Grundlagen und Entities', () => {
  const r = parseXml('<?xml version="1.0"?>\r\n<!-- k -->\n<A x="1 &amp; 2" y=\'&apos;&#65;&#x42;\'>\n  <B/>\n  <C z="a\r\nb">t&lt;<![CDATA[<roh>]]></C>\n</A>\n');
  assert.equal(r.name, 'A');
  assert.deepEqual(r.attrs, [['x', '1 & 2'], ['y', "'AB"]]);
  assert.equal(r.children.length, 2);
  assert.deepEqual(r.children[1].attrs, [['z', 'a b']]);
  assert.deepEqual(r.children[1].children, [{ text: 't<' }, { text: '<roh>' }]);
  const again = parseXml(writeXml(r));
  assert.deepEqual(canon(again), canon(r));
});

test('XML-Parser lehnt unsicheres und kaputtes XML ab', () => {
  for (const bad of [
    '<!DOCTYPE x [<!ENTITY a "b">]><x/>', '<x>&a;</x>', '<x><y></x>', '<x>', '<x a="1" a="2"/>', '<x/><y/>', '', 'text', '<x a=1/>', '<x a="<"/>',
  ]) assert.throws(() => parseXml(bad), XmlError, bad);
});

test('echte Collection: liest genau wie v4.0 (Golden aus der E2E)', { skip: !fs.existsSync(REAL) && 'keine echte Collection' }, () => {
  const { lib, issues } = readRekordboxXml(fs.readFileSync(REAL, 'utf8'), { idOf: (tid) => tid });
  assert.deepEqual(issues, []);
  assert.deepEqual(M.check(lib), []);
  const want = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));
  // so wie die App heute ihre Tracks sieht (mkTrack): Tonart aufgelöst, Rating als rekordbox-Wert, Cues als [Num, Type, Start, End, Name]
  const keyName = (raw) => { const k = parseKey(raw); return k ? CAM2KEY[k.n + k.l] || raw : raw; };
  const got = {
    playlists: [...M.walkPlaylists(lib.playlists)].map(({ node, path }) => ({ depth: path.length, ids: node.trackIds })),
    tracks: lib.order.map((id) => {
      const t = lib.tracks[id], f = t.files[0];
      return {
        id, ext: (f.path || '').split('.').pop().slice(0, 5), dur: t.duration, bpm: t.bpm, key: keyName(t.key), rating: M.starsToRb(t.rating),
        tempos: t.grid.filter((g) => g.bpm > 0).map((g) => ({ t: g.t, bpm: g.bpm, beat: g.beat })),
        marks: t.cues.map((c) => [c.kind === 'hot' ? c.slot : -1, +(c.extra.Type ?? (c.end != null ? 4 : 0)), c.start, c.end, c.name]),
      };
    }),
  };
  assert.equal(got.tracks.length, want.tracks.length);
  for (let i = 0; i < want.tracks.length; i++) assert.deepEqual(got.tracks[i], want.tracks[i], `Track ${want.tracks[i].id}`);
  assert.deepEqual(got.playlists, want.playlists);
});

for (const [label, file] of [['echte Collection', REAL], ['synthetische Collection', SYN], ...fs.readdirSync('tests/e2e/golden').filter((f) => f.endsWith('.xml')).map((f) => [`Export der App ${f}`, `tests/e2e/golden/${f}`])]) {
  test(`${label}: lesen → schreiben → lesen ist verlustfrei`, { skip: !fs.existsSync(file) && 'Datei fehlt' }, () => {
    const text = fs.readFileSync(file, 'utf8');
    const a = readRekordboxXml(text).lib;
    const out = writeRekordboxXml(a);
    const b = readRekordboxXml(out).lib;
    assert.deepEqual(b, a);
    // und die XML selbst: jedes Element, jedes Attribut, gleicher Wert
    assert.deepEqual(canon(parseXml(out)), canon(parseXml(text)));
    // zweites Schreiben ist byte-gleich
    assert.equal(writeRekordboxXml(b), out);
  });
}

test('Änderungen landen in der XML, Unbekanntes bleibt', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<DJ_PLAYLISTS Version="1.0.0"><PRODUCT Name="rekordbox" Version="7.2.20" Company="AlphaTheta"/>
<COLLECTION Entries="1"><TRACK TrackID="5" Name="A &amp; B" Artist="X" Kind="MP3 File" Size="10" TotalTime="200" AverageBpm="128.00" Rating="51" Location="file://localhost/Users/j/a%20b.mp3" Tonality="8A" Label="L" Neu="?">
<TEMPO Inizio="0.050" Bpm="128.00" Metro="4/4" Battito="1"/>
<POSITION_MARK Name="Fade" Type="1" Start="1.000" Num="-1"/>
<POSITION_MARK Name="Hot" Type="0" Start="2.500" Num="2" Red="1" Green="2" Blue="3"/>
<ZUKUNFT foo="bar"/>
</TRACK></COLLECTION>
<PLAYLISTS><NODE Type="0" Name="ROOT" Count="1"><NODE Name="P" Type="1" KeyType="1" Entries="2"><TRACK Key="file://localhost/Users/j/a%20b.mp3"/><TRACK Key="weg"/></NODE></NODE></PLAYLISTS>
</DJ_PLAYLISTS>`;
  const { lib, issues } = readRekordboxXml(xml);
  assert.deepEqual(issues, ['Playlist /ROOT/P: Eintrag weg ohne Track in der Collection']);
  const t = lib.tracks['rb:5'];
  assert.equal(t.files[0].path, '/Users/j/a b.mp3');
  assert.equal(t.rating, 1);
  assert.deepEqual(t.extra.Label, 'L');
  assert.equal(t.cues[0].extra.Type, '1');
  assert.deepEqual(t.cues[1], M.cue({ slot: 2, start: 2.5, name: 'Hot', color: [1, 2, 3] }));
  t.rating = 4;
  t.cues.push(M.cue({ slot: 0, start: 10, end: 14, name: 'Loop', origin: 'jailr' }));
  const out = readRekordboxXml(writeRekordboxXml(lib)).lib.tracks['rb:5'];
  assert.equal(out.rating, 4);
  assert.deepEqual(out.cues[2], { ...t.cues[2], origin: 'rekordbox' }); // Herkunft steht nicht in der XML
  assert.equal(out.extra.Neu, '?');
  assert.equal(out.extra['@children'][0].name, 'ZUKUNFT');
  const x2 = writeRekordboxXml(lib);
  assert.match(x2, /KeyType="1" Entries="1"/);
  assert.match(x2, /<POSITION_MARK Name="Loop" Type="4" Start="10.000" End="14.000" Num="0"\/>/);
});

test('Schreiben verweigert eine kaputte Library', () => {
  const { lib } = readRekordboxXml(fs.readFileSync(SYN, 'utf8'));
  const t = lib.tracks[lib.order[0]];
  t.cues.push(M.cue({ slot: 3, start: 5, end: 4 }));
  assert.throws(() => writeRekordboxXml(lib), /wird nicht geschrieben/);
});
