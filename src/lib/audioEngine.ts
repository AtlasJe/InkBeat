export type HitFeedbackSound = 'perfect' | 'good' | 'miss' | 'tick';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gainNode: GainNode | null = null;

  private isPlayingState = false;
  private startCtxTime = 0;
  private pauseOffset = 0;
  private playbackRate = 1;
  private onEndedCallback: (() => void) | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = 0.9;
      this.gainNode.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  async loadArrayBuffer(arrayBuffer: ArrayBuffer): Promise<{ duration: number; peaks: number[] }> {
    const ctx = this.ensureContext();
    this.stop();
    // Copy buffer because decodeAudioData detaches the passed ArrayBuffer
    const copy = arrayBuffer.slice(0);
    const decoded = await ctx.decodeAudioData(copy);
    this.buffer = decoded;
    this.pauseOffset = 0;
    const peaks = extractWaveformPeaks(decoded, 900);
    return {
      duration: decoded.duration,
      peaks,
    };
  }

  getDuration(): number {
    return this.buffer?.duration ?? 0;
  }

  isPlaying(): boolean {
    return this.isPlayingState;
  }

  getPlaybackRate(): number {
    return this.playbackRate;
  }

  setOnEnded(cb: (() => void) | null): void {
    this.onEndedCallback = cb;
  }

  play(offsetSeconds?: number, rate = 1): void {
    if (!this.buffer) return;
    const ctx = this.ensureContext();
    this.stopSourceOnly();

    const clampedOffset = Math.max(
      0,
      Math.min(this.buffer.duration - 0.01, offsetSeconds ?? this.pauseOffset)
    );

    const source = ctx.createBufferSource();
    source.buffer = this.buffer;
    source.playbackRate.value = rate;
    source.connect(this.gainNode!);

    this.playbackRate = rate;
    this.pauseOffset = clampedOffset;
    this.startCtxTime = ctx.currentTime;
    this.isPlayingState = true;

    source.onended = () => {
      if (this.source === source && this.isPlayingState) {
        this.isPlayingState = false;
        this.pauseOffset = this.buffer?.duration ?? 0;
        this.source = null;
        this.onEndedCallback?.();
      }
    };

    this.source = source;
    source.start(0, clampedOffset);
  }

  pause(): number {
    if (!this.isPlayingState) return this.pauseOffset;
    const current = this.getCurrentTime();
    this.stopSourceOnly();
    this.pauseOffset = current;
    this.isPlayingState = false;
    return current;
  }

  stop(): void {
    this.stopSourceOnly();
    this.isPlayingState = false;
    this.pauseOffset = 0;
  }

  seek(seconds: number): void {
    const duration = this.getDuration();
    const clamped = Math.max(0, Math.min(duration, seconds));
    if (this.isPlayingState) {
      this.play(clamped, this.playbackRate);
    } else {
      this.pauseOffset = clamped;
    }
  }

  getCurrentTime(): number {
    if (!this.buffer) return 0;
    if (!this.isPlayingState || !this.ctx) {
      return this.pauseOffset;
    }
    const elapsed = (this.ctx.currentTime - this.startCtxTime) * this.playbackRate;
    return Math.min(this.buffer.duration, Math.max(0, this.pauseOffset + elapsed));
  }

  playSfx(type: HitFeedbackSound): void {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (type === 'perfect') {
      // Crisp dual-harmonic bell tap
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.05);
      gain.gain.setValueAtTime(0.13, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.11);

      const harm = ctx.createOscillator();
      const harmGain = ctx.createGain();
      harm.type = 'triangle';
      harm.frequency.setValueAtTime(1760, now);
      harmGain.gain.setValueAtTime(0.045, now);
      harmGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      harm.connect(harmGain);
      harmGain.connect(ctx.destination);
      harm.start(now);
      harm.stop(now + 0.07);
    } else if (type === 'good') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(480, now + 0.045);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (type === 'tick') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1040, now);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.038);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.12);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    }
  }

  playMetronomeClick(accent: boolean): void {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1320 : 920, now);
    osc.frequency.exponentialRampToValueAtTime(accent ? 880 : 620, now + 0.025);
    gain.gain.setValueAtTime(accent ? 0.095 : 0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.buffer = null;
  }

  private stopSourceOnly(): void {
    if (this.source) {
      const src = this.source;
      this.source = null;
      src.onended = null;
      try {
        src.stop();
      } catch {
        // Ignore already stopped source
      }
      src.disconnect();
    }
  }
}

export function extractWaveformPeaks(buffer: AudioBuffer, bucketCount: number): number[] {
  const channel = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(channel.length / bucketCount));
  const peaks: number[] = new Array(bucketCount).fill(0);

  let maxPeak = 0.001;
  for (let i = 0; i < bucketCount; i++) {
    const start = i * step;
    const end = Math.min(channel.length, start + step);
    let peak = 0;
    for (let j = start; j < end; j += Math.max(1, Math.floor(step / 32))) {
      const v = Math.abs(channel[j]);
      if (v > peak) peak = v;
    }
    peaks[i] = peak;
    if (peak > maxPeak) maxPeak = peak;
  }

  return peaks.map((p) => p / maxPeak);
}
