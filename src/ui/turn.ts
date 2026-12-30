import { useEffect, useRef, useState } from 'react';
import { load, store } from '../storage.ts';

let audio: AudioContext | null = null;

/** Browsers keep a page silent until it is touched, so sound is readied on each touch. */
const ready = () => {
  try {
    audio ??= new AudioContext();
    if (audio.state !== 'running') void audio.resume().catch(() => {});
  } catch { /* no sound on this device */ }
};

/** Two soft bell notes. */
export const chime = (): void => {
  if (audio?.state !== 'running') return;
  for (const [i, pitch] of [659.25, 987.77].entries()) {
    const at = audio.currentTime + i * 0.16;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
    tone.connect(volume).connect(audio.destination);
    tone.start(at);
    tone.stop(at + 1);
  }
};

/** Phones only allow alerts from an installed app with a push service, so this is for computers. */
export const canNotify = (): boolean => 'Notification' in window && matchMedia('(hover: hover) and (pointer: fine)').matches;

export type Setting = 'sound' | 'alerts';

/** Tells this player when their turn starts, wherever they are looking. */
export function useTurnAlert(myTurn: boolean, detail: string) {
  const [sound, setSound] = useState(() => load('regalia.sound') !== 'off');
  const [alerts, setAlerts] = useState(() => canNotify() && Notification.permission === 'granted' && load('regalia.alerts') === 'on');
  const [banner, setBanner] = useState(false);
  const now = useRef({ sound, alerts, detail });
  useEffect(() => { now.current = { sound, alerts, detail }; });

  useEffect(() => {
    for (const name of ['pointerup', 'keydown']) addEventListener(name, ready);
    return () => { for (const name of ['pointerup', 'keydown']) removeEventListener(name, ready); };
  }, []);

  useEffect(() => {
    if (!myTurn) return;
    const title = document.title;
    let timer = 0;
    let note: Notification | null = null;
    // Someone on another tab gets the banner when they come back to this one.
    const show = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', show);
      note?.close();
      setBanner(true);
      timer = window.setTimeout(() => setBanner(false), 2000);
    };
    document.addEventListener('visibilitychange', show);
    show();

    let on = true;
    document.title = 'Your turn!';
    const blink = setInterval(() => {
      on = !on || !document.hidden;
      document.title = on ? 'Your turn!' : title;
    }, 1000);

    if (now.current.sound) chime();
    navigator.vibrate?.([90, 60, 90]);
    if (document.hidden && now.current.alerts) {
      try {
        note = new Notification('Your turn', { body: now.current.detail, icon: '/icon.svg', tag: 'regalia-turn' });
        note.onclick = () => { window.focus(); note?.close(); };
      } catch { /* this browser has no page alerts */ }
    }
    return () => {
      document.removeEventListener('visibilitychange', show);
      clearTimeout(timer);
      clearInterval(blink);
      note?.close();
      setBanner(false);
      document.title = title;
    };
  }, [myTurn]);

  const toggle = async (what: Setting) => {
    if (what === 'sound') {
      setSound(!sound);
      store('regalia.sound', sound ? 'off' : 'on');
      if (!sound) { ready(); chime(); }
      return;
    }
    const next = !alerts && (await Notification.requestPermission()) === 'granted';
    setAlerts(next);
    store('regalia.alerts', next ? 'on' : 'off');
  };
  return { banner, sound, alerts, toggle };
}
