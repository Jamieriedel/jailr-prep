// Was in den Fixtures steckt. Ändern = Golden Files neu erzeugen (siehe tests/README.md).
// Alle Tracks sind synthetische Klick-Tracks, Titel und Artists sind ausgedacht.

export const MUSIC_ROOT = '/Users/dj/Music/JAILR Fixtures';

const bars = (bpm, n, first = 0.05) => first + (n * 4 * 60) / bpm;

export const TRACKS = [
  { // sauberes Grid, keine eigenen Cues
    id: '101', title: 'Klick 128', artist: 'JAILR Fixture', album: 'Fixtures Vol. 1', genre: 'Techno', key: '8A', rating: 0, comment: '',
    file: 'Klick 128.wav', audio: { bpm: 128, firstBeat: 0.05, seed: 1 }, grid: { start: 0.05 },
  },
  { // rekordbox-Grid liegt 15 ms vor dem echten Beat → „Quantize prüfen“
    id: '102', title: 'Klick 124 Grid daneben', artist: 'JAILR Fixture', album: 'Fixtures Vol. 1', genre: 'House', key: '9A', rating: 102, comment: 'Warm-up',
    file: 'Klick 124 Grid daneben.wav', audio: { bpm: 124, firstBeat: 0.065, seed: 2, root: 41.2 }, grid: { start: 0.05 },
  },
  { // vorhandene eigene Cues: Hot Cue A, Hot Cue C, Memory Cue, eigener Loop → müssen im Export bleiben
    id: '103', title: 'Klick 132 eigene Cues', artist: 'JAILR Fixture & Gast', album: 'Fixtures Vol. 1', genre: 'Techno', key: '8B', rating: 153, comment: 'eigener Kommentar',
    file: 'Klick 132 eigene Cues.wav', audio: { bpm: 132, firstBeat: 0.05, seed: 3, root: 65.4 }, grid: { start: 0.05 },
    marks: [
      { name: 'Mein Start', num: 0, start: bars(132, 16) },
      { name: 'Vocal', num: 2, start: bars(132, 40) },
      { name: '', num: -1, start: 0.05 },
      { name: 'Mein Loop', num: -1, start: bars(132, 56), end: bars(132, 57) },
    ],
  },
  { // kein Beatgrid in rekordbox → Fehler „Kein Beatgrid“, wird nie verändert
    id: '104', title: 'Ohne Grid', artist: 'JAILR Fixture', album: '', genre: '', key: 'Am', rating: 0, comment: '',
    file: 'Ohne Grid.wav', audio: { bpm: 126, firstBeat: 0.05, seed: 4, sections: [{ bars: 16, kick: 1, hat: 1, bass: 1, clap: 0, pad: 0 }] }, grid: null,
  },
  { // Datei fehlt im Musikordner
    id: '105', title: 'Datei fehlt', artist: 'JAILR Fixture', album: '', genre: '', key: '', rating: 0, comment: '',
    file: 'Datei fehlt.wav', missing: true, durOverride: 200, grid: { start: 0.1, tempos: [{ t: 0.1, bpm: 125, beat: 1 }] },
  },
  { // Umlaut, Gedankenstrich und Ampersand in Titel und Dateiname (NFC, Prozent-Kodierung)
    id: '106', title: 'Klick 126 – Bässe & Höhen', artist: 'Jürgen Fixture', album: 'Fixtures Vol. 1', genre: 'Techno', key: '7A', rating: 204, comment: '',
    file: 'Klick 126 – Bässe & Höhen.wav', audio: { bpm: 126, firstBeat: 0.12, seed: 6, root: 49 }, grid: { start: 0.12 },
  },
];

export const PLAYLISTS = [
  { folder: true, name: 'Fixtures', children: [
    { name: 'Warm-up', tracks: ['101', '102', '103', '106'] },
    { name: 'Sonderfälle', tracks: ['104', '105', '101'] },
  ] },
  { name: 'Alle', tracks: ['101', '102', '103', '104', '105', '106'] },
];

// Mini-Stick: drei Tracks, eigene IDs wie auf einem echten Stick, ein Ordner mit einer Playlist
export const STICK = {
  volume: 'JAILRSTICK',
  tracks: [
    { id: 1, from: '101', dir: 'JAILR Fixture/Fixtures Vol. 1' },
    { id: 2, from: '103', dir: 'JAILR Fixture & Gast/Fixtures Vol. 1' },
    { id: 3, from: '106', dir: 'Jürgen Fixture/Fixtures Vol. 1' },
  ],
  playlists: [
    { id: 10, parent: 0, name: 'Fixtures', folder: true, sort: 0 },
    { id: 11, parent: 10, name: 'Stick Set', sort: 0, tracks: [2, 1, 3] },
    { id: 12, parent: 0, name: 'Nur einer', sort: 1, tracks: [3] },
  ],
};
