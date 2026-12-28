# Echte Daten von Jamie (anonymisiert, ohne Audio)

Hier landen die zwei Dateien, die nur Jamie liefern kann. **Keine Musikdateien.**

| Datei | Woher | Wie |
|---|---|---|
| `collection-anon.xml` | rekordbox → Datei → Collection im xml-Format exportieren | `node tests/fixtures/anonymize-xml.mjs "<export>.xml" tests/fixtures/real/collection-anon.xml`, danach kurz durchsehen |
| `stick/PIONEER/…` | vom echten Stick nur der Ordner `PIONEER` (export.pdb, exportExt.pdb, USBANLZ, ggf. `Device Library Plus`/OneLibrary-Datei) | nach `tests/fixtures/private/stick/` kopieren, **nicht** hierher: Titel und Pfade stehen im Klartext in der PDB. `private/` ist in `.gitignore`. |

Die Tests nutzen diese Dateien automatisch, wenn sie da sind, und überspringen sie sonst.
