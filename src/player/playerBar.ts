import { coverSrc, escapeHtml, formatDuration } from "../services/api";
import { playerController } from "./playerController";
import { neonVisualizer } from "./visualizer";

let isSeeking = false;

export function renderPlayerBar(container: HTMLElement): void {
  const track = playerController.currentTrack;
  const yt = playerController.youtubePlaying ? playerController.activeYoutubeVideo : null;
  const pb = playerController.playback;
  const art = yt ? coverSrc(yt.thumbnail_url || null) : coverSrc(track?.cover_path);
  const duration = pb.duration_secs > 0 ? pb.duration_secs : track?.duration ?? 0;
  const pos = Math.min(pb.position_secs, duration || pb.position_secs);
  const volPct = Math.round(pb.volume * 100);

  container.innerHTML = `
    <div class="player-left">
      <div class="player-art">
        ${
          art
            ? `<img src="${art}" alt="Capa" />`
            : `<span style="font-family:var(--font-display);font-size:11px;color:var(--neon-cyan);">${yt ? "YT" : "NW"}</span>`
        }
      </div>
      <div class="player-meta">
        <div class="player-track-name">${escapeHtml(yt?.title ?? track?.title ?? "NEON WAVE // PRONTO")}</div>
        <div class="player-artist-name">${escapeHtml(yt ? "YouTube Player • Tocando em segundo plano" : track?.artist ?? "Importe faixas ou abra o YouTube Player")}</div>
      </div>
      <button id="pb-fav" class="icon-btn ${track?.is_favorite ? "fav-active" : ""}" title="Favoritar" ${!track ? "disabled" : ""}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="${track?.is_favorite ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2">
          <path d="M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6.5 5.5 5.5 0 0 1 21.5 12C19 16.5 12 21 12 21z"/>
        </svg>
      </button>
    </div>

    <div class="player-center">
      <div class="player-controls">
        <button id="pb-shuffle" class="icon-btn ${playerController.shuffle ? "active" : ""}" title="Aleatório">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/>
            <polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/>
            <line x1="4" y1="4" x2="9" y2="9"/>
          </svg>
        </button>

        <button id="pb-prev" class="icon-btn" title="Música anterior" ${!playerController.hasPrevTrack() && pos <= 4 ? "disabled" : ""}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
            <polygon points="19 20 9 12 19 4 19 20"/><rect x="5" y="4" width="2.5" height="16"/>
          </svg>
        </button>

        <button id="pb-play" class="btn-play-main" title="${pb.is_playing ? "Pausar" : "Reproduzir"}">
          ${
            pb.is_playing
              ? `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`
              : `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`
          }
        </button>

        <button id="pb-next" class="icon-btn" title="Próxima música" ${!playerController.hasNextTrack() ? "disabled" : ""}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
            <polygon points="5 4 15 12 5 20 5 4"/><rect x="16.5" y="4" width="2.5" height="16"/>
          </svg>
        </button>

        <button id="pb-repeat" class="icon-btn ${playerController.repeatMode !== "off" ? "active" : ""}" title="Repetir (${playerController.repeatMode})">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/>
            <polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>
          </svg>
          ${playerController.repeatMode === "one" ? `<span style="font-size:9px;margin-left:-4px;font-weight:700;">1</span>` : ""}
        </button>
      </div>

      <div class="progress-row">
        <span id="pb-time-cur" class="time-label">${formatDuration(pos)}</span>
        <input
          id="pb-seek"
          class="cyber-range"
          type="range"
          min="0"
          max="${Math.max(1, Math.floor(duration))}"
          value="${Math.floor(pos)}"
          step="1"
        />
        <span id="pb-time-total" class="time-label">${formatDuration(duration)}</span>
      </div>
    </div>

    <div class="player-right">
      <div class="volume-wrap">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--neon-cyan)" stroke-width="2">
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
        </svg>
        <input id="pb-volume" class="cyber-range" type="range" min="0" max="100" value="${volPct}" />
        <span id="pb-vol-pct" class="volume-pct">${volPct}%</span>
      </div>

      <button id="pb-queue" class="icon-btn ${playerController.rightPanelOpen ? "active" : ""}" title="Abrir/Ocultar Fila">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/>
          <circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>
        </svg>
      </button>

      <button id="pb-expand" class="icon-btn ${playerController.expandedPlayerOpen ? "active" : ""}" title="Expandir Player HUD">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/>
          <line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>
        </svg>
      </button>
    </div>
  `;

  container.querySelector("#pb-play")?.addEventListener("click", () => playerController.togglePlayPause());
  container.querySelector("#pb-prev")?.addEventListener("click", () => playerController.prevTrack());
  container.querySelector("#pb-next")?.addEventListener("click", () => playerController.nextTrack(false));
  container.querySelector("#pb-shuffle")?.addEventListener("click", () => playerController.toggleShuffle());
  container.querySelector("#pb-repeat")?.addEventListener("click", () => playerController.cycleRepeat());
  container.querySelector("#pb-queue")?.addEventListener("click", () => playerController.toggleRightPanel());
  container.querySelector("#pb-expand")?.addEventListener("click", () => playerController.toggleExpandedPlayer());

  container.querySelector("#pb-fav")?.addEventListener("click", () => {
    if (track) playerController.toggleFavorite(track.id);
  });

  const seekEl = container.querySelector<HTMLInputElement>("#pb-seek")!;
  seekEl.addEventListener("mousedown", () => (isSeeking = true));
  seekEl.addEventListener("input", () => {
    const lbl = container.querySelector("#pb-time-cur");
    if (lbl) lbl.textContent = formatDuration(Number(seekEl.value));
  });
  seekEl.addEventListener("change", () => {
    isSeeking = false;
    playerController.seek(Number(seekEl.value));
  });

  const volEl = container.querySelector<HTMLInputElement>("#pb-volume")!;
  volEl.addEventListener("input", () => {
    const pct = Number(volEl.value);
    const lbl = container.querySelector("#pb-vol-pct");
    if (lbl) lbl.textContent = `${pct}%`;
    playerController.setVolume(pct / 100);
  });
}

export function updatePlayerProgressOnly(container: HTMLElement): void {
  if (isSeeking) return;
  const pb = playerController.playback;
  const track = playerController.currentTrack;
  const duration = pb.duration_secs > 0 ? pb.duration_secs : track?.duration ?? 0;
  const pos = Math.min(pb.position_secs, duration || pb.position_secs);

  const curEl = container.querySelector("#pb-time-cur");
  const totEl = container.querySelector("#pb-time-total");
  const seekEl = container.querySelector<HTMLInputElement>("#pb-seek");
  if (curEl) curEl.textContent = formatDuration(pos);
  if (totEl) totEl.textContent = formatDuration(duration);
  if (seekEl) {
    seekEl.max = String(Math.max(1, Math.floor(duration)));
    seekEl.value = String(Math.floor(pos));
  }
}

export function renderExpandedPlayerOverlay(appRoot: HTMLElement): void {
  const existing = appRoot.querySelector("#expanded-player-overlay");
  if (!playerController.expandedPlayerOpen) {
    existing?.remove();
    return;
  }

  const track = playerController.currentTrack;
  const art = coverSrc(track?.cover_path);
  const overlay = existing ?? document.createElement("div");
  overlay.id = "expanded-player-overlay";
  overlay.className = "expanded-player-overlay";

  overlay.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <div class="section-title">MODO IMERSIVO // NEON WAVE HUD</div>
      <button id="close-expanded-hud" class="btn btn-cyan btn-sm">FECHAR OVERLAY</button>
    </div>

    <div class="expanded-player-body">
      <div class="expanded-art">
        ${
          art
            ? `<img src="${art}" alt="Capa" />`
            : `<div style="text-align:center;">
                 <div style="font-family:var(--font-display);font-size:34px;color:var(--accent-primary);">NEON WAVE</div>
                 <div style="font-family:var(--font-hud);color:var(--neon-cyan);letter-spacing:0.2em;margin-top:8px;">CYBERPUNK AUDIO</div>
               </div>`
        }
      </div>

      <div style="display:flex;flex-direction:column;gap:16px;">
        <div>
          <span class="format-badge">${escapeHtml(track?.format ?? "IDLE")}</span>
          <h1 style="font-family:var(--font-display);font-size:32px;color:var(--accent-primary);margin-top:10px;">
            ${escapeHtml(track?.title ?? "Nenhuma faixa em reprodução")}
          </h1>
          <div style="font-family:var(--font-hud);font-size:18px;color:var(--neon-cyan);margin-top:4px;">
            ${escapeHtml(track?.artist ?? "—")} // ${escapeHtml(track?.album ?? "—")}
          </div>
        </div>

        <div class="hero-visualizer-card">
          <div class="viz-header">
            <span>ANALISADOR FFT EM TEMPO REAL</span>
            <span>MODO: ${playerController.settings.visualizer_mode.toUpperCase()}</span>
          </div>
          <canvas id="expanded-viz-canvas" class="visualizer-canvas" style="height:210px;"></canvas>
        </div>
      </div>
    </div>
  `;

  if (!existing) appRoot.appendChild(overlay);
  overlay.querySelector("#close-expanded-hud")?.addEventListener("click", () => {
    playerController.toggleExpandedPlayer();
  });

  const canvas = overlay.querySelector<HTMLCanvasElement>("#expanded-viz-canvas");
  if (canvas) neonVisualizer.registerCanvas(canvas);
}
