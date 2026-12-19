import { useCallback, useEffect, useRef, useState } from 'react';
import type { PadConfig } from '../types/studio';

interface Options {
  pads: PadConfig[];
  enabled: boolean;
  onTriggerPad: (padId: string) => void;
  onPanicStop: () => void;
  onAssignMidiNote: (padId: string, midiNote: number) => void;
}

/**
 * Desktop Keyboard Shortcut + Optional Web MIDI Pad Trigger & Learn Mode.
 */
export function useMidiAndKeys({
  pads,
  enabled,
  onTriggerPad,
  onPanicStop,
  onAssignMidiNote
}: Options) {
  const [midiSupported] = useState(
    () => typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function'
  );
  const [midiConnected, setMidiConnected] = useState(false);
  const [midiDeviceName, setMidiDeviceName] = useState('');
  const [learningPadId, setLearningPadId] = useState<string | null>(null);

  const padsRef = useRef(pads);
  padsRef.current = pads;
  const triggerRef = useRef(onTriggerPad);
  triggerRef.current = onTriggerPad;
  const panicRef = useRef(onPanicStop);
  panicRef.current = onPanicStop;
  const assignRef = useRef(onAssignMidiNote);
  assignRef.current = onAssignMidiNote;
  const learnRef = useRef(learningPadId);
  learnRef.current = learningPadId;

  // Keyboard shortcuts mapped directly to pad labels (1-5, Q-T, A-G, Z-B) + Space = Panic Stop
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === 'Escape') {
        if (learnRef.current) setLearningPadId(null);
        else panicRef.current();
        return;
      }

      const keyUpper = e.key.toUpperCase();
      const matched = padsRef.current.find(
        (p) => !p.isEmpty && p.keyShortcut && p.keyShortcut.toUpperCase() === keyUpper
      );
      if (matched) {
        e.preventDefault();
        triggerRef.current(matched.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);

  const connectMidi = useCallback(async () => {
    if (!midiSupported) return false;
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false });
      const bindInputs = () => {
        const inputs = Array.from(access.inputs.values());
        inputs.forEach((input) => {
          input.onmidimessage = (msg) => {
            if (!msg.data || msg.data.length < 3) return;
            const status = msg.data[0] & 0xf0;
            const note = msg.data[1];
            const vel = msg.data[2];
            if (status === 0x90 && vel > 0) {
              if (learnRef.current) {
                assignRef.current(learnRef.current, note);
                setLearningPadId(null);
                return;
              }
              const hit = padsRef.current.find((p) => !p.isEmpty && p.midiNote === note);
              if (hit) triggerRef.current(hit.id);
            }
          };
        });
        if (inputs.length > 0) {
          setMidiConnected(true);
          setMidiDeviceName(inputs[0].name || 'MIDI Controller');
        } else {
          setMidiConnected(false);
          setMidiDeviceName('');
        }
      };
      access.onstatechange = bindInputs;
      bindInputs();
      return true;
    } catch {
      setMidiConnected(false);
      return false;
    }
  }, [midiSupported]);

  return {
    midiSupported,
    midiConnected,
    midiDeviceName,
    connectMidi,
    learningPadId,
    setLearningPadId
  };
}
