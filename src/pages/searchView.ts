import { api, escapeHtml } from "../services/api";
import { playerController } from "../player/playerController";
import { bindTrackRowEvents, renderTrackRow } from "../library/libraryView";

export async function renderSearchView(container: HTMLElement): Promise<void> {
  const query = playerController.searchQuery.trim();
  if (!query) {
    container.innerHTML = `
      <div class="view-container">
        <div class="empty-state">
          <h3>PESQUISA GLOBAL NEON WAVE</h3>
          <p>Digite na barra superior para buscar músicas locais, artistas, álbuns, playlists e vídeos salvos do YouTube.</p>
        </div>
      </div>
    `;
    return;
  }

  let results;
  try {
    results = await api.searchGlobal(query);
  } catch (err) {
    container.innerHTML = `<div class="hud-panel">Erro na busca: ${escapeHtml(String(err))}</div>`;
    return;
  }

  const totalCount =
    results.tracks.length + results.playlists.length + results.youtube_videos.length;

  container.innerHTML = `
    <div class="view-container">
      <div class="section-header" style="margin-bottom:0;">
        <div>
          <div class="section-title">RESULTADOS PARA "${escapeHtml(query)}"</div>
          <div class="section-subtitle">${totalCount} correspondência(s) encontrada(s) na base SQLite</div>
        </div>
      </div>

      ${
        results.artists.length > 0 || results.albums.length > 0
          ? `<div class="hud-panel" style="display:flex;gap:18px;flex-wrap:wrap;">
               ${
                 results.artists.length > 0
                   ? `<div>
                        <div class="rp-section-title">ARTISTAS</div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;">
                          ${results.artists.map((a) => `<span class="format-badge">${escapeHtml(a)}</span>`).join("")}
                        </div>
                      </div>`
                   : ""
               }
               ${
                 results.albums.length > 0
                   ? `<div>
                        <div class="rp-section-title">ÁLBUNS</div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;">
                          ${results.albums.map((a) => `<span class="format-badge">${escapeHtml(a)}</span>`).join("")}
                        </div>
                      </div>`
                   : ""
               }
             </div>`
          : ""
      }

      ${
        results.tracks.length > 0
          ? `<div class="hud-panel">
               <div class="section-header"><div class="section-title">MÚSICAS LOCAIS (${results.tracks.length})</div></div>
               <div class="track-table-wrap">
                 <table class="track-table">
                   <thead>
                     <tr>
                       <th style="width:42px;">#</th>
                       <th>MÚSICA / ARTISTA</th>
                       <th>ÁLBUM</th>
                       <th>FORMATO</th>
                       <th>DURAÇÃO</th>
                       <th style="text-align:right;">AÇÕES</th>
                     </tr>
                   </thead>
                   <tbody>${results.tracks.map((t, i) => renderTrackRow(t, i)).join("")}</tbody>
                 </table>
               </div>
             </div>`
          : ""
      }

      ${
        results.playlists.length > 0
          ? `<div class="hud-panel">
               <div class="section-header"><div class="section-title">PLAYLISTS (${results.playlists.length})</div></div>
               <div class="playlist-cards-grid">
                 ${results.playlists
                   .map(
                     (p) => `
                   <div class="playlist-card" data-search-pl="${p.id}">
                     <div class="playlist-card-title">${escapeHtml(p.name)}</div>
                     <div class="playlist-card-meta">${p.item_count} itens</div>
                   </div>
                 `
                   )
                   .join("")}
               </div>
             </div>`
          : ""
      }

      ${
        results.youtube_videos.length > 0
          ? `<div class="hud-panel">
               <div class="section-header"><div class="section-title">VÍDEOS DO YOUTUBE (${results.youtube_videos.length})</div></div>
               <div class="yt-list">
                 ${results.youtube_videos
                   .map(
                     (v) => `
                   <div class="yt-card" style="cursor:pointer;" data-search-yt="${v.id}">
                     <img class="yt-thumb" src="${escapeHtml(v.thumbnail_url)}" alt="" />
                     <div>
                       <div class="track-title">${escapeHtml(v.title)}</div>
                       <div class="track-sub">ID: ${escapeHtml(v.video_id)}</div>
                     </div>
                     <span class="btn btn-magenta btn-sm">▶ PLAY</span>
                   </div>
                 `
                   )
                   .join("")}
               </div>
             </div>`
          : ""
      }

      ${
        totalCount === 0
          ? `<div class="empty-state">
               <h3>NADA ENCONTRADO</h3>
               <p>Nenhum item corresponde à busca "${escapeHtml(query)}".</p>
             </div>`
          : ""
      }
    </div>
  `;

  bindTrackRowEvents(container, results.tracks, `Busca: ${query}`);

  container.querySelectorAll<HTMLElement>("[data-search-pl]").forEach((el) => {
    el.addEventListener("click", () => {
      playerController.selectedPlaylistId = el.dataset.searchPl!;
      playerController.setView("playlists");
    });
  });

  container.querySelectorAll<HTMLElement>("[data-search-yt]").forEach((el) => {
    el.addEventListener("click", () => {
      const v = results.youtube_videos.find((x) => x.id === el.dataset.searchYt);
      if (v) playerController.playYoutubeVideo(v);
    });
  });
}
