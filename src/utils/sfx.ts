import { GameRecord, PlayByPlayEvent } from '../types';

export type SfxCue =
  | 'first_blood'
  | 'baron'
  | 'elder'
  | 'dragon_soul'
  | 'steal'
  | 'ace'
  | 'nexus_win'
  | 'nexus_loss'
  | 'game5'
  | 'trophy'
  | 'notice'
  | 'toggle_on';

const SFX_KEY = 'lolsim_sfx_v1';
const CUE_COOLDOWN_MS = 220;
const NO_COOLDOWN = new Set<SfxCue>(['toggle_on', 'game5', 'trophy']);

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
const lastPlayedAt = new Map<SfxCue, number>();

export function isSfxEnabled(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(SFX_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSfxEnabled(on: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SFX_KEY, on ? '1' : '0');
    }
  } catch {
    // Ignore storage errors
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
    const comp = audioCtx.createDynamicsCompressor();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.25;
    masterGain.connect(comp);
    comp.connect(audioCtx.destination);
  }
  return audioCtx;
}

export function unlockAudio(): void {
  if (!isSfxEnabled()) return;
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
  } catch {
    // Never throw in restricted environments
  }
}

export function suspendAudio(): void {
  try {
    if (audioCtx && audioCtx.state === 'running') {
      void audioCtx.suspend().catch(() => undefined);
    }
  } catch {
    // Ignore
  }
}

function tone(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  start: number,
  dur: number,
  type: OscillatorType = 'triangle',
  gainPeak = 0.4,
  endFreq?: number
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + dur);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(gainPeak, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

/** Synthesize crisp procedural WebAudio cues (0 KB audio assets, 100% offline). */
export function playSfx(cue: SfxCue): void {
  if (!isSfxEnabled()) return;
  const nowMs = Date.now();
  if (!NO_COOLDOWN.has(cue)) {
    const prev = lastPlayedAt.get(cue) ?? 0;
    if (nowMs - prev < CUE_COOLDOWN_MS) return;
  }
  try {
    const ctx = getAudioContext();
    if (!ctx || !masterGain || ctx.state !== 'running') return;
    lastPlayedAt.set(cue, nowMs);
    const t = ctx.currentTime;

    switch (cue) {
      case 'toggle_on':
        tone(ctx, masterGain, 523.25, t, 0.08, 'sine', 0.35);
        tone(ctx, masterGain, 783.99, t + 0.07, 0.14, 'sine', 0.35);
        break;
      case 'notice':
        tone(ctx, masterGain, 659.25, t, 0.08, 'sine', 0.18);
        break;
      case 'first_blood':
        tone(ctx, masterGain, 440, t, 0.11, 'sawtooth', 0.25, 220);
        tone(ctx, masterGain, 659.25, t + 0.09, 0.2, 'triangle', 0.35);
        break;
      case 'baron':
        tone(ctx, masterGain, 110, t, 0.35, 'sawtooth', 0.3, 82.4);
        tone(ctx, masterGain, 164.8, t + 0.12, 0.35, 'triangle', 0.32);
        tone(ctx, masterGain, 220, t + 0.24, 0.42, 'triangle', 0.28);
        break;
      case 'elder':
        tone(ctx, masterGain, 98, t, 0.42, 'sawtooth', 0.34, 73.4);
        tone(ctx, masterGain, 196, t + 0.1, 0.38, 'sawtooth', 0.26);
        tone(ctx, masterGain, 293.66, t + 0.22, 0.48, 'triangle', 0.34);
        break;
      case 'dragon_soul':
        [392, 493.88, 587.33, 783.99].forEach((f, i) =>
          tone(ctx, masterGain!, f, t + i * 0.07, 0.32, 'triangle', 0.28)
        );
        break;
      case 'steal':
        tone(ctx, masterGain, 880, t, 0.09, 'square', 0.22, 440);
        tone(ctx, masterGain, 1046.5, t + 0.08, 0.16, 'sawtooth', 0.28);
        tone(ctx, masterGain, 1318.5, t + 0.18, 0.28, 'triangle', 0.32);
        break;
      case 'ace':
        [261.63, 329.63, 392, 523.25].forEach((f, i) =>
          tone(ctx, masterGain!, f, t + i * 0.06, 0.28, 'sawtooth', 0.2)
        );
        break;
      case 'nexus_win':
        [261.63, 329.63, 392, 523.25, 659.25].forEach((f, i) =>
          tone(ctx, masterGain!, f, t + i * 0.09, 0.45, 'triangle', 0.3)
        );
        break;
      case 'nexus_loss':
        [329.63, 293.66, 261.63, 196].forEach((f, i) =>
          tone(ctx, masterGain!, f, t + i * 0.12, 0.42, 'sine', 0.26)
        );
        break;
      case 'game5': {
        // Original ~2.2s 138 BPM synth-arpeggio "Game 5 Anthem" riff
        const beat = 60 / 138 / 2;
        const notes = [293.66, 349.23, 440, 587.33, 440, 523.25, 440, 349.23, 293.66, 440, 587.33, 698.46, 587.33, 523.25, 440, 587.33];
        notes.forEach((f, i) => {
          tone(ctx, masterGain!, f, t + i * beat, beat * 0.9, i % 2 === 0 ? 'sawtooth' : 'triangle', 0.22);
        });
        tone(ctx, masterGain, 146.83, t, notes.length * beat, 'triangle', 0.26);
        break;
      }
      case 'trophy':
        [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          tone(ctx, masterGain!, f, t + i * 0.11, 0.6, 'triangle', 0.32)
        );
        tone(ctx, masterGain, 523.25, t + 0.44, 0.85, 'sine', 0.24);
        break;
    }
  } catch {
    // Never throw from WebAudio playback
  }
}

/** Pure mapping from a play-by-play event to an SFX cue (or null for routine chatter). */
export function cueForEvent(
  ev: PlayByPlayEvent,
  game: GameRecord,
  userTid: number
): SfxCue | null {
  if (ev.type === 'first_blood') return 'first_blood';
  if (ev.type === 'baron') return /steals it/i.test(ev.text) ? 'steal' : 'baron';
  if (ev.type === 'dragon') {
    if (/steals it/i.test(ev.text)) return 'steal';
    if (/ELDER DRAGON/i.test(ev.text)) return 'elder';
    if (/DRAGON SOUL/i.test(ev.text)) return 'dragon_soul';
    return null;
  }
  if (ev.type === 'teamfight' && ev.text.startsWith('ACE!')) return 'ace';
  if (ev.type === 'nexus') {
    const involved = game.blue.tid === userTid || game.red.tid === userTid;
    return involved ? (game.winnerTid === userTid ? 'nexus_win' : 'nexus_loss') : 'nexus_win';
  }
  return null;
}
