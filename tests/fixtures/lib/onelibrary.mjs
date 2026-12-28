// OneLibrary (exportLibrary.db) für den Test-Stick: dieselben Tracks und Playlists wie die export.pdb, als SQLCipher 4 verschlüsselt.
// Tabellen wie in rekordbox' Schema (nur die, die WAVR liest). Schreiber: sqlite-mini.mjs, Verschlüsselung: src/core/formats/sqlcipher.js.
import { buildSqlite } from './sqlite-mini.mjs';
import { encrypt } from '../../../src/core/formats/sqlcipher.js';
import { oneLibraryKey } from '../../../src/core/formats/onelibrary.js';

const SQL = {
  content: 'CREATE TABLE content(content_id integer primary key, title varchar, titleForSearch varchar, subtitle varchar, bpmx100 integer, length integer, trackNo integer, discNo integer, artist_id_artist integer, artist_id_remixer integer, artist_id_originalArtist integer, artist_id_composer integer, artist_id_lyricist integer, album_id integer, genre_id integer, label_id integer, key_id integer, color_id integer, image_id integer, djComment varchar, rating integer, releaseYear integer, releaseDate varchar, dateCreated varchar, dateAdded varchar, path varchar, fileName varchar, fileSize integer, fileType integer, bitrate integer, bitDepth integer, samplingRate integer, isrc varchar, djPlayCount integer, isHotCueAutoLoadOn integer, isKuvoDeliverStatusOn integer, kuvoDeliveryComment varchar, masterDbId integer, masterContentId integer, analysisDataFilePath varchar, analysedBits integer, contentLink integer, hasModified integer, cueUpdateCount integer, analysisDataUpdateCount integer, informationUpdateCount integer)',
  artist: 'CREATE TABLE artist(artist_id integer primary key, name varchar, nameForSearch varchar)',
  playlist: 'CREATE TABLE playlist(playlist_id integer primary key, sequenceNo integer, name varchar, image_id integer, attribute integer, playlist_id_parent integer)',
  playlist_content: 'CREATE TABLE playlist_content(playlist_id integer, content_id integer, sequenceNo integer)',
  property: 'CREATE TABLE property(deviceName varchar, dbVersion varchar, numberOfContents integer, createdDate varchar, backGroundColorType integer, myTagMasterDBID integer)',
};

/**
 * @param {{id:number,title:string,artist:string,path:string,dur:number,size:number,bpm:number,anlz:string}[]} tracks
 * @param {{id:number,parent:number,name:string,folder?:boolean,sort:number,tracks?:number[]}[]} playlists
 * @param {string} device
 * @returns {Promise<{plain:Uint8Array, enc:Uint8Array}>}
 */
export async function buildOneLibrary(tracks, playlists, device) {
  const artists = [...new Set(tracks.map((t) => t.artist))];
  const plain = buildSqlite([
    { name: 'content', sql: SQL.content, rows: tracks.map((t) => ({ content_id: t.id, title: t.title, bpmx100: Math.round(t.bpm * 100), length: Math.round(t.dur), artist_id_artist: artists.indexOf(t.artist) + 1, rating: 0, path: t.path, fileName: t.path.split('/').pop(), fileSize: t.size, analysisDataFilePath: t.anlz })) },
    { name: 'artist', sql: SQL.artist, rows: artists.map((a, i) => ({ artist_id: i + 1, name: a })) },
    { name: 'playlist', sql: SQL.playlist, rows: playlists.map((p) => ({ playlist_id: p.id, sequenceNo: p.sort, name: p.name, attribute: p.folder ? 1 : 0, playlist_id_parent: p.parent })) },
    { name: 'playlist_content', sql: SQL.playlist_content, rows: playlists.flatMap((p) => (p.tracks || []).map((id, i) => ({ playlist_id: p.id, content_id: id, sequenceNo: i + 1 }))) },
    { name: 'property', sql: SQL.property, rows: [{ deviceName: device, dbVersion: '1000', numberOfContents: tracks.length, createdDate: '2026-12-01', backGroundColorType: 1, myTagMasterDBID: 1 }] },
  ], { ivSeed: 7 });
  const salt = Uint8Array.from({ length: 16 }, (_, i) => (i * 37 + 11) & 0xff);
  return { plain, enc: await encrypt(plain, oneLibraryKey(), salt) };
}
