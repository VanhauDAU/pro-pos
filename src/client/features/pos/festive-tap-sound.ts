import { useEffect, useSyncExternalStore } from 'react';
import { isFestiveTheme, type PosTheme } from '@contracts/pos-theme';
import { posSound } from '@client/lib/sound';

/*
 * Soft "tap" sound on table cards, primary buttons and the bottom nav while a festive theme (Noel / Tết) is on.
 * - Decoded once into a Web Audio buffer, so it plays instantly on every tap.
 * - Listens to `click` (not pointerdown) so scrolling a list never makes a sound.
 * - Respects the POS global mute and a per-device on/off switch (localStorage).
 */

const TAP_SRC = '/sounds/ui/tap.m4a';
const STORAGE_KEY = 'pos-festive-tap-sound';
const VOLUME = 0.12;
const MIN_GAP_MS = 60;
// Only the main touch points get a sound: table cards, primary buttons and the bottom nav.
const TARGETS = [
  '.staff-table-card',
  '.ant-btn-color-primary.ant-btn-variant-solid',
  '.staff-pos-bottom-nav button',
].join(',');

class FestiveTapSound {
  private context: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private loading: Promise<void> | null = null;
  private enabled = true;
  private claims = 0;
  private lastPlay = 0;
  private listening = false;
  private listeners = new Set<() => void>();

  constructor() {
    if (typeof window === 'undefined') return;
    try {
      this.enabled = window.localStorage.getItem(STORAGE_KEY) !== 'off';
    } catch {
      this.enabled = true;
    }
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getEnabled = () => this.enabled;

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    try {
      window.localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
    } catch {
      // Private mode: keep the choice for this session only.
    }
    this.listeners.forEach((listener) => listener());
  }

  claim() {
    this.claims += 1;
    if (!this.listening) {
      this.listening = true;
      document.addEventListener('click', this.onClick, true);
    }
    void this.load();
    return () => {
      this.claims -= 1;
      window.setTimeout(() => {
        if (this.claims > 0 || !this.listening) return;
        this.listening = false;
        document.removeEventListener('click', this.onClick, true);
      }, 400);
    };
  }

  private getContext() {
    if (!this.context && typeof AudioContext !== 'undefined') {
      try {
        this.context = new AudioContext();
      } catch {
        this.context = null;
      }
    }
    return this.context;
  }

  private load() {
    if (this.buffer || this.loading) return this.loading ?? Promise.resolve();
    const context = this.getContext();
    if (!context) return Promise.resolve();
    this.loading = fetch(TAP_SRC)
      .then((response) => response.arrayBuffer())
      .then((data) => context.decodeAudioData(data))
      .then((buffer) => {
        this.buffer = buffer;
      })
      .catch(() => {
        this.loading = null;
      });
    return this.loading;
  }

  private onClick = (event: MouseEvent) => {
    if (!this.enabled || posSound.muted || this.claims <= 0) return;
    const target = event.target instanceof Element ? event.target.closest(TARGETS) : null;
    if (!target || target.matches(':disabled, [aria-disabled="true"]')) return;
    const now = performance.now();
    if (now - this.lastPlay < MIN_GAP_MS) return;
    this.lastPlay = now;
    this.play();
  };

  play() {
    const context = this.getContext();
    if (!context) return;
    // The click itself is a user gesture, so resuming is allowed here (iOS included).
    if (context.state === 'suspended') void context.resume().catch(() => {});
    if (!this.buffer) {
      void this.load();
      return;
    }
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = this.buffer;
    gain.gain.value = VOLUME;
    source.connect(gain).connect(context.destination);
    source.start();
  }
}

const singletonHost = globalThis as typeof globalThis & {
  proPosFestiveTapSound?: FestiveTapSound;
};
export const festiveTapSound = (singletonHost.proPosFestiveTapSound ??= new FestiveTapSound());

/** Turns the tap sound on while the calling POS shell shows a festive theme. */
export function useFestiveTapSound(theme: PosTheme) {
  const festive = isFestiveTheme(theme);
  useEffect(() => (festive ? festiveTapSound.claim() : undefined), [festive]);
}

export function useFestiveTapSoundEnabled() {
  return useSyncExternalStore(festiveTapSound.subscribe, festiveTapSound.getEnabled, () => true);
}
