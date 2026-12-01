import { api, escapeHtml } from "../services/api";
import { playerController } from "../player/playerController";
import { showToast } from "../components/toast";

export function renderHistoryView(container: HTMLElement): void {
  const entries = playerController.history;

  container.innerHTML = `
    <div class="view-container">
      <div class="section-header" style="margin-bottom:0;">
        <div>
          <div class="section-title">HISTÓRICO DE REPRODUÇÃO</div>
          <div class="section-subtitle">${entries.length} registro(s) salvos localmente</div>
        </div>
        ${
          entries.length > 0
            ? `<button id="hist-clear-btn" class="btn btn-magenta btn-sm">LIMPAR HISTÓRICO</button>`
            : ""
        }
      </div>

      <div class="hud-panel">
        ${
          entries.length === 0
            ? `<div class="empty-state">
                 <h3>HISTÓRICO LIMPO</h3>
                 <p>Todas as músicas locais e vídeos do YouTube reproduzidos aparecerão aqui automaticamente.</p>
               </div>`
            : `<div class="track-table-wrap">
                 <table class="track-table">
                   <thead>
                     <tr>
                       <th>ORIGEM</th>
                       <th>TÍTULO</th>
                       <th>ARTISTA / CANAL</th>
                       <th>DATA / HORA</th>
                       <th style="text-align:right;">AÇÃO</th>
                     </tr>
                   </thead>
                   <tbody>
                     ${entries
                       .map((e) => {
                         const dt = new Date(e.played_at);
                         const formatted = Number.isNaN(dt.getTime())
                           ? e.played_at
                           : dt.toLocaleString("pt-BR");
                         return `
                           <tr class="track-row" data-hist-type="${e.item_type}" data-hist-id="${e.item_id}">
                             <td>
                               <span class="format-badge ${e.item_type === "youtube" ? "yt" : ""}">
                                 ${e.item_type === "youtube" ? "YOUTUBE" : "LOCAL"}
                               </span>
                             </td>
                             <td class="track-title">${escapeHtml(e.title)}</td>
                             <td class="track-sub">${escapeHtml(e.subtitle)}</td>
                             <td class="time-label" style="text-align:left;">${escapeHtml(formatted)}</td>
                             <td style="text-align:right;">
                               <button class="btn btn-cyan btn-sm" data-hist-play="${e.item_type}:${e.item_id}">▶ TOCAR</button>
                             </td>
                           </tr>
                         `;
                       })
                       .join("")}
                   </tbody>
                 </table>
               </div>`
        }
      </div>
    </div>
  `;

  container.querySelector("#hist-clear-btn")?.addEventListener("click", async () => {
    try {
      await api.clearHistory();
      await playerController.refreshLibrary();
      showToast("Histórico limpo.", "info");
    } catch (err) {
      showToast(String(err), "error");
    }
  });

  const replay = (type: string, id: string) => {
    if (type === "local") {
      const t = playerController.tracks.find((x) => x.id === id);
      if (t) playerController.playTrack(t, playerController.tracks, "Histórico");
      else showToast("Esta faixa foi removida da biblioteca.", "error");
    } else {
      const y = playerController.youtubeVideos.find((x) => x.id === id);
      if (y) playerController.playYoutubeVideo(y);
      else showToast("Este vídeo foi removido da lista do YouTube.", "error");
    }
  };

  container.querySelectorAll<HTMLButtonElement>("[data-hist-play]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const [type, id] = btn.dataset.histPlay!.split(":");
      replay(type, id);
    });
  });
}
