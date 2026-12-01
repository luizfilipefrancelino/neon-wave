import { playerController } from "../player/playerController";
import { bindTrackRowEvents, renderTrackRow } from "../library/libraryView";

export function renderFavoritesView(container: HTMLElement): void {
  const favorites = playerController.tracks.filter((t) => t.is_favorite);

  container.innerHTML = `
    <div class="view-container">
      <div class="section-header" style="margin-bottom:0;">
        <div>
          <div class="section-title">FAVORITOS</div>
          <div class="section-subtitle">${favorites.length} música(s) marcada(s) como favorita</div>
        </div>
        ${
          favorites.length > 0
            ? `<button id="fav-play-all" class="btn btn-primary btn-sm">▶ TOCAR FAVORITOS</button>`
            : ""
        }
      </div>

      <div class="hud-panel">
        ${
          favorites.length === 0
            ? `<div class="empty-state">
                 <h3>NENHUMA FAIXA FAVORITA</h3>
                 <p>Clique no ícone de coração (♥) em qualquer música da biblioteca ou no player inferior para adicioná-la aqui.</p>
               </div>`
            : `<div class="track-table-wrap">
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
                   <tbody>${favorites.map((t, i) => renderTrackRow(t, i)).join("")}</tbody>
                 </table>
               </div>`
        }
      </div>
    </div>
  `;

  container.querySelector("#fav-play-all")?.addEventListener("click", () => {
    if (favorites.length > 0) {
      playerController.playTrack(favorites[0], favorites, "Favoritos");
    }
  });

  bindTrackRowEvents(container, favorites, "Favoritos");
}
