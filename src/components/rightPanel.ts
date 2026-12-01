import { coverSrc, escapeHtml, formatDuration } from "../services/api";
import { playerController } from "../player/playerController";
import { neonVisualizer } from "../player/visualizer";

export function renderRightPanel(container: HTMLElement): void {
  container.classList.toggle("collapsed", !playerController.rightPanelOpen);
  if (!playerController.rightPanelOpen) return;

  const track = playerController.currentTrack;
  const yt = playerController.youtubePlaying ? playerController.activeYoutubeVideo : null;
  const art = yt ? coverSrc(yt.thumbnail_url || null) : coverSrc(track?.cover_path);
  const queue = playerController.queue;
  const currentIdx = playerController.queueIndex;

  const upcomingHtml =
    queue.length === 0
      ? `<div class="setting-desc" style="padding:10px 0;">Fila vazia. Selecione uma faixa para tocar.</div>`
      : queue
          .slice(Math.max(0, currentIdx), Math.max(0, currentIdx) + 12)
          .map((t, offset) => {
            const actualIdx = Math.max(0, currentIdx) + offset;
            const isCurr = t.id === track?.id && actualIdx === currentIdx;
            return `
              <div class="rp-queue-item ${isCurr ? "current" : ""}" data-queue-idx="${actualIdx}">
                <div style="font-family:var(--font-hud);font-size:11px;color:${isCurr ? "var(--accent-primary)" : "var(--text-muted)"};width:18px;">
                  ${isCurr ? "▶" : actualIdx + 1}
                </div>
                <div style="min-width:0;flex:1;">
                  <div class="track-title" style="font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                    ${escapeHtml(t.title)}
                  </div>
                  <div class="track-sub" style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                    ${escapeHtml(t.artist)}
                  </div>
                </div>
                <div class="time-label" style="min-width:auto;">${formatDuration(t.duration)}</div>
              </div>
            `;
          })
          .join("");

  container.innerHTML = `
    <div>
      <div class="rp-section-title">REPRODUZINDO AGORA</div>
      <div class="rp-art-box">
        ${
          art
            ? `<img src="${art}" alt="Capa do álbum" />`
            : `<div style="text-align:center;padding:16px;">
                 <div style="font-family:var(--font-display);font-size:20px;color:var(--neon-cyan);letter-spacing:0.14em;">NEON</div>
                 <div style="font-family:var(--font-hud);font-size:11px;color:var(--text-muted);margin-top:4px;">NO COVER ART</div>
               </div>`
        }
      </div>
      <div style="margin-top:12px;">
        <div class="track-title" style="font-size:16px;color:var(--accent-primary);">
          ${escapeHtml(yt?.title ?? track?.title ?? "Nenhuma faixa ativa")}
        </div>
        <div class="track-sub" style="margin-top:2px;">
          ${escapeHtml(yt ? "YouTube Embedded Stream" : track?.artist ?? "Selecione uma música local")}
        </div>
        ${
          yt
            ? `<div style="display:flex;gap:8px;align-items:center;margin-top:8px;">
                 <span class="format-badge yt">YOUTUBE</span>
                 <span class="setting-desc">Áudio em segundo plano ativo</span>
               </div>`
            : track
            ? `<div style="display:flex;gap:8px;align-items:center;margin-top:8px;">
                 <span class="format-badge">${escapeHtml(track.format)}</span>
                 <span class="setting-desc">${escapeHtml(track.album)}</span>
               </div>`
            : ""
        }
      </div>
    </div>

    <div>
      <div class="rp-section-title">ESPECTRO DE FREQUÊNCIA</div>
      <canvas id="rp-visualizer-canvas" class="mini-visualizer-canvas"></canvas>
    </div>

    <div style="flex:1;min-height:0;display:flex;flex-direction:column;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <div class="rp-section-title" style="margin:0;">FILA // ${escapeHtml(playerController.activeQueueLabel)}</div>
        <span class="setting-desc">${queue.length}</span>
      </div>
      <div class="rp-queue-list">${upcomingHtml}</div>
    </div>
  `;

  const canvas = container.querySelector<HTMLCanvasElement>("#rp-visualizer-canvas");
  if (canvas) {
    neonVisualizer.registerCanvas(canvas);
  }

  container.querySelectorAll<HTMLElement>("[data-queue-idx]").forEach((el) => {
    el.addEventListener("click", () => {
      const idx = Number(el.dataset.queueIdx);
      const item = playerController.queue[idx];
      if (item) {
        playerController.queueIndex = idx;
        playerController.playTrack(item);
      }
    });
  });
}
