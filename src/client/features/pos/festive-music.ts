import { useEffect, useSyncExternalStore } from 'react';
import type { PosTheme } from '@contracts/pos-theme';
import { POS_SOUND_CUE_EVENT } from '@client/lib/sound';

/*
 * Soft background music for festive POS themes.
 * - One shared player for the whole app, so moving between POS pages does not restart the track.
 * - Volume goes through a Web Audio gain node: iOS Safari ignores HTMLMediaElement.volume.
 * - Starts on the first tap (browsers block autoplay), pauses while the tab is hidden, and dips
 *   whenever an order / payment alert plays so alerts are never covered.
 * - Each device can switch it off; the choice is kept in localStorage.
 */

const TRACKS: Partial<Record<PosTheme, string>> = {
  christmas: '/sounds/festive/christmas.m4a',
  christmas_lite: '/sounds/festive/christmas.m4a',
};

const STORAGE_KEY = 'pos-festive-music';
const VOLUME = 0.12;
const DUCKED_VOLUME = 0.02;
const DUCK_MS = 4_000;

export function festiveTrackFor(theme: PosTheme): string | null {
  return TRACKS[theme] ?? null;
}

class FestiveMusicPlayer {
  private audio: HTMLAudioElement | null = null;
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private track: string | null = null;
  private claims = 0;
  private enabled = true;
  private unlocked = false;
  private duckTimer = 0;
  private pauseTimer = 0;
  private listeners = new Set<() => void>();
  private started = false;

  constructor() {
    if (typeof window === 'undefined') return;
    try {
      this.enabled = window.localStorage.getItem(STORAGE_KEY) !== 'off';
    } catch {
      this.enabled = true;
    }
  }

  private init() {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;
    const onGesture = () => {
      this.unlocked = true;
      this.sync();
      if (this.audio && !this.audio.paused) {
        window.removeEventListener('pointerdown', onGesture, true);
        window.removeEventListener('keydown', onGesture, true);
      }
    };
    window.addEventListener('pointerdown', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
    document.addEventListener('visibilitychange', () => this.sync());
    window.addEventListener(POS_SOUND_CUE_EVENT, () => this.duck());
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getEnabled = () => this.enabled;

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    try {
      window.localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
    } catch {
      // Private mode: keep the choice for this session only.
    }
    // The toggle itself is a user gesture, so playback may start right away.
    if (enabled) this.unlocked = true;
    this.listeners.forEach((listener) => listener());
    this.sync();
  }

  claim(track: string | null) {
    this.init();
    this.claims += 1;
    this.track = track;
    window.clearTimeout(this.pauseTimer);
    this.sync();
    return () => {
      this.claims -= 1;
      // Let the next POS screen take over before stopping (route changes remount the shell).
      window.setTimeout(() => {
        if (this.claims <= 0) {
          this.track = null;
          this.sync();
        }
      }, 400);
    };
  }

  private ensureGraph() {
    if (!this.audio) {
      const audio = new Audio();
      audio.loop = true;
      audio.preload = 'none';
      audio.setAttribute('playsinline', '');
      this.audio = audio;
    }
    if (!this.context && typeof AudioContext !== 'undefined') {
      try {
        const context = new AudioContext();
        const gain = context.createGain();
        gain.gain.value = 0;
        context.createMediaElementSource(this.audio).connect(gain);
        gain.connect(context.destination);
        this.context = context;
        this.gain = gain;
      } catch {
        this.context = null;
        this.gain = null;
      }
    }
    return this.audio;
  }

  private rampTo(volume: number, seconds: number) {
    if (this.gain && this.context) {
      const now = this.context.currentTime;
      this.gain.gain.cancelScheduledValues(now);
      this.gain.gain.setValueAtTime(this.gain.gain.value, now);
      this.gain.gain.linearRampToValueAtTime(volume, now + seconds);
    } else if (this.audio) {
      this.audio.volume = volume;
    }
  }

  private sync() {
    const shouldPlay =
      this.enabled &&
      this.unlocked &&
      this.track !== null &&
      document.visibilityState === 'visible';
    if (!shouldPlay) {
      if (this.audio && !this.audio.paused) {
        this.rampTo(0, 0.5);
        window.clearTimeout(this.pauseTimer);
        this.pauseTimer = window.setTimeout(() => this.audio?.pause(), 550);
      }
      return;
    }
    window.clearTimeout(this.pauseTimer);
    const audio = this.ensureGraph();
    const src = new URL(this.track!, window.location.origin).href;
    if (audio.src !== src) audio.src = src;
    void this.context?.resume().catch(() => {});
    if (audio.paused) {
      if (!this.gain) audio.volume = 0;
      void audio
        .play()
        .then(() => this.rampTo(VOLUME, 2.5))
        .catch(() => {
          // Still locked by the browser: the next tap retries.
        });
    } else {
      this.rampTo(VOLUME, 0.6);
    }
  }

  private duck() {
    if (!this.audio || this.audio.paused) return;
    this.rampTo(DUCKED_VOLUME, 0.25);
    window.clearTimeout(this.duckTimer);
    this.duckTimer = window.setTimeout(() => {
      if (this.audio && !this.audio.paused) this.rampTo(VOLUME, 1.8);
    }, DUCK_MS);
  }
}

const singletonHost = globalThis as typeof globalThis & {
  proPosFestiveMusic?: FestiveMusicPlayer;
};
export const festiveMusic = (singletonHost.proPosFestiveMusic ??= new FestiveMusicPlayer());

/** Plays the theme's music (if any) while the calling POS shell is mounted. */
export function useFestiveMusic(theme: PosTheme) {
  const track = festiveTrackFor(theme);
  useEffect(() => festiveMusic.claim(track), [track]);
}

export function useFestiveMusicEnabled() {
  return useSyncExternalStore(festiveMusic.subscribe, festiveMusic.getEnabled, () => true);
}
