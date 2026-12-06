/**
 * 极简治愈阿勒泰声音景（100% 纯 Web Audio API，零外部音频依赖，离线壁纸友好）
 * - 草原风声粉红噪波 + 呼吸滤波器
 * - 远处轻柔羊鸣（支持成年羊与小羊羔音色区分）
 * - 禅意番茄钟清越铜风铃 / 牧铃和弦
 * - 外部音量接口（适配 Wallpaper Engine / Lively Wallpaper 侧边栏滑块）
 */
(function (global) {
  'use strict';

  const ALTAI = (global.ALTAI = global.ALTAI || {});

  class MeadowAudio {
    constructor() {
      this.ctx = null;
      this.enabled = false;
      this.masterGain = null;
      this.volume = 0.85;
      this.windSrc = null;
      this.windLfo = null;
      this.windGain = null;
      this.bleatTimer = null;
    }

    _ensure() {
      if (!this.ctx) {
        const AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.volume;
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, Number(v)));
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.08);
      }
    }

    setEnabled(flag) {
      const target = Boolean(flag);
      if (target === this.enabled) return this.enabled;
      return this.toggle();
    }

    toggle() {
      this.enabled = !this.enabled;
      if (this.enabled) {
        const ctx = this._ensure();
        if (ctx) this._start(ctx);
      } else {
        this._stop();
      }
      return this.enabled;
    }

    _start(ctx) {
      if (this.windSrc) return;
      const buf = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < data.length; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.028;
        b1 = 0.985 * b1 + w * 0.030;
        b2 = 0.950 * b2 + w * 0.045;
        data[i] = (b0 + b1 + b2 + w * 0.015) * 1.35;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 310;
      filter.Q.value = 0.85;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.095, ctx.currentTime + 1.5);

      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      lfo.frequency.value = 0.11;
      lfoG.gain.value = 155;
      lfo.connect(lfoG);
      lfoG.connect(filter.frequency);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start();
      lfo.start();
      this.windSrc = src;
      this.windLfo = lfo;
      this.windGain = gain;

      this.bleatTimer = setInterval(() => {
        if (this.enabled && Math.random() < 0.30) this.playSoftBleat(Math.random() < 0.25);
      }, 10500);
    }

    _stop() {
      if (this.bleatTimer) { clearInterval(this.bleatTimer); this.bleatTimer = null; }
      if (this.windSrc) {
        try { this.windSrc.stop(); } catch (e) {}
        try { this.windLfo.stop(); } catch (e) {}
      }
      this.windSrc = null;
      this.windLfo = null;
      this.windGain = null;
    }

    playSoftBleat(isLamb) {
      if (!this.enabled) return;
      const ctx = this._ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const f = isLamb ? (470 + Math.random() * 110) : (305 + Math.random() * 95);
      const dur = isLamb ? (0.34 + Math.random() * 0.14) : (0.48 + Math.random() * 0.18);

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.94, now);
      osc.frequency.linearRampToValueAtTime(f * 1.05, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(f * 0.86, now + dur);

      const vib = ctx.createOscillator();
      const vibG = ctx.createGain();
      vib.frequency.value = isLamb ? 16.0 : 13.0;
      vibG.gain.value = isLamb ? 20 : 15;
      vib.connect(vibG);
      vibG.connect(osc.frequency);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f * 2.4;
      bp.Q.value = 3.2;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(isLamb ? 0.048 : 0.055, now + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      vib.start(now);
      osc.stop(now + dur + 0.05);
      vib.stop(now + dur + 0.05);
    }

    /**
     * 禅意铜风铃 / 牧铃和弦：用于番茄钟专注完成或歇息结束
     * 即使未开风声，只要用户主动开启番茄钟也能在结束时温润轻响一声
     */
    playChime(kind) {
      const ctx = this._ensure();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = kind === 'focus_done'
        ? [587.33, 880.0, 1174.66, 1479.98] // D5 - A5 - D6 - F#6 清越草原风铃
        : kind === 'break_done'
          ? [440.0, 659.25]                 // A4 - E5 温和回神钟声
          : [523.25];                       // C5 极轻启动音

      notes.forEach((freq, idx) => {
        const start = now + idx * 0.16;
        const dur = kind === 'click' ? 0.45 : 2.6;

        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        const overtone = ctx.createOscillator();
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(freq * 2.756, start); // 铜铃泛音比

        const g = ctx.createGain();
        const peak = kind === 'click' ? 0.04 : 0.095 / (1 + idx * 0.25);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(peak, start + 0.018);
        g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

        const gOver = ctx.createGain();
        gOver.gain.setValueAtTime(0.0001, start);
        gOver.gain.linearRampToValueAtTime(peak * 0.24, start + 0.012);
        gOver.gain.exponentialRampToValueAtTime(0.0001, start + dur * 0.45);

        osc.connect(g);
        overtone.connect(gOver);
        g.connect(this.masterGain);
        gOver.connect(this.masterGain);

        osc.start(start);
        overtone.start(start);
        osc.stop(start + dur + 0.06);
        overtone.stop(start + dur * 0.5);
      });
    }
  }

  ALTAI.audio = new MeadowAudio();
})(window);
