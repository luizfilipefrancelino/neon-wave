export type CapriVizStyle = "radial" | "scope" | "spectrum";

export interface CapriConfig {
  style: CapriVizStyle;
  bars: number;       // 32..140
  particles: number;  // 0..220
  glow: number;       // 0..26
  speed: number;      // 0.2..2.5
  mirror: boolean;
  grid: boolean;
  sensitivity: number;
}

export interface CapriTelemetry {
  levelPct: number;
  bassPct: number;
  midPct: number;
  treblePct: number;
  fps: number;
}

interface Particle {
  on: boolean;
  a: number;
  nr: number;
  vnr: number;
  va: number;
  life: number;
  max: number;
  sz: number;
  c: "p" | "s" | "a";
}

interface Shockwave {
  nr: number;
  vnr: number;
  life: number;
}

const TAU = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return [252, 238, 10];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgba(rgb: [number, number, number], a: number): string {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a.toFixed(3)})`;
}

function mixRgb(a: [number, number, number], b: [number, number, number], t: number): string {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

export class CapriVisualizerEngine {
  config: CapriConfig = {
    style: "radial",
    bars: 88,
    particles: 90,
    glow: 14,
    speed: 1.0,
    mirror: true,
    grid: true,
    sensitivity: 1.25,
  };

  private smFull = new Float32Array(160);
  private smSpec = new Float32Array(160);
  private capN = new Float32Array(160);
  private waveBuf = new Float32Array(256);
  private parts: Particle[] = [];
  private shocks: Shockwave[] = [];
  private pCount = 0;
  private spawnAcc = 0;
  private rotA = 0;
  private level = 0;
  private bandsSm: [number, number, number] = [0, 0, 0];
  private eAvg = 0;
  private lastBeat = -9;
  private coreFlash = 0;
  private time = 0;
  private frames = 0;
  private fps = 60;
  private lastFpsTs = performance.now();

  private readThemePalette(): {
    p: [number, number, number];
    s: [number, number, number];
    a: [number, number, number];
  } {
    const cs = getComputedStyle(document.body);
    const pHex = cs.getPropertyValue("--accent-primary").trim() || "#FCEE0A";
    const sHex = cs.getPropertyValue("--neon-cyan").trim() || "#00F0FF";
    const aHex = cs.getPropertyValue("--neon-magenta").trim() || "#FF005C";
    return {
      p: hexToRgb(pHex),
      s: hexToRgb(sHex),
      a: hexToRgb(aHex),
    };
  }

  private spawn(n: number, burst: boolean): void {
    for (let k = 0; k < n; k++) {
      if (this.pCount >= this.config.particles) return;
      let p = this.parts.find((q) => !q.on);
      if (!p) {
        if (this.parts.length >= 260) return;
        p = { on: false, a: 0, nr: 0, vnr: 0, va: 0, life: 0, max: 1, sz: 0.01, c: "p" };
        this.parts.push(p);
      }
      p.on = true;
      p.a = Math.random() * TAU;
      p.nr = 0.44 + Math.random() * 0.08;
      p.vnr = burst ? 0.55 + Math.random() * 1.1 : 0.2 + Math.random() * 0.5;
      p.va = (Math.random() - 0.5) * 1.2;
      p.max = p.life = 0.8 + Math.random() * 1.5;
      p.sz = 0.008 + Math.random() * 0.012;
      const r = Math.random();
      p.c = r < 0.5 ? "p" : r < 0.85 ? "s" : "a";
      this.pCount++;
    }
  }

  step(bands: number[], dt: number, active: boolean): void {
    this.time += dt;
    const nBands = bands.length || 48;
    const sens = this.config.sensitivity;

    // Bass / Mid / Treble from the 48 log-spaced Rust FFT bands
    let bSum = 0, mSum = 0, tSum = 0;
    const bEnd = Math.floor(nBands * 0.22);
    const mEnd = Math.floor(nBands * 0.62);
    for (let i = 0; i < nBands; i++) {
      const v = clamp(bands[i] * sens, 0, 1);
      if (i < bEnd) bSum += v;
      else if (i < mEnd) mSum += v;
      else tSum += v;
    }
    const rawBass = bEnd > 0 ? bSum / bEnd : 0;
    const rawMid = mEnd > bEnd ? mSum / (mEnd - bEnd) : 0;
    const rawTreble = nBands > mEnd ? tSum / (nBands - mEnd) : 0;

    const kBand = 1 - Math.exp(-dt * 14);
    this.bandsSm[0] += (rawBass - this.bandsSm[0]) * kBand;
    this.bandsSm[1] += (rawMid - this.bandsSm[1]) * kBand;
    this.bandsSm[2] += (rawTreble - this.bandsSm[2]) * kBand;

    const rawLevel = clamp(rawBass * 0.48 + rawMid * 0.36 + rawTreble * 0.16, 0, 1);
    const ka = 1 - Math.exp(-dt * 22);
    const kr = 1 - Math.exp(-dt * 6);
    this.level += (rawLevel - this.level) * (rawLevel > this.level ? ka : kr);

    // Beat detection -> shockwave + particle burst + core flash
    const energy = this.bandsSm[0];
    this.eAvg += (energy - this.eAvg) * (1 - Math.exp(-dt * 2.2));
    if (active && energy > this.eAvg * 1.3 + 0.04 && energy > 0.14 && this.time - this.lastBeat > 0.28) {
      this.lastBeat = this.time;
      this.coreFlash = 1;
      if (this.shocks.length < 6) {
        this.shocks.push({ nr: 0.48, vnr: 2.3, life: 1 });
      }
      this.spawn(Math.min(22, this.config.particles), true);
    }

    // Resample 48 Rust FFT bands onto configured Capri bar count
    const k = 1 - Math.exp(-dt * 22);
    const n = clamp(this.config.bars, 24, 156);
    const half = Math.max(1, n >> 1);

    for (let i = 0; i < n; i++) {
      const m = this.config.mirror ? (i <= half ? i : n - i) : i;
      const pos = m / (this.config.mirror ? half : n);
      const srcIdx = pos * (nBands - 1);
      const i0 = Math.floor(srcIdx);
      const i1 = Math.min(nBands - 1, i0 + 1);
      const frac = srcIdx - i0;
      const interp = bands[i0] * (1 - frac) + bands[i1] * frac;
      const idle = active ? 0.015 : 0.03 + 0.02 * Math.sin(this.time * 1.8 + pos * 6);
      const v = clamp(Math.max(idle, interp * sens), 0, 1);
      this.smFull[m] += (v - this.smFull[m]) * k;

      const srcIdx2 = (i / Math.max(1, n - 1)) * (nBands - 1);
      const j0 = Math.floor(srcIdx2);
      const j1 = Math.min(nBands - 1, j0 + 1);
      const f2 = srcIdx2 - j0;
      const v2 = clamp(Math.max(idle, (bands[j0] * (1 - f2) + bands[j1] * f2) * sens), 0, 1);
      this.smSpec[i] += (v2 - this.smSpec[i]) * k;
      this.capN[i] = Math.max(this.capN[i] - dt * 0.36, this.smSpec[i]);
    }

    // Synthesize coherent audio-reactive waveform from live harmonic bands
    const t = this.time;
    const b0 = this.bandsSm[0];
    const b1 = this.bandsSm[1];
    const b2 = this.bandsSm[2];
    const idleW = active ? 0 : 0.04;
    for (let j = 0; j < this.waveBuf.length; j++) {
      const x = j / this.waveBuf.length;
      const s =
        Math.sin(x * TAU * 2 + t * 7.5) * (b0 * 0.6 + idleW) +
        Math.sin(x * TAU * 5 - t * 11.2) * (b1 * 0.35) +
        Math.sin(x * TAU * 11 + t * 17.4) * (b2 * 0.22);
      this.waveBuf[j] = clamp(s, -1, 1);
    }

    // Rotation, ambient particles & shockwaves
    this.rotA += dt * this.config.speed * (0.4 + this.level * 1.7);
    this.spawnAcc += dt * (this.config.particles / 60) * (0.25 + this.level * 2.4);
    while (this.spawnAcc > 1) {
      this.spawnAcc--;
      this.spawn(1, false);
    }

    for (const p of this.parts) {
      if (!p.on) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.on = false;
        this.pCount--;
        continue;
      }
      p.nr += p.vnr * dt * (0.6 + this.level * 1.4);
      p.a += p.va * dt;
    }

    for (let i = this.shocks.length - 1; i >= 0; i--) {
      const s = this.shocks[i];
      s.nr += s.vnr * dt;
      s.life -= dt * 1.45;
      if (s.life <= 0) this.shocks.splice(i, 1);
    }
    this.coreFlash *= Math.exp(-dt * 6);

    // FPS tracking
    this.frames++;
    const now = performance.now();
    if (now - this.lastFpsTs > 500) {
      this.fps = Math.round((this.frames * 1000) / (now - this.lastFpsTs));
      this.frames = 0;
      this.lastFpsTs = now;
    }
  }

  getTelemetry(): CapriTelemetry {
    return {
      levelPct: Math.round(this.level * 100),
      bassPct: Math.round(this.bandsSm[0] * 100),
      midPct: Math.round(this.bandsSm[1] * 100),
      treblePct: Math.round(this.bandsSm[2] * 100),
      fps: this.fps,
    };
  }

  render(g: CanvasRenderingContext2D, w: number, h: number, showWatermark = true): void {
    const pal = this.readThemePalette();
    const C = (k: "p" | "s" | "a", al: number) => rgba(pal[k], al);

    // Background + radial aura
    g.fillStyle = "#04060b";
    g.fillRect(0, 0, w, h);
    const rg = g.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.08,
      w / 2,
      h / 2,
      Math.max(w, h) * 0.72
    );
    rg.addColorStop(0, C("s", 0.09));
    rg.addColorStop(0.5, C("p", 0.035));
    rg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = rg;
    g.fillRect(0, 0, w, h);

    const style = this.config.style;
    const cx = w / 2 + (style === "radial" ? Math.sin(this.time * 0.22) * 3 : 0);
    const cy =
      style === "spectrum"
        ? h * 0.31
        : h * 0.5 + (style === "radial" ? Math.cos(this.time * 0.17) * 2.5 : 0);
    const R = Math.min(w, h) * 0.31;

    if (this.config.grid) {
      this.drawGrid(g, cx, cy, style === "radial" ? R : Math.min(w, h) * 0.21, C);
    }

    this.drawShocks(g, cx, cy, R, C);

    if (style === "radial") {
      this.drawRadial(g, cx, cy, R, pal, C);
      this.drawArcs(g, cx, cy, R, C);
      this.drawCore(g, cx, cy, R * 0.4, C, 1);
    } else if (style === "scope") {
      const r = Math.min(w, h) * 0.16;
      this.drawCore(g, cx, cy, r, C, 0.55);
      this.drawArcs(g, cx, cy, r * 1.08, C);
      this.drawScope(g, cy, w, h, C);
    } else {
      const r = Math.min(w, h) * 0.13;
      this.drawSpectrum(g, w, h, C);
      this.drawArcs(g, cx, cy, r * 1.08, C);
      this.drawCore(g, cx, cy, r, C, 1);
    }

    this.drawParticles(g, cx, cy, R, C);

    // Vignette
    const vg = g.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.35,
      w / 2,
      h / 2,
      Math.max(w, h) * 0.8
    );
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.45)");
    g.fillStyle = vg;
    g.fillRect(0, 0, w, h);

    if (showWatermark && w > 280 && h > 160) {
      g.save();
      g.font = '10px "Chakra Petch", monospace';
      g.textAlign = "right";
      g.fillStyle = C("s", 0.45);
      g.fillText(`FFT 1024 // CAPRI NEURAL CORE`, w - 14, h - 26);
      g.fillStyle = C("p", 0.4);
      g.fillText("NEON WAVE × CAPRI // NIGHT CITY", w - 14, h - 12);
      g.restore();
    }
  }

  private drawGrid(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    R: number,
    C: (k: "p" | "s" | "a", a: number) => string
  ): void {
    g.save();
    g.translate(cx, cy);
    g.rotate(this.time * 0.03);
    g.lineWidth = 1;
    g.strokeStyle = C("s", 0.07);
    for (const m of [0.5, 0.8, 1.1, 1.4]) {
      g.beginPath();
      g.arc(0, 0, R * m, 0, TAU);
      g.stroke();
    }
    g.strokeStyle = C("s", 0.05);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      g.beginPath();
      g.moveTo(Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3);
      g.lineTo(Math.cos(a) * R * 1.45, Math.sin(a) * R * 1.45);
      g.stroke();
    }
    g.restore();
  }

  private drawShocks(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    R: number,
    C: (k: "p" | "s" | "a", a: number) => string
  ): void {
    for (const s of this.shocks) {
      const r = s.nr * R;
      g.lineWidth = 2 + s.life * 3;
      g.strokeStyle = C("p", s.life * 0.5);
      g.beginPath();
      g.arc(cx, cy, r, 0, TAU);
      g.stroke();

      g.lineWidth = 1;
      g.strokeStyle = C("s", s.life * 0.4);
      g.beginPath();
      g.arc(cx, cy, r * 0.92, 0, TAU);
      g.stroke();
    }
  }

  private drawRadial(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    R: number,
    pal: { p: [number, number, number]; s: [number, number, number] },
    C: (k: "p" | "s" | "a", a: number) => string
  ): void {
    const n = clamp(this.config.bars, 24, 156);
    const half = Math.max(1, Math.floor(n / 2));
    const r0 = R * 0.78;
    const G = 10;
    const paths: Path2D[] = [];
    for (let gg = 0; gg < G; gg++) paths.push(new Path2D());

    for (let i = 0; i < n; i++) {
      const m = this.config.mirror ? (i <= half ? i : n - i) : i;
      const pos = m / (this.config.mirror ? half : n);
      const len = 2 + this.smFull[m] * R * 0.62;
      const a = (i / n) * TAU - Math.PI / 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const tc = this.config.mirror ? pos : i / n;
      const gg = Math.min(G - 1, Math.floor(tc * G));
      paths[gg].moveTo(cx + ca * r0, cy + sa * r0);
      paths[gg].lineTo(cx + ca * (r0 + len), cy + sa * (r0 + len));
      paths[gg].moveTo(cx + ca * (r0 - 4), cy + sa * (r0 - 4));
      paths[gg].lineTo(cx + ca * (r0 - 4 - len * 0.22), cy + sa * (r0 - 4 - len * 0.22));
    }

    g.save();
    g.lineCap = "round";
    g.lineWidth = clamp(((TAU * r0) / n) * 0.42, 1.5, 7);
    for (let gg = 0; gg < G; gg++) {
      const col = mixRgb(pal.p, pal.s, (gg + 0.5) / G);
      g.strokeStyle = col;
      g.shadowColor = col;
      g.shadowBlur = this.config.glow;
      g.stroke(paths[gg]);
    }
    g.restore();

    // Inner circular waveform ring
    const pts = 140;
    const wr = R * 0.6;
    const amp = R * 0.17;
    g.save();
    g.beginPath();
    for (let j = 0; j <= pts; j++) {
      const idx = Math.floor((j / pts) * (this.waveBuf.length - 1));
      const v = this.waveBuf[idx];
      const rr = Math.max(R * 0.44, wr + v * amp);
      const a = (j / pts) * TAU;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (j === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.strokeStyle = C("p", 0.25);
    g.lineWidth = 4;
    g.stroke();
    g.strokeStyle = C("s", 0.85);
    g.lineWidth = 1.5;
    g.shadowColor = C("s", 1);
    g.shadowBlur = this.config.glow * 0.6;
    g.stroke();
    g.restore();
  }

  private drawArcs(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    R: number,
    C: (k: "p" | "s" | "a", a: number) => string
  ): void {
    const r2 = R * 1.16;
    g.save();
    g.lineCap = "butt";

    const arc = (
      r: number,
      st: number,
      span: number,
      col: string,
      lw: number,
      al: number
    ) => {
      g.beginPath();
      g.arc(cx, cy, r, st, st + span);
      g.strokeStyle = col;
      g.lineWidth = lw;
      g.globalAlpha = al;
      g.shadowColor = col;
      g.shadowBlur = this.config.glow * 0.5;
      g.stroke();
      g.globalAlpha = 1;
      g.shadowBlur = 0;
    };

    arc(r2, this.rotA, 1.9, C("p", 1), 2, 0.9);
    arc(r2 * 1.07, -this.rotA * 1.6, 0.7, C("s", 1), 1.5, 0.8);
    arc(r2 * 0.93, this.rotA * 2.3, 0.4, C("a", 1), 1.5, 0.8);

    g.strokeStyle = C("s", 0.3);
    g.lineWidth = 1;
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * TAU + this.rotA * 0.2;
      const l = i % 6 ? 3 : 8;
      const r = r2 + 10;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      g.lineTo(cx + Math.cos(a) * (r + l), cy + Math.sin(a) * (r + l));
      g.stroke();
    }

    g.fillStyle = C("p", 0.95);
    for (const a of [this.rotA, this.rotA + 1.9]) {
      const x = cx + Math.cos(a) * r2;
      const y = cy + Math.sin(a) * r2;
      g.fillRect(x - 2, y - 2, 4, 4);
    }
    g.restore();
  }

  private drawCore(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    cr: number,
    C: (k: "p" | "s" | "a", a: number) => string,
    alpha: number
  ): void {
    const int = (0.7 + this.level * 0.3) * alpha;
    const r = cr * (1 + this.level * 0.22 + 0.02 * Math.sin(this.time * 2));
    g.save();
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    gr.addColorStop(0, `rgba(255,255,255,${(0.85 * int).toFixed(3)})`);
    gr.addColorStop(0.25, C("p", 0.8 * int));
    gr.addColorStop(0.7, C("p", 0.18 * int));
    gr.addColorStop(1, C("p", 0));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
    g.fill();

    g.save();
    g.translate(cx, cy);
    g.rotate(-this.time * 0.6);
    g.setLineDash([3, 7]);
    g.strokeStyle = C("p", 0.8);
    g.globalAlpha = int;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(0, 0, r * 1.12, 0, TAU);
    g.stroke();
    g.restore();

    g.fillStyle = "rgba(4,8,14,0.85)";
    g.beginPath();
    g.arc(cx, cy, r * 0.52, 0, TAU);
    g.fill();
    g.strokeStyle = C("s", 0.7 * int);
    g.lineWidth = 1;
    g.beginPath();
    g.arc(cx, cy, r * 0.52, 0, TAU);
    g.stroke();

    g.strokeStyle = C("s", 0.35 * int);
    g.beginPath();
    g.moveTo(cx - r * 0.5, cy);
    g.lineTo(cx + r * 0.5, cy);
    g.stroke();

    g.fillStyle = `rgba(255,255,255,${(0.95 * int).toFixed(3)})`;
    g.beginPath();
    g.arc(cx, cy, Math.max(1.5, r * 0.14), 0, TAU);
    g.fill();

    g.strokeStyle = C("p", 0.5 * int);
    g.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r * 1.3, cy + Math.sin(a) * r * 1.3);
      g.lineTo(cx + Math.cos(a) * (r * 1.3 + 6), cy + Math.sin(a) * (r * 1.3 + 6));
      g.stroke();
    }

    if (this.coreFlash > 0.02) {
      g.fillStyle = `rgba(255,255,255,${(this.coreFlash * 0.35).toFixed(3)})`;
      g.beginPath();
      g.arc(cx, cy, r, 0, TAU);
      g.fill();
    }
    g.restore();
  }

  private drawScope(
    g: CanvasRenderingContext2D,
    cy: number,
    w: number,
    h: number,
    C: (k: "p" | "s" | "a", a: number) => string
  ): void {
    const n = 200;
    const amp = Math.min(h * 0.24, w * 0.42);
    const x0 = w * 0.06;
    const ww = w * 0.88;
    g.save();
    g.setLineDash([2, 6]);
    g.strokeStyle = C("s", 0.18);
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x0, cy);
    g.lineTo(x0 + ww, cy);
    g.stroke();
    g.setLineDash([]);

    const path = new Path2D();
    const mir = new Path2D();
    for (let j = 0; j < n; j++) {
      const idx = Math.floor((j / (n - 1)) * (this.waveBuf.length - 1));
      const v = this.waveBuf[idx];
      const x = x0 + (ww * j) / (n - 1);
      const y = cy + v * amp;
      if (j === 0) {
        path.moveTo(x, y);
        mir.moveTo(x, cy - v * amp);
      } else {
        path.lineTo(x, y);
        mir.lineTo(x, cy - v * amp);
      }
    }

    const fillP = new Path2D(path);
    fillP.lineTo(x0 + ww, cy);
    fillP.lineTo(x0, cy);
    fillP.closePath();

    const sg = g.createLinearGradient(x0, 0, x0 + ww, 0);
    sg.addColorStop(0, C("p", 0.95));
    sg.addColorStop(1, C("s", 0.95));
    g.fillStyle = C("s", 0.06);
    g.fill(fillP);
    g.strokeStyle = C("p", 0.28);
    g.lineWidth = 1;
    g.stroke(mir);
    g.strokeStyle = sg;
    g.lineWidth = 2.2;
    g.shadowColor = C("s", 1);
    g.shadowBlur = this.config.glow;
    g.stroke(path);
    g.restore();
  }

  private drawSpectrum(
    g: CanvasRenderingContext2D,
    w: number,
    h: number,
    C: (k: "p" | "s" | "a", a: number) => string
  ): void {
    const n = clamp(this.config.bars, 24, 156);
    const bw = (w * 0.86) / n;
    const x0 = w * 0.07;
    const base = h * 0.92;
    const maxH = h * 0.42;
    const body = new Path2D();
    const capP = new Path2D();

    for (let i = 0; i < n; i++) {
      const hi = Math.max(2, this.smSpec[i] * maxH);
      const x = x0 + i * bw + bw * 0.18;
      const wd = Math.max(1.5, bw * 0.64);
      body.rect(x, base - hi, wd, hi);
      capP.rect(x, base - this.capN[i] * maxH - 3, wd, 2);
    }

    g.save();
    const sgg = g.createLinearGradient(0, base, 0, base - maxH);
    sgg.addColorStop(0, C("p", 0.95));
    sgg.addColorStop(1, C("s", 0.95));
    g.fillStyle = sgg;
    g.shadowColor = C("p", 1);
    g.shadowBlur = this.config.glow;
    g.fill(body);
    g.shadowBlur = 0;
    g.fillStyle = C("s", 0.85);
    g.fill(capP);
    g.strokeStyle = C("p", 0.3);
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x0, base + 2);
    g.lineTo(x0 + w * 0.86, base + 2);
    g.stroke();
    g.restore();
  }

  private drawParticles(
    g: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    R: number,
    C: (k: "p" | "s" | "a", a: number) => string
  ): void {
    g.save();
    g.globalCompositeOperation = "lighter";
    for (const p of this.parts) {
      if (!p.on) continue;
      const al = p.life / p.max;
      const r = p.nr * R;
      const x = cx + Math.cos(p.a) * r;
      const y = cy + Math.sin(p.a) * r;
      const sz = Math.max(1.2, p.sz * R);
      g.fillStyle = C(p.c, al * 0.22);
      g.fillRect(x - sz * 1.5, y - sz * 1.5, sz * 3, sz * 3);
      g.fillStyle = C(p.c, al * 0.9);
      g.fillRect(x - sz / 2, y - sz / 2, sz, sz);
    }
    g.restore();
  }
}

export const capriEngine = new CapriVisualizerEngine();
