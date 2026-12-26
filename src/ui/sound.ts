/** Wind, made from filtered noise. Louder and lower as the cold deepens. */
export class Wind {
  private ctx: AudioContext | null = null; private gain!: GainNode; private filter!: BiquadFilterNode; private level = 0;
  on = false;
  toggle(): boolean {
    this.on = !this.on;
    if (this.on && !this.ctx) {
      try {
        const c = (this.ctx = new AudioContext()), len = c.sampleRate * 4, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
        let b = 0; for (let i = 0; i < len; i++) { b = b * 0.985 + (Math.random() * 2 - 1) * 0.12; d[i] = b; }
        const s = c.createBufferSource(); s.buffer = buf; s.loop = true;
        this.filter = c.createBiquadFilter(); this.filter.type = 'bandpass'; this.filter.Q.value = 0.8;
        const lfo = c.createOscillator(), depth = c.createGain(); lfo.frequency.value = 0.11; depth.gain.value = 130; lfo.connect(depth).connect(this.filter.frequency); lfo.start();
        this.gain = c.createGain(); this.gain.gain.value = 0; s.connect(this.filter).connect(this.gain).connect(c.destination); s.start();
      } catch { this.on = false; }
    }
    void this.ctx?.resume(); this.set(this.level); return this.on;
  }
  set(level: number): void {
    this.level = level; if (!this.ctx) return; const t = this.ctx.currentTime;
    this.gain.gain.setTargetAtTime(this.on ? 0.12 + level * 0.5 : 0, t, 0.6); this.filter.frequency.setTargetAtTime(520 - level * 200, t, 0.8);
  }
}
