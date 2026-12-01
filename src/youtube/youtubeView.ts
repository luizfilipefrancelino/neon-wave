import { api, escapeHtml } from "../services/api";
import { playerController } from "../player/playerController";
import { neonVisualizer } from "../player/visualizer";
import { showToast } from "../components/toast";
import { openSelectModal } from "../components/modal";
import { fetchYoutubeTitle, parseYoutubeUrl } from "./youtubeParser";
import type { YoutubeVideo } from "../types";

let loadedEmbedUrl: string | null = null;

function buildShell(container: HTMLElement): void {
  container.dataset.mounted = "true";
  container.innerHTML = `
    <div class="view-container">
      <div class="section-header" style="margin-bottom:0;">
        <div>
          <div class="section-title">YOUTUBE PLAYER // EMBEDDED WEBVIEW</div>
          <div class="section-subtitle">Suporta vídeos individuais e playlists do YouTube • Continua tocando ao navegar ou abrir o HUD</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="yt-prev-btn" class="btn btn-ghost btn-sm">◀ ANTERIOR</button>
          <button id="yt-next-btn" class="btn btn-ghost btn-sm">PRÓXIMO ▶</button>
          <button id="yt-stop-btn" class="btn btn-magenta btn-sm" style="display:none;">■ PARAR</button>
          <button id="yt-max-btn" class="btn btn-cyan btn-sm">MAXIMIZAR PLAYER</button>
        </div>
      </div>

      <div class="hud-panel">
        <div class="yt-input-deck">
          <input
            id="yt-url-input"
            class="cyber-input"
            type="text"
            placeholder="Cole link de vídeo ou playlist do YouTube (watch?v=..., youtu.be/... ou playlist?list=...)"
          />
          <button id="yt-add-btn" class="btn btn-cyan">ADD VIDEO</button>
          <button id="yt-play-btn" class="btn btn-primary">PLAY</button>
        </div>
      </div>

      <div id="yt-workspace" class="yt-workspace">
        <div style="display:flex;flex-direction:column;gap:14px;">
          <div class="yt-frame-shell">
            <div class="yt-frame-header">
              <div id="yt-header-title" class="yt-video-title">STANDBY // AGUARDANDO SINAL YOUTUBE</div>
              <span id="yt-header-badge" class="format-badge yt">YOUTUBE EMBED</span>
            </div>
            <div id="yt-iframe-slot" class="yt-aspect">
              <div class="yt-placeholder">
                <div style="font-family:var(--font-display);font-size:20px;color:var(--neon-cyan);letter-spacing:0.14em;">
                  NEON WAVE // YOUTUBE DECK
                </div>
                <p style="max-width:420px;font-size:14px;">
                  Insira um link de vídeo ou playlist do YouTube acima e clique em <strong>PLAY</strong> para assistir e ouvir sem sair do aplicativo.
                </p>
              </div>
            </div>
          </div>

          <div class="hero-visualizer-card">
            <div class="viz-header">
              <span>VISUALIZADOR DE ÁUDIO // FFT TEMPO REAL (WASAPI LOOPBACK)</span>
              <span id="yt-viz-mode-label">DUAL</span>
            </div>
            <canvas id="yt-visualizer-canvas" class="mini-visualizer-canvas" style="height:86px;"></canvas>
          </div>
        </div>

        <div class="hud-panel">
          <div class="section-header" style="margin-bottom:12px;">
            <div id="yt-list-title" class="section-title" style="font-size:15px;">VÍDEOS SALVOS (0)</div>
          </div>
          <div id="yt-saved-list" class="yt-list"></div>
        </div>
      </div>
    </div>
  `;

  const urlInput = container.querySelector<HTMLInputElement>("#yt-url-input")!;

  async function handleAddOrPlay(autoPlay: boolean): Promise<void> {
    const raw = urlInput.value.trim();
    const parsed = parseYoutubeUrl(raw);
    if (!parsed) {
      showToast(
        "Link do YouTube inválido. Use watch?v=..., youtu.be/... ou playlist?list=...",
        "error"
      );
      return;
    }

    showToast(
      parsed.isPlaylist ? "Validando playlist do YouTube..." : "Validando vídeo do YouTube...",
      "info",
      1600
    );
    const title = await fetchYoutubeTitle(parsed);

    try {
      const saved: YoutubeVideo = await api.addYoutubeVideo(
        parsed.storageKey,
        parsed.canonicalUrl,
        title
      );
      urlInput.value = "";
      await playerController.refreshLibrary();
      if (autoPlay) {
        await playerController.playYoutubeVideo(saved);
        showToast(`Reproduzindo: ${saved.title}`, "success");
      } else {
        showToast(
          parsed.isPlaylist
            ? `Playlist salva na lista: ${saved.title}`
            : `Vídeo salvo na lista: ${saved.title}`,
          "success"
        );
      }
    } catch (err) {
      showToast(`Erro ao adicionar link do YouTube: ${String(err)}`, "error");
    }
  }

  container.querySelector("#yt-add-btn")?.addEventListener("click", () => handleAddOrPlay(false));
  container.querySelector("#yt-play-btn")?.addEventListener("click", () => handleAddOrPlay(true));
  urlInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleAddOrPlay(true);
  });

  container.querySelector("#yt-max-btn")?.addEventListener("click", () => {
    playerController.youtubeMaximized = !playerController.youtubeMaximized;
    playerController.notifyAll();
  });

  container.querySelector("#yt-stop-btn")?.addEventListener("click", () => {
    playerController.stopYoutubePlayback();
    showToast("Reprodução do YouTube interrompida.", "info", 1800);
  });

  const navigateRelative = (delta: number) => {
    const videos = playerController.youtubeVideos;
    if (videos.length < 2) return;
    const active = playerController.activeYoutubeVideo;
    const idx = active ? videos.findIndex((v) => v.id === active.id) : -1;
    const nextIdx = (idx + delta + videos.length) % videos.length;
    playerController.playYoutubeVideo(videos[nextIdx]);
  };

  container.querySelector("#yt-prev-btn")?.addEventListener("click", () => navigateRelative(-1));
  container.querySelector("#yt-next-btn")?.addEventListener("click", () => navigateRelative(1));

  const canvas = container.querySelector<HTMLCanvasElement>("#yt-visualizer-canvas");
  if (canvas) neonVisualizer.registerCanvas(canvas);
}

/**
 * Syncs the persistent YouTube view WITHOUT recreating the iframe on HUD toggles or navigation.
 */
export function renderYoutubeView(container: HTMLElement): void {
  if (container.dataset.mounted !== "true") {
    buildShell(container);
  }

  const videos = playerController.youtubeVideos;
  const active = playerController.activeYoutubeVideo;
  const isPlayingYt = playerController.youtubePlaying && Boolean(active);
  const maximized = playerController.youtubeMaximized;

  const activeParsed = active ? parseYoutubeUrl(active.url) : null;
  const targetEmbedUrl =
    isPlayingYt && active
      ? activeParsed?.embedUrl ??
        `https://www.youtube-nocookie.com/embed/${encodeURIComponent(active.video_id)}?autoplay=1&rel=0&modestbranding=1&enablejsapi=1`
      : null;

  // Update header & controls without touching iframe
  const titleEl = container.querySelector("#yt-header-title");
  if (titleEl) {
    titleEl.textContent = isPlayingYt && active
      ? `▶ ${active.title}`
      : "STANDBY // AGUARDANDO SINAL YOUTUBE";
  }

  const badgeEl = container.querySelector("#yt-header-badge");
  if (badgeEl) {
    badgeEl.textContent = activeParsed?.isPlaylist ? "YOUTUBE PLAYLIST" : "YOUTUBE EMBED";
  }

  const vizModeEl = container.querySelector("#yt-viz-mode-label");
  if (vizModeEl) {
    vizModeEl.textContent = playerController.settings.visualizer_mode.toUpperCase();
  }

  const prevBtn = container.querySelector<HTMLButtonElement>("#yt-prev-btn");
  const nextBtn = container.querySelector<HTMLButtonElement>("#yt-next-btn");
  const stopBtn = container.querySelector<HTMLButtonElement>("#yt-stop-btn");
  const maxBtn = container.querySelector<HTMLButtonElement>("#yt-max-btn");
  if (prevBtn) prevBtn.disabled = videos.length < 2;
  if (nextBtn) nextBtn.disabled = videos.length < 2;
  if (stopBtn) stopBtn.style.display = isPlayingYt ? "inline-flex" : "none";
  if (maxBtn) maxBtn.textContent = maximized ? "RESTAURAR LAYOUT" : "MAXIMIZAR PLAYER";

  const workspace = container.querySelector("#yt-workspace");
  workspace?.classList.toggle("maximized", maximized);

  // ONLY recreate/change the iframe when the target URL actually changes!
  const slot = container.querySelector("#yt-iframe-slot");
  if (slot && targetEmbedUrl !== loadedEmbedUrl) {
    loadedEmbedUrl = targetEmbedUrl;
    if (targetEmbedUrl) {
      slot.innerHTML = `<iframe
        src="${targetEmbedUrl}"
        title="${escapeHtml(active?.title ?? "YouTube Player")}"
        referrerpolicy="strict-origin-when-cross-origin"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowfullscreen
      ></iframe>`;
    } else {
      slot.innerHTML = `<div class="yt-placeholder">
        <div style="font-family:var(--font-display);font-size:20px;color:var(--neon-cyan);letter-spacing:0.14em;">
          NEON WAVE // YOUTUBE DECK
        </div>
        <p style="max-width:420px;font-size:14px;">
          Insira um link de vídeo ou playlist do YouTube acima e clique em <strong>PLAY</strong> para assistir e ouvir sem sair do aplicativo.
        </p>
      </div>`;
    }
  }

  // Update saved list independently
  const listTitle = container.querySelector("#yt-list-title");
  if (listTitle) listTitle.textContent = `VÍDEOS SALVOS (${videos.length})`;

  const listEl = container.querySelector("#yt-saved-list");
  if (!listEl) return;

  if (videos.length === 0) {
    listEl.innerHTML = `<div class="empty-state">
      <h3>SEM STREAMS SALVOS</h3>
      <p>Cole um link de vídeo ou playlist do YouTube acima e clique em ADD VIDEO ou PLAY.</p>
    </div>`;
    return;
  }

  listEl.innerHTML = videos
    .map((v) => {
      const parsedItem = parseYoutubeUrl(v.url);
      const isPl = Boolean(parsedItem?.isPlaylist || v.video_id.startsWith("playlist:"));
      const thumbHtml = v.thumbnail_url
        ? `<img class="yt-thumb" src="${escapeHtml(v.thumbnail_url)}" alt="${escapeHtml(v.title)}" />`
        : `<div class="yt-thumb" style="display:flex;flex-direction:column;align-items:center;justify-content:center;background:linear-gradient(135deg,#181c28,#0b0d14);color:var(--accent-primary);font-family:var(--font-display);font-size:10px;letter-spacing:0.12em;">
             <span>YT</span>
             <span style="color:var(--neon-cyan);font-size:9px;">PLAYLIST</span>
           </div>`;
      return `
        <div class="yt-card ${isPlayingYt && active?.id === v.id ? "active" : ""}">
          ${thumbHtml}
          <div style="min-width:0;cursor:pointer;" data-yt-play="${v.id}">
            <div class="track-title" style="font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
              ${escapeHtml(v.title)}
            </div>
            <div class="track-sub" style="font-size:11px;display:flex;gap:6px;align-items:center;">
              ${isPl ? `<span class="format-badge yt" style="font-size:9px;padding:1px 5px;">PLAYLIST</span>` : ""}
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(parsedItem?.playlistId ?? parsedItem?.videoId ?? v.video_id)}</span>
            </div>
          </div>
          <div class="row-actions">
            <button class="icon-btn" title="Reproduzir" data-yt-play="${v.id}">▶</button>
            <button class="icon-btn" title="Adicionar à Playlist" data-yt-playlist="${v.id}">＋</button>
            <button class="icon-btn" title="Remover da lista" data-yt-del="${v.id}">✕</button>
          </div>
        </div>
      `;
    })
    .join("");

  listEl.querySelectorAll<HTMLElement>("[data-yt-play]").forEach((el) => {
    el.addEventListener("click", () => {
      const v = videos.find((x) => x.id === el.dataset.ytPlay);
      if (v) playerController.playYoutubeVideo(v);
    });
  });

  listEl.querySelectorAll<HTMLElement>("[data-yt-playlist]").forEach((el) => {
    el.addEventListener("click", async () => {
      const vid = el.dataset.ytPlaylist!;
      if (playerController.playlists.length === 0) {
        showToast("Crie uma playlist primeiro na aba PLAYLISTS.", "info");
        return;
      }
      const chosen = await openSelectModal({
        title: "ADICIONAR VÍDEO À PLAYLIST",
        label: "Escolha a playlist de destino:",
        options: playerController.playlists.map((p) => ({ value: p.id, label: p.name })),
      });
      if (!chosen) return;
      try {
        await api.addPlaylistItem(chosen, "youtube", vid);
        await playerController.refreshLibrary();
        showToast("Vídeo adicionado à playlist!", "success");
      } catch (err) {
        showToast(String(err), "error");
      }
    });
  });

  listEl.querySelectorAll<HTMLElement>("[data-yt-del]").forEach((el) => {
    el.addEventListener("click", async () => {
      const id = el.dataset.ytDel!;
      try {
        await api.deleteYoutubeVideo(id);
        if (playerController.activeYoutubeVideo?.id === id) {
          playerController.activeYoutubeVideo = null;
          playerController.stopYoutubePlayback();
        }
        await playerController.refreshLibrary();
        showToast("Vídeo removido da lista.", "info");
      } catch (err) {
        showToast(String(err), "error");
      }
    });
  });
}
