// Versionen, Standardwerte, Cue-Slots, Fehlertexte. Kein DOM.

export const ALG_V=13;export const APP_V='4.0';
export const RATING_VAL=[0,51,102,153,204,255];
export const ENERGY_T=[48,56,63,70];
export const DEFAULTS={mixBars:8,mixV:2,loopMax:16,loopBars:8,sens:3,overwrite:false,energyMode:'abs',writeRating:true,writeComment:true,writeLoop:false,skip:[],style:null,phrase:8,requireConfirm:true,maxMin:20,mixTarget:'outro',playOnDrop:true,recipe:'auto',recipes:[],smart:[],pairs:{},setFile:'own'};
export const CUE={A:{num:0,name:'Start',rgb:[40,226,20],col:'#28E214'},B:{num:1,name:'Bass Swap',rgb:[176,124,255],col:'#B07CFF'},D:{num:3,name:'Transition 1 Start',rgb:[80,220,205],col:'#50DCCD'},X:{num:5,name:'Transition 1 Ende',rgb:[30,160,190],col:'#1EA0BE'},F:{num:6,name:'Mix-Out Start',rgb:[255,154,31],col:'#FF9A1F'},G:{num:7,name:'Mix-Out Ende',rgb:[240,68,58],col:'#F0443A'},H1:{num:2,name:'Highlight 1',rgb:[255,79,163],col:'#FF4FA3'},H2:{num:4,name:'Highlight 2',rgb:[245,217,10],col:'#F5D90A'},L:{name:'Emergency Loop',col:'#3D9BFF'}};
export const LBL={A:'A',B:'B',H1:'C',D:'D',H2:'E',X:'F',F:'G',G:'H',L:'Loop'};export const KEY2CUE={A:'A',B:'B',D:'D',E:'H2',F:'X',G:'F',H:'G',L:'L'};
export const HOT=['A','B','D','X','F','G'],HLC=['H1','H2'],MK=['A','B','H1','D','H2','X','F','G','L'],T1=16; // hot cues; highlight loops on the free slots C and E (internal H1/H2, E is the energy rating in manual); MK = everything you can place, in slot order; first transition is always 16 bars
export const HL_LEN=16; // highlight loop length in beats unless you choose another
export const PAIR={D:'X',X:'D',F:'G',G:'F'};
export const ERR={nofile:'Audiodatei nicht gefunden',decode:'Datei nicht lesbar',nogrid:'Kein Beatgrid',grid:'Beatgrid unbrauchbar',toolong:'Zu lang',mem:'Zu wenig Speicher',other:'Analyse fehlgeschlagen'};
export const FIX={nofile:'Musikordner bzw. Stick (neu) verbinden. Liegt die Datei woanders, den passenden Ordner wählen.',decode:'Format oder Datei defekt. In rekordbox abspielen; falls ok, als MP3 320 / WAV neu exportieren.',nogrid:'Track in rekordbox analysieren (Beatgrid), Library neu exportieren.',grid:'Beatgrid in rekordbox prüfen/korrigieren und neu exportieren.',toolong:`Vermutlich ein DJ-Mix. Wird bewusst übersprungen (Limit in den Einstellungen).`,mem:'Browser-Tab neu laden und weniger Tracks auf einmal analysieren.',other:'„Erneut versuchen“. Bleibt der Fehler, Track in rekordbox prüfen.'};
export class AErr extends Error{constructor(code,msg){super(msg||ERR[code]);this.code=code}}
