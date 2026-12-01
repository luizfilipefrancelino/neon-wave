import { coverSrc, escapeHtml, formatDuration } from "../services/api";
import { playerController } from "../player/playerController";
import { neonVisualizer } from "../player/visualizer";

export function renderHomeView(container: HTMLElement): void {
  const tracks = playerController.tracks;
  const recent = playerController.history.slice(0, 6);
  const favPlaylists = playerController.playlists.filter((p) => p.is_favorite);
  const displayPlaylists = favPlaylists.length > 0 ? favPlaylists : playerController.playlists.slice(0, 4);
  const current = playerController.currentTrack;
  const art = coverSrc(current?.cover_path);

  const recentHtml =
    recent.length === 0
      ? `<div class="empty-state" style="padding:22px;">
           <h3>SEM REPRODUÇÕES RECENTES</h3>
           <p>Importe suas músicas locais ou reproduza um vídeo do YouTube para começar o histórico.</p>
         </div>`
      : recent
          .map(
            (h) => `
          <div class="rp-queue-item" data-recent-type="${h.item_type}" data-recent-id="${h.item_id}">
            <span class="format-badge ${h.item_type === "youtube" ? "yt" : ""}">
              ${h.item_type === "youtube" ? "YT" : "LOCAL"}
            </span>
            <div style="min-width:0;flex:1;">
              <div class="track-title" style="font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                ${escapeHtml(h.title)}
              </div>
              <div class="track-sub" style="font-size:11px;">${escapeHtml(h.subtitle)}</div>
            </div>
            <span style="color:var(--accent-primary);font-size:12px;">▶</span>
          </div>
        `
          )
          .join("");

  const playlistsHtml =
    displayPlaylists.length === 0
      ? `<div class="empty-state" style="padding:22px;">
           <h3>NENHUMA PLAYLIST AINDA</h3>
           <p>Crie playlists personalizadas combinando arquivos locais e vídeos do YouTube.</p>
           <button id="home-go-playlists" class="btn btn-cyan btn-sm">ABRIR PLAYLISTS</button>
         </div>`
      : `<div class="playlist-cards-grid">
           ${displayPlaylists
             .map(
               (p) => `
             <div class="playlist-card" data-open-playlist="${p.id}">
               <div style="display:flex;justify-content:space-between;align-items:center;">
                 <span class="format-badge">${p.is_favorite ? "★ FAVORITA" : "PLAYLIST"}</span>
                 <span class="playlist-card-meta">${p.item_count} itens</span>
               </div>
               <div class="playlist-card-title">${escapeHtml(p.name)}</div>
               <div class="track-sub">${escapeHtml(p.description || "Coleção NEON WAVE")}</div>
             </div>
           `
             )
             .join("")}
         </div>`;

  container.innerHTML = `
    <div class="view-container">
      <section class="hero-banner">
        <div>
          <div class="hero-kicker">SISTEMA MULTIMÍDIA DE ALTA PERFORMANCE // RUST + TAURI</div>
          <h1 class="hero-title glitch-text">NEON WAVE</h1>
          <div class="hero-slogan">YOUR MUSIC. YOUR NIGHT. YOUR CITY.</div>
          <div class="hero-actions">
            <button id="home-import-btn" class="btn btn-primary">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v3h16v-3"/>
              </svg>
              IMPORTAR MÚSICAS
            </button>
            <button id="home-folder-btn" class="btn btn-cyan">IMPORTAR PASTA</button>
            <button id="home-youtube-btn" class="btn btn-magenta">ADICIONAR DO YOUTUBE</button>
          </div>
        </div>

        <div class="hero-visualizer-card">
          <div class="viz-header">
            <span>VISUALIZADOR DE ÁUDIO // FFT REAL</span>
            <button id="home-cycle-viz" class="btn btn-ghost btn-sm" style="height:24px;padding:0 8px;">
              ${playerController.settings.visualizer_mode.toUpperCase()}
            </button>
          </div>
          <canvas id="home-visualizer-canvas" class="visualizer-canvas"></canvas>
          <div style="display:flex;justify-content:space-between;font-family:var(--font-hud);font-size:11px;color:var(--text-secondary);">
            <span>FAIXAS: <strong style="color:var(--accent-primary);">${tracks.length}</strong></span>
            <span>YOUTUBE: <strong style="color:var(--neon-magenta);">${playerController.youtubeVideos.length}</strong></span>
            <span>PLAYLISTS: <strong style="color:var(--neon-cyan);">${playerController.playlists.length}</strong></span>
          </div>
        </div>
      </section>

      <div class="home-grid">
        <section class="hud-panel">
          <div class="section-header">
            <div class="section-title">REPRODUZIDAS RECENTEMENTE</div>
            <button id="home-all-history" class="btn btn-ghost btn-sm">VER TUDO</button>
          </div>
          <div class="rp-queue-list">${recentHtml}</div>
        </section>

        <section class="hud-panel" style="display:flex;flex-direction:column;justify-content:space-between;gap:14px;">
          <div>
            <div class="section-header" style="margin-bottom:12px;">
              <div class="section-title">REPRODUÇÃO ATUAL</div>
              <span class="format-badge">${playerController.playback.is_playing ? "TOCANDO" : "STANDBY"}</span>
            </div>
            <div style="display:flex;gap:14px;align-items:center;">
              <div class="track-cover" style="width:76px;height:76px;font-size:14px;">
                ${art ? `<img src="${art}" alt="Capa" />` : "NW"}
              </div>
              <div style="min-width:0;flex:1;">
                <div class="track-title" style="font-size:17px;color:var(--accent-primary);">
                  ${escapeHtml(current?.title ?? "Nenhuma faixa selecionada")}
                </div>
                <div class="track-sub" style="margin-top:3px;">
                  ${escapeHtml(current?.artist ?? "Importe arquivos locais para iniciar")}
                </div>
                ${
                  current
                    ? `<div class="track-sub" style="margin-top:4px;color:var(--neon-cyan);">
                         ${escapeHtml(current.album)} • ${formatDuration(current.duration)} • ${escapeHtml(current.format)}
                       </div>`
                    : ""
                }
              </div>
            </div>
          </div>

          <div style="display:flex;gap:10px;">
            <button id="home-play-toggle" class="btn btn-primary btn-sm" style="flex:1;">
              ${playerController.playback.is_playing ? "❚❚ PAUSAR" : "▶ REPRODUZIR"}
            </button>
            <button id="home-expand-hud" class="btn btn-cyan btn-sm">MODO IMERSIVO</button>
          </div>
        </section>
      </div>

      <section class="hud-panel">
        <div class="section-header">
          <div class="section-title">${favPlaylists.length > 0 ? "PLAYLISTS FAVORITAS" : "SUAS PLAYLISTS"}</div>
          <button id="home-manage-playlists" class="btn btn-ghost btn-sm">GERENCIAR</button>
        </div>
        ${playlistsHtml}
      </section>
    </div>
  `;

  const canvas = container.querySelector<HTMLCanvasElement>("#home-visualizer-canvas");
  if (canvas) neonVisualizer.registerCanvas(canvas);

  container.querySelector("#home-import-btn")?.addEventListener("click", () => playerController.importFiles());
  container.querySelector("#home-folder-btn")?.addEventListener("click", () => playerController.importFolder());
  container.querySelector("#home-youtube-btn")?.addEventListener("click", () => playerController.setView("youtube"));
  container.querySelector("#home-all-history")?.addEventListener("click", () => playerController.setView("history"));
  container.querySelector("#home-manage-playlists")?.addEventListener("click", () => playerController.setView("playlists"));
  container.querySelector("#home-go-playlists")?.addEventListener("click", () => playerController.setView("playlists"));
  container.querySelector("#home-play-toggle")?.addEventListener("click", () => playerController.togglePlayPause());
  container.querySelector("#home-expand-hud")?.addEventListener("click", () => playerController.toggleExpandedPlayer());

  container.querySelector("#home-cycle-viz")?.addEventListener("click", () => {
    const order = ["capri", "dual", "bars", "wave"] as const;
    const next = order[(order.indexOf(playerController.settings.visualizer_mode) + 1) % order.length];
    playerController.updateSettings({ visualizer_mode: next });
  });

  container.querySelectorAll<HTMLElement>("[data-open-playlist]").forEach((el) => {
    el.addEventListener("click", () => {
      playerController.selectedPlaylistId = el.dataset.openPlaylist!;
      playerController.setView("playlists");
    });
  });

  container.querySelectorAll<HTMLElement>("[data-recent-id]").forEach((el) => {
    el.addEventListener("click", () => {
      const type = el.dataset.recentType;
      const id = el.dataset.recentId!;
      if (type === "local") {
        const track = playerController.tracks.find((t) => t.id === id);
        if (track) playerController.playTrack(track, playerController.tracks, "Recentes");
      } else {
        const yt = playerController.youtubeVideos.find((v) => v.id === id);
        if (yt) playerController.playYoutubeVideo(yt);
      }
    });
  });
}
