"""Synthetische rekordbox-Collection-XMLs für die automatisierten Tests.

python3 tests/gen_xml.py <ausgabe.xml> [--n 200] [--os mac|win|mixed] [--product 6|7] [--nfd] [--grid const|var|none|mixed] [--seed 1]

Erzeugt Tracks mit Pfaden, wie rekordbox 6/7 sie schreibt (macOS: file://localhost/Users/…, Windows: file://localhost/C:/…),
optional mit Umlauten in NFD-Zerlegung (wie macOS sie liefert), verschiedenen Formaten (MP3/WAV/AIFF/FLAC/M4A),
konstantem oder variablem Beatgrid oder ganz ohne Grid, und Playlists inkl. Ordnern.
"""
import argparse, random, unicodedata, urllib.parse, xml.sax.saxutils as su

KINDS = {'mp3': 'MP3 File', 'wav': 'WAV File', 'aiff': 'AIFF File', 'flac': 'FLAC File', 'm4a': 'M4A File'}
KEYS = ['Am', 'Em', 'Bm', 'F#m', 'Dbm', 'Abm', 'Ebm', 'Bbm', 'Fm', 'Cm', 'Gm', 'Dm', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'Db', 'Ab', 'Eb', 'Bb', 'F']
WORDS = ['Groove', 'Nacht', 'Tiefe', 'Wärme', 'Sonne', 'Bass', 'Club', 'Straße', 'Süden', 'Café', 'Señor', 'Øresund', 'Ünder', 'Éclair', 'Mädchen', 'Résumé', '東京', 'Ελλάδα', 'Smile', 'Drive']
ARTISTS = ['Jäger & Söhne', 'DJ Ö', 'Mañana', 'Björk Remix', 'Kölsch', 'The Groovers', 'A&B', 'Zoë', 'Røyksopp', 'Ångström']


def loc(path, os_):
    """rekordbox Location: file://localhost + percent-encoded path. Windows keeps the drive letter after a slash."""
    if os_ == 'win':
        drive, rest = path[0], path[2:]
        return 'file://localhost/' + drive + ':' + urllib.parse.quote(rest.replace('\\', '/'), safe="/()!*'-_.~,&+=@$;")
    return 'file://localhost' + urllib.parse.quote(path, safe="/()!*'-_.~,&+=@$;")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('out')
    ap.add_argument('--n', type=int, default=200)
    ap.add_argument('--os', default='mac', choices=['mac', 'win', 'mixed'])
    ap.add_argument('--product', default='7', choices=['6', '7'])
    ap.add_argument('--nfd', action='store_true')
    ap.add_argument('--grid', default='mixed', choices=['const', 'var', 'none', 'mixed'])
    ap.add_argument('--formats', default='mp3,wav,aiff,flac,m4a')
    ap.add_argument('--seed', type=int, default=1)
    ap.add_argument('--dupnames', action='store_true', help='gleiche Dateinamen in verschiedenen Ordnern')
    a = ap.parse_args()
    R = random.Random(a.seed)
    fmts = a.formats.split(',')
    norm = (lambda s: unicodedata.normalize('NFD', s)) if a.nfd else (lambda s: unicodedata.normalize('NFC', s))
    tracks = []
    for i in range(1, a.n + 1):
        os_ = a.os if a.os != 'mixed' else ('win' if i % 2 else 'mac')
        ext = fmts[i % len(fmts)] if not a.dupnames else 'mp3'
        title = f'{R.choice(WORDS)} {R.choice(WORDS)} {i}'
        artist = R.choice(ARTISTS)
        folder = R.choice(['House', 'Techno', 'Ünterordner', 'Disco & Funk', 'Afro']) if not a.dupnames else f'Crate {i % 3}'
        fname = f'{artist} - {title}.{ext}' if not a.dupnames else f'Same Name {i // 3}.{ext}'
        if os_ == 'win':
            drive = R.choice(['C', 'D', 'e'])
            path = f'{drive}:\\Users\\DJ\\Musik\\{folder}\\{fname}'
        else:
            path = f'/Users/dj/Music/{folder}/{fname}'
        path = norm(path)
        bpm = round(R.uniform(110, 150), 2)
        dur = R.randint(180, 480)
        g = a.grid if a.grid != 'mixed' else ['const', 'const', 'var', 'none'][i % 4]
        tempos = []
        if g == 'const':
            tempos = [(round(R.uniform(0.02, 0.5), 3), bpm, 1)]
        elif g == 'var':
            t0 = round(R.uniform(0.02, 0.5), 3)
            b = bpm
            t = t0
            for k in range(4):
                tempos.append((round(t, 3), round(b, 2), 1))
                t += 32 * 60 / b
                b += R.choice([-0.3, 0.2, 0.5])
        marks = []
        if i % 5 == 0:
            marks.append(('Mein Cue', 0, round(tempos[0][0] if tempos else 0.1, 3), None, 0))
        if i % 7 == 0:
            marks.append(('', 0, 30.0, None, -1))
        tracks.append(dict(id=str(1000 + i), name=norm(title), artist=norm(artist), ext=ext, loc=loc(path, os_), bpm=bpm, dur=dur,
                           size=R.randint(3_000_000, 90_000_000), key=R.choice(KEYS), tempos=tempos, marks=marks, genre=folder))
    q = su.quoteattr
    o = ['<?xml version="1.0" encoding="UTF-8"?>', '<DJ_PLAYLISTS Version="1.0.0">',
         f'  <PRODUCT Name="rekordbox" Version="{"6.8.5" if a.product == "6" else "7.1.3"}" Company="AlphaTheta"/>',
         f'  <COLLECTION Entries="{len(tracks)}">']
    for t in tracks:
        o.append(f'    <TRACK TrackID="{t["id"]}" Name={q(t["name"])} Artist={q(t["artist"])} Composer="" Album="" Grouping="" Genre={q(t["genre"])} '
                 f'Kind="{KINDS[t["ext"]]}" Size="{t["size"]}" TotalTime="{t["dur"]}" DiscNumber="0" TrackNumber="0" Year="0" AverageBpm="{t["bpm"]:.2f}" '
                 f'DateAdded="2024-01-01" BitRate="{320 if t["ext"] == "mp3" else 1411}" SampleRate="44100" Comments="" PlayCount="0" Rating="0" '
                 f'Location={q(t["loc"])} Remixer="" Tonality="{t["key"]}" Label="" Mix="">')
        for (tt, b, beat) in t['tempos']:
            o.append(f'      <TEMPO Inizio="{tt:.3f}" Bpm="{b:.2f}" Metro="4/4" Battito="{beat}"/>')
        for (nm, ty, st, en, num) in t['marks']:
            o.append(f'      <POSITION_MARK Name={q(nm)} Type="{ty}" Start="{st:.3f}" Num="{num}"' + (f' End="{en:.3f}"' if en else '') + '/>')
        o.append('    </TRACK>')
    o.append('  </COLLECTION>')
    o.append('  <PLAYLISTS>')
    o.append('    <NODE Type="0" Name="ROOT" Count="2">')
    ids = [t['id'] for t in tracks]
    o.append('      <NODE Name="Gigs" Type="0" Count="1">')
    o.append(f'        <NODE Name="Samstag Ü30" Type="1" KeyType="0" Entries="{min(40, len(ids))}">')
    o += [f'          <TRACK Key="{x}"/>' for x in ids[:40]]
    o.append('        </NODE>')
    o.append('      </NODE>')
    o.append(f'      <NODE Name="All by Location" Type="1" KeyType="1" Entries="{min(20, len(ids))}">')
    o += [f'        <TRACK Key={q(t["loc"])}/>' for t in tracks[:20]]
    o.append('      </NODE>')
    o.append('    </NODE>')
    o.append('  </PLAYLISTS>')
    o.append('</DJ_PLAYLISTS>')
    open(a.out, 'w', encoding='utf-8').write('\n'.join(o) + '\n')
    print('wrote', a.out, len(tracks), 'tracks')


if __name__ == '__main__':
    main()
