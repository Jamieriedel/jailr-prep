// @ts-check
// MIDI-Controller über Web MIDI (Chrome am Rechner, Chrome auf Android). Safari auf iPad und iPhone hat kein Web MIDI,
// dort kommt MIDI später nativ aus der Hülle (ADR-001) mit derselben Funktion.
export const canMidi = () => typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';

/**
 * Alle MIDI-Eingänge abhören. onMsg(bytes, Gerätename), onPorts(Liste der Namen) bei jedem An- und Abstecken.
 * Fragt beim ersten Mal nach der Erlaubnis. Ohne SysEx: der Controller kann nichts an der Firmware ändern.
 * @returns {Promise<{inputs: () => string[], send: (bytes: number[]) => void, close: () => void}>}
 */
export async function openMidi(onMsg, onPorts) {
  const acc = await navigator.requestMIDIAccess({ sysex: false });
  const hook = () => {
    for (const i of acc.inputs.values()) i.onmidimessage = (e) => onMsg(e.data, i.name || 'MIDI');
    onPorts && onPorts(names());
  };
  const names = () => [...acc.inputs.values()].filter((i) => i.state !== 'disconnected').map((i) => i.name || 'MIDI');
  acc.onstatechange = hook;
  hook();
  return {
    inputs: names,
    send(bytes) { for (const o of acc.outputs.values()) try { o.send(bytes); } catch (e) {} },
    close() { acc.onstatechange = null; for (const i of acc.inputs.values()) i.onmidimessage = null; },
  };
}
