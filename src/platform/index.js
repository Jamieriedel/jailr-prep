// @ts-check
// Plattform-Schicht: alles, was je nach Gerät anders geht (Dateien, Audio, Teilen, Speicher, MIDI). Heute gibt es nur die Web-Umsetzung.
// Eine native Hülle (iPad, ADR-001) bekommt später eine eigene Umsetzung mit denselben Funktionen; die App ruft nur diese hier auf.
//
// Vertrag für Ordner und Dateien („Handles“): dieselbe Form wie die File System Access API von Chrome, aber nur dieser Teil:
//   Ordner: kind 'directory', name, entries() (async), getFileHandle(name, {create}), getDirectoryHandle(name, {create}),
//           resolve(handle), isSameEntry(handle), queryPermission/requestPermission({mode})
//   Datei:  kind 'file', name, getFile() → File, createWritable() → {write(data), close()}, isSameEntry, queryPermission/requestPermission
// Mehr darf die App von einem Handle nicht erwarten. Die Test-Attrappe tests/e2e/fake-fs.js setzt genau diesen Teil um.
export * from './web/files.js';
export * from './web/audio.js';
export * from './web/share.js';
export * from './web/storage.js';
export * from './web/midi.js';
export * from './web/power.js';
