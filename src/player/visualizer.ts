import { api } from "../services/api";
import type { VisualizerMode } from "../types";
import { capriEngine } from "./capriVisualizer";

export type CanvasRendererKind = "default" | "capri";

export class NeonVisualizer {
  private canvases = new Map<HTMLCanvasElement, CanvasRendererKind>();
  private bands: number[] = new Array(48).fill(0);
  private peaks: number[] = new Array(48).fill(0);
  private rafId: number | null = null;
  private pollTimer: number | null = null;
  private lastRafTs = performance.now();
  private isPlaying = false;
  private isYoutubeActive = false;
  private mode: VisualizerMode = "dual";
  private sensitivity = 1.25;
  private phase = 0;

  registerCanvas(canvas: HTMLCanvasElement, kind: CanvasRendererKind = "default"): void {
    this.canvases.set(canvas, kind);
    this.ensureRunning();
  }

  unregisterCanvas(canvas: HTMLCanvasElement): void {
    this.canvases.delete(canvas);
  }

  pruneDetachedCanvases(): void {
    for (const c of this.canvases.keys()) {
      if (!document.body.contains(c)) {
        this.canvases.delete(c);
      }
    }
  }

  setPlaying(playing: boolean): void {
    this.isPlaying = playing;
  }

  setYoutubeActive(active: boolean): void {
    this.isYoutubeActive = active;
  }

  setConfig(mode: VisualizerMode, sensitivity: number): void {
    this.mode = mode;
    this.sensitivity = sensitivity;
  }

  private ensureRunning(): void {
    if (this.pollTimer === null) {
      this.pollTimer = window.setInterval(async () => {
        this.pruneDetachedCanvases();
        if (this.canvases.size === 0) return;
        const shouldSample = this.isPlaying || this.isYoutubeActive;
        if (!shouldSample) {
          for (let i = 0; i < this.bands.length; i++) {
            this.bands[i] *= 0.82;
            this.peaks[i] = Math.max(0, this.peaks[i] - 0.02);
          }
          return;
        }
        try {
          const live = await api.getAudioSpectrum(this.isYoutubeActive && !this.isPlaying);
          if (live && live.length === this.bands.length) {
            for (let i = 0; i < live.length; i++) {
              const target = Math.min(1, live[i] * this.sensitivity);
              this.bands[i] = this.bands[i] * 0.25 + target * 0.75;
              if (this.bands[i] > this.peaks[i]) {
                this.peaks[i] = this.bands[i];
              } else {
                this.peaks[i] = Math.max(0, this.peaks[i] - 0.022);
              }
            }
          }
        } catch {
          // Ignore transient IPC error during shutdown
        }
      }, 28);
    }

    if (this.rafId === null) {
      this.lastRafTs = performance.now();
      const renderLoop = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastRafTs) / 1000));
        this.lastRafTs = now;
        this.phase += 0.045;
        capriEngine.step(this.bands, dt, this.isPlaying || this.isYoutubeActive);
        this.drawAll();
        this.rafId = window.requestAnimationFrame(renderLoop);
      };
      this.rafId = window.requestAnimationFrame(renderLoop);
    }
  }

  private drawAll(): void {
    for (const [canvas, kind] of this.canvases.entries()) {
      if (!document.body.contains(canvas)) {
        this.canvases.delete(canvas);
        continue;
      }
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) continue;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.floor(rect.width * dpr);
      const targetH = Math.floor(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) continue;

      ctx.save();
      ctx.scale(dpr, dpr);
      if (kind === "capri" || this.mode === "capri") {
        capriEngine.render(ctx, rect.width, rect.height, kind === "capri");
      } else {
        this.drawFrame(ctx, rect.width, rect.height);
      }
      ctx.restore();
    }
  }

  private drawFrame(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    // Background with subtle HUD grid
    ctx.fillStyle = "#06070B";
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(0, 240, 255, 0.08)";
    ctx.lineWidth = 1;
    for (let y = h * 0.25; y < h; y += h * 0.25) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const count = this.bands.length;
    const bassEnergy = (this.bands[0] + this.bands[1] + this.bands[2] + this.bands[3]) / 4;

    // Ambient bass pulse glow
    if (bassEnergy > 0.05) {
      const grad = ctx.createRadialGradient(w / 2, h, 8, w / 2, h, w * 0.65);
      grad.addColorStop(0, `rgba(255, 0, 92, ${Math.min(0.28, bassEnergy * 0.35)})`);
      grad.addColorStop(0.5, `rgba(0, 240, 255, ${Math.min(0.14, bassEnergy * 0.2)})`);
      grad.addColorStop(1, "rgba(8, 9, 13, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // Frequency Bars
    if (this.mode === "bars" || this.mode === "dual") {
      const gap = 2;
      const barW = Math.max(2, (w - gap * (count + 1)) / count);
      const active = this.isPlaying || this.isYoutubeActive;
      for (let i = 0; i < count; i++) {
        const idle = active ? 0.02 : 0.04 + 0.025 * Math.sin(this.phase + i * 0.26);
        const val = Math.max(idle, this.bands[i]);
        const barH = Math.max(3, val * (h - 14));
        const x = gap + i * (barW + gap);
        const y = h - barH;

        const barGrad = ctx.createLinearGradient(0, h, 0, y);
        barGrad.addColorStop(0, "#00F0FF");
        barGrad.addColorStop(0.58, "#FCEE0A");
        barGrad.addColorStop(1, "#FF005C");

        ctx.fillStyle = barGrad;
        ctx.fillRect(x, y, barW, barH);

        // Peak cap
        const peakY = h - Math.max(val, this.peaks[i]) * (h - 14) - 3;
        ctx.fillStyle = "#FCEE0A";
        ctx.fillRect(x, Math.max(2, peakY), barW, 2);
      }
    }

    // Digital Neon Waveform Overlay
    if (this.mode === "wave" || this.mode === "dual") {
      ctx.beginPath();
      ctx.lineWidth = this.mode === "wave" ? 2.4 : 1.7;
      ctx.strokeStyle = this.mode === "wave" ? "#00F0FF" : "rgba(0, 240, 255, 0.85)";
      ctx.shadowColor = "#00F0FF";
      ctx.shadowBlur = 10;

      const midY = this.mode === "wave" ? h * 0.5 : h * 0.36;
      const ampScale = this.mode === "wave" ? h * 0.42 : h * 0.24;

      const active = this.isPlaying || this.isYoutubeActive;
      for (let i = 0; i < count; i++) {
        const x = (i / (count - 1)) * w;
        const energy = active
          ? this.bands[i]
          : 0.06 + 0.04 * Math.sin(this.phase * 1.1 + i * 0.3);
        const sign = Math.sin(this.phase * 2.1 + i * 0.45);
        const y = midY + sign * energy * ampScale;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }
}

export const neonVisualizer = new NeonVisualizer();
