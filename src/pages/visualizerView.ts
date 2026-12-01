import { escapeHtml } from "../services/api";
import { playerController } from "../player/playerController";
import { neonVisualizer } from "../player/visualizer";
import { capriEngine, type CapriVizStyle } from "../player/capriVisualizer";

let telemetryTimer: number | null = null;

export function renderVisualizerView(container: HTMLElement): void {
  const cfg = capriEngine.config;
  const yt = playerController.youtubePlaying ? playerController.activeYoutubeVideo : null;
  const track = playerController.currentTrack;

  const sourceBadge = yt
    ? "YOUTUBE // WASAPI LOOPBACK"
    : playerController.playback.is_playing
    ? `RUST AUDIO // ${track?.format ?? "LOCAL"}`
    : "STANDBY // AGUARDANDO ÁUDIO";

  const activeTitle = yt?.title ?? track?.title ?? "Nenhuma faixa ativa";
  const activeSub = yt ? "YouTube Embedded Stream" : track?.artist ?? "Toque uma música local ou do YouTube";

  container.innerHTML = `
    <div class="view-container">
      <div class="section-header" style="margin-bottom:0;">
        <div>
          <div class="section-title">CAPRI AUDIO STAGE // VISUALIZADOR NEURAL</div>
          <div class="section-subtitle">Núcleo reativo CAPRI sincronizado em tempo real com Músicas Locais e YouTube</div>
        </div>
      </div>

      <div class="capri-stage-layout">
        <div class="capri-stage-panel">
          <div class="capri-stage-topbar">
            <span class="capri-live-pill"><i></i>${escapeHtml(sourceBadge)}</span>
            <span id="capri-hud-fps" style="font-family:var(--font-hud);font-size:11px;color:var(--neon-cyan);">60 FPS</span>
          </div>

          <div class="capri-canvas-wrap">
            <canvas id="capri-main-canvas" class="capri-main-canvas"></canvas>
            <div class="capri-stage-overlay-bl">
              <div class="capri-track-word">${escapeHtml(activeTitle)}</div>
              <div class="capri-track-sub">${escapeHtml(activeSub)}</div>
            </div>
          </div>

          <div class="capri-mode-dock">
            <button class="btn btn-sm ${cfg.style === "radial" ? "btn-primary" : "btn-ghost"}" data-capri-style="radial">NÚCLEO RADIAL</button>
            <button class="btn btn-sm ${cfg.style === "scope" ? "btn-primary" : "btn-ghost"}" data-capri-style="scope">OSCILOSCÓPIO</button>
            <button class="btn btn-sm ${cfg.style === "spectrum" ? "btn-primary" : "btn-ghost"}" data-capri-style="spectrum">ESPECTRO CAPRI</button>
            <span style="margin-left:auto;font-family:var(--font-hud);font-size:11px;color:var(--text-secondary);">
              NÍVEL: <strong id="capri-dock-lvl" style="color:var(--accent-primary);">0%</strong>
            </span>
          </div>
        </div>

        <div class="hud-panel capri-controls-panel">
          <div class="rp-section-title">TELEMETRIA DE FREQUÊNCIA</div>
          <div class="capri-tele-box">
            <div class="capri-lvl-big">
              <b id="capri-lvl-val">0%</b>
              <span>INTENSIDADE FFT</span>
            </div>
            <div class="capri-meter"><i id="capri-m-lvl"></i></div>

            <div class="capri-band-row">
              <span>GRAVES</span>
              <div class="capri-meter"><i id="capri-m-bass"></i></div>
              <span id="capri-v-bass">0%</span>
            </div>
            <div class="capri-band-row">
              <span>MÉDIOS</span>
              <div class="capri-meter"><i id="capri-m-mid"></i></div>
              <span id="capri-v-mid">0%</span>
            </div>
            <div class="capri-band-row">
              <span>AGUDOS</span>
              <div class="capri-meter"><i id="capri-m-treble"></i></div>
              <span id="capri-v-treble">0%</span>
            </div>
          </div>

          <div class="rp-section-title" style="margin-top:14px;">PARÂMETROS DO NÚCLEO CAPRI</div>

          <div class="capri-ctl">
            <div class="capri-ctl-head"><span>Sensibilidade</span><output id="capri-o-sens">${cfg.sensitivity.toFixed(2)}×</output></div>
            <input id="capri-r-sens" class="cyber-range" type="range" min="0.5" max="2.5" step="0.05" value="${cfg.sensitivity}" />
          </div>

          <div class="capri-ctl">
            <div class="capri-ctl-head"><span>Barras Radiais / Espectro</span><output id="capri-o-bars">${cfg.bars}</output></div>
            <input id="capri-r-bars" class="cyber-range" type="range" min="32" max="140" step="4" value="${cfg.bars}" />
          </div>

          <div class="capri-ctl">
            <div class="capri-ctl-head"><span>Partículas</span><output id="capri-o-part">${cfg.particles}</output></div>
            <input id="capri-r-part" class="cyber-range" type="range" min="0" max="220" step="10" value="${cfg.particles}" />
          </div>

          <div class="capri-ctl">
            <div class="capri-ctl-head"><span>Brilho Neon (Glow)</span><output id="capri-o-glow">${cfg.glow}</output></div>
            <input id="capri-r-glow" class="cyber-range" type="range" min="0" max="26" step="1" value="${cfg.glow}" />
          </div>

          <div class="capri-ctl">
            <div class="capri-ctl-head"><span>Velocidade Orbital</span><output id="capri-o-speed">${cfg.speed.toFixed(1)}×</output></div>
            <input id="capri-r-speed" class="cyber-range" type="range" min="0.2" max="2.5" step="0.1" value="${cfg.speed}" />
          </div>

          <div class="setting-row" style="padding:8px 0;">
            <span class="setting-label" style="font-size:13px;">Espelhar Barras</span>
            <label class="cyber-switch">
              <input id="capri-t-mirror" type="checkbox" ${cfg.mirror ? "checked" : ""} />
              <span class="cyber-slider"></span>
            </label>
          </div>

          <div class="setting-row" style="padding:8px 0;">
            <span class="setting-label" style="font-size:13px;">Grade Polar HUD</span>
            <label class="cyber-switch">
              <input id="capri-t-grid" type="checkbox" ${cfg.grid ? "checked" : ""} />
              <span class="cyber-slider"></span>
            </label>
          </div>
        </div>
      </div>
    </div>
  `;

  const canvas = container.querySelector<HTMLCanvasElement>("#capri-main-canvas");
  if (canvas) {
    neonVisualizer.registerCanvas(canvas, "capri");
  }

  // Style switcher buttons
  container.querySelectorAll<HTMLButtonElement>("[data-capri-style]").forEach((btn) => {
    btn.addEventListener("click", () => {
      capriEngine.config.style = btn.dataset.capriStyle as CapriVizStyle;
      renderVisualizerView(container);
    });
  });

  // Sliders
  const bindSlider = (
    inputId: string,
    outId: string,
    onVal: (v: number) => void,
    fmt: (v: number) => string
  ) => {
    const inp = container.querySelector<HTMLInputElement>(inputId);
    const out = container.querySelector<HTMLElement>(outId);
    inp?.addEventListener("input", () => {
      const v = Number(inp.value);
      onVal(v);
      if (out) out.textContent = fmt(v);
    });
  };

  bindSlider("#capri-r-sens", "#capri-o-sens", (v) => (capriEngine.config.sensitivity = v), (v) => `${v.toFixed(2)}×`);
  bindSlider("#capri-r-bars", "#capri-o-bars", (v) => (capriEngine.config.bars = v), (v) => String(v));
  bindSlider("#capri-r-part", "#capri-o-part", (v) => (capriEngine.config.particles = v), (v) => String(v));
  bindSlider("#capri-r-glow", "#capri-o-glow", (v) => (capriEngine.config.glow = v), (v) => String(v));
  bindSlider("#capri-r-speed", "#capri-o-speed", (v) => (capriEngine.config.speed = v), (v) => `${v.toFixed(1)}×`);

  container.querySelector<HTMLInputElement>("#capri-t-mirror")?.addEventListener("change", (e) => {
    capriEngine.config.mirror = (e.target as HTMLInputElement).checked;
  });

  container.querySelector<HTMLInputElement>("#capri-t-grid")?.addEventListener("change", (e) => {
    capriEngine.config.grid = (e.target as HTMLInputElement).checked;
  });

  // Live telemetry updater (only while this view is mounted)
  if (telemetryTimer !== null) window.clearInterval(telemetryTimer);
  telemetryTimer = window.setInterval(() => {
    if (!canvas || !document.body.contains(canvas)) {
      if (telemetryTimer !== null) {
        window.clearInterval(telemetryTimer);
        telemetryTimer = null;
      }
      return;
    }
    const t = capriEngine.getTelemetry();
    const setW = (id: string, pct: number) => {
      const el = container.querySelector<HTMLElement>(id);
      if (el) el.style.width = `${pct}%`;
    };
    const setT = (id: string, txt: string) => {
      const el = container.querySelector<HTMLElement>(id);
      if (el) el.textContent = txt;
    };
    setT("#capri-lvl-val", `${t.levelPct}%`);
    setT("#capri-dock-lvl", `${t.levelPct}%`);
    setT("#capri-hud-fps", `${t.fps} FPS`);
    setW("#capri-m-lvl", t.levelPct);
    setW("#capri-m-bass", t.bassPct);
    setW("#capri-m-mid", t.midPct);
    setW("#capri-m-treble", t.treblePct);
    setT("#capri-v-bass", `${t.bassPct}%`);
    setT("#capri-v-mid", `${t.midPct}%`);
    setT("#capri-v-treble", `${t.treblePct}%`);
  }, 90);
}
