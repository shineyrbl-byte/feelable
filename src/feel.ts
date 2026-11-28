// "Feel it now": sound and vibration that follow your finger across the tactile map.
// Pitch rises with height (two octaves from background to nearest), edges click, and on phones
// that support it the device buzzes when you step up or down a level or cross an outline.

export class Feeler {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private lastLevel = -1;
  private lastEdge = false;
  private lastBuzz = 0;
  sound = true;
  vibrate = true;

  readonly canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator;

  /** Must be called from a user gesture (browsers block audio until then). */
  start() {
    if (!this.sound) return;
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
    }
    void this.ctx.resume();
    if (this.osc) return;
    this.osc = this.ctx.createOscillator();
    this.gain = this.ctx.createGain();
    this.osc.type = 'triangle';
    this.gain.gain.value = 0;
    this.osc.connect(this.gain).connect(this.ctx.destination);
    this.osc.start();
  }

  stop() {
    if (this.gain && this.ctx) this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    this.lastLevel = -1;
    this.lastEdge = false;
  }

  /** level 0..levels, edge = on an outline */
  touch(level: number, levels: number, edge: boolean) {
    const now = performance.now();
    if (this.sound && this.ctx && this.osc && this.gain) {
      const f = level === 0 ? 110 : 196 * 2 ** ((2 * level) / levels);
      this.osc.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.015);
      this.gain.gain.setTargetAtTime(level === 0 ? 0.03 : 0.12, this.ctx.currentTime, 0.02);
      if (edge && !this.lastEdge) this.click();
    }
    if (this.vibrate && this.canVibrate && now - this.lastBuzz > 70) {
      if (edge && !this.lastEdge) { navigator.vibrate(35); this.lastBuzz = now; }
      else if (level !== this.lastLevel && this.lastLevel >= 0) { navigator.vibrate(8 + level * 10); this.lastBuzz = now; }
    }
    this.lastLevel = level;
    this.lastEdge = edge;
  }

  private click() {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 0.025);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    const src = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    g.gain.value = 0.5;
    src.buffer = buf;
    src.connect(g).connect(this.ctx.destination);
    src.start();
  }
}

let lastSpoken = '';
let lastSpokenAt = 0;
export function speak(text: string, force = false) {
  if (!('speechSynthesis' in window)) return;
  const now = performance.now();
  if (!force && (text === lastSpoken || now - lastSpokenAt < 350)) return;
  lastSpoken = text;
  lastSpokenAt = now;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.1;
  speechSynthesis.speak(u);
}
