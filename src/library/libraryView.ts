import { api, coverSrc, escapeHtml, formatDuration } from "../services/api";
import { playerController } from "../player/playerController";
import { openSelectModal } from "../components/modal";
import { showToast } from "../components/toast";
import type { Track } from "../types";

type SortKey = "added_at" | "title" | "artist" | "album" | "duration" | "format";

let localFilter = "";
let sortBy: SortKey = "added_at";

export function renderLibraryView(container: HTMLElement, mode: "library" | "local"): void {
  const allTracks = playerController.tracks;
  const q = localFilter.trim().toLowerCase();

  const filtered = allTracks
    .filter((t) => {
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        t.format.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (sortBy === "duration") return b.duration - a.duration;
      if (sortBy === "added_at") return b.added_at.localeCompare(a.added_at);
      return a[sortBy].localeCompare(b[sortBy], "pt-BR", { sensitivity: "base" });
    });

  const title = mode === "local" ? "MÚSICAS LOCAIS" : "MINHA BIBLIOTECA";
  const subtitle =
    mode === "local"
      ? "Reprodução direta dos arquivos no seu PC (MP3, WAV, FLAC, OGG, M4A) — sem copiar ou mover originais"
      : `${allTracks.length} faixa(s) local(is) • ${playerController.youtubeVideos.length} vídeo(s) YouTube • ${playerController.playlists.length} playlist(s)`;

  const rowsHtml =
    filtered.length === 0
      ? `<tr><td colspan="6">
           <div class="empty-state" style="margin:14px 0;">
             <h3>${allTracks.length === 0 ? "BIBLIOTECA VAZIA" : "NENHUM RESULTADO ENCONTRADO"}</h3>
             <p>${
               allTracks.length === 0
                 ? "Clique em IMPORT MUSIC ou IMPORTAR PASTA para carregar suas músicas diretamente do computador."
                 : "Tente limpar o filtro de busca acima."
             }</p>
             ${
               allTracks.length === 0
                 ? `<button id="lib-empty-import" class="btn btn-primary btn-sm">IMPORT MUSIC</button>`
                 : ""
             }
           </div>
         </td></tr>`
      : filtered.map((t, idx) => renderTrackRow(t, idx)).join("");

  container.innerHTML = `
    <div class="view-container">
      <div class="section-header" style="margin-bottom:0;">
        <div>
          <div class="section-title">${title}</div>
          <div class="section-subtitle">${subtitle}</div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button id="lib-import-files" class="btn btn-primary btn-sm">IMPORT MUSIC</button>
          <button id="lib-import-folder" class="btn btn-cyan btn-sm">IMPORTAR PASTA</button>
          ${
            filtered.length > 0
              ? `<button id="lib-play-all" class="btn btn-ghost btn-sm">▶ TOCAR TUDO</button>`
              : ""
          }
        </div>
      </div>

      <div class="hud-panel">
        <div style="display:flex;gap:12px;align-items:center;margin-bottom:14px;flex-wrap:wrap;">
          <input
            id="lib-filter-input"
            class="cyber-input"
            style="flex:1;min-width:220px;"
            type="text"
            value="${escapeHtml(localFilter)}"
            placeholder="Filtrar por música, artista, álbum ou formato..."
          />
          <select id="lib-sort-select" class="cyber-select">
            <option value="added_at" ${sortBy === "added_at" ? "selected" : ""}>Ordenar: Mais Recentes</option>
            <option value="title" ${sortBy === "title" ? "selected" : ""}>Ordenar: Título (A-Z)</option>
            <option value="artist" ${sortBy === "artist" ? "selected" : ""}>Ordenar: Artista (A-Z)</option>
            <option value="album" ${sortBy === "album" ? "selected" : ""}>Ordenar: Álbum (A-Z)</option>
            <option value="duration" ${sortBy === "duration" ? "selected" : ""}>Ordenar: Duração</option>
            <option value="format" ${sortBy === "format" ? "selected" : ""}>Ordenar: Formato</option>
          </select>
        </div>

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
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  container.querySelector("#lib-import-files")?.addEventListener("click", () => playerController.importFiles());
  container.querySelector("#lib-empty-import")?.addEventListener("click", () => playerController.importFiles());
  container.querySelector("#lib-import-folder")?.addEventListener("click", () => playerController.importFolder());
  container.querySelector("#lib-play-all")?.addEventListener("click", () => {
    if (filtered.length > 0) {
      playerController.playTrack(filtered[0], filtered, title);
    }
  });

  const filterInput = container.querySelector<HTMLInputElement>("#lib-filter-input")!;
  filterInput.addEventListener("input", () => {
    localFilter = filterInput.value;
    renderLibraryView(container, mode);
    const nextInput = container.querySelector<HTMLInputElement>("#lib-filter-input");
    if (nextInput) {
      nextInput.focus();
      nextInput.setSelectionRange(localFilter.length, localFilter.length);
    }
  });

  container.querySelector<HTMLSelectElement>("#lib-sort-select")?.addEventListener("change", (e) => {
    sortBy = (e.target as HTMLSelectElement).value as SortKey;
    renderLibraryView(container, mode);
  });

  bindTrackRowEvents(container, filtered, title);
}

export function renderTrackRow(t: Track, idx: number): string {
  const isCurrent = playerController.currentTrack?.id === t.id;
  const isPlaying = isCurrent && playerController.playback.is_playing;
  const art = coverSrc(t.cover_path);

  return `
    <tr class="track-row ${isCurrent ? "playing" : ""}" data-track-id="${t.id}">
      <td>
        ${
          isPlaying
            ? `<div class="eq-indicator"><span></span><span></span><span></span></div>`
            : `<span class="time-label">${idx + 1}</span>`
        }
      </td>
      <td>
        <div class="track-cell-main">
          <div class="track-cover">
            ${art ? `<img src="${art}" alt="" />` : escapeHtml(t.format.slice(0, 3))}
          </div>
          <div>
            <div class="track-title">${escapeHtml(t.title)}</div>
            <div class="track-sub">${escapeHtml(t.artist)}</div>
          </div>
        </div>
      </td>
      <td class="track-sub">${escapeHtml(t.album)}</td>
      <td><span class="format-badge">${escapeHtml(t.format)}</span></td>
      <td class="time-label" style="text-align:left;">${formatDuration(t.duration)}</td>
      <td>
        <div class="row-actions">
          <button class="icon-btn ${t.is_favorite ? "fav-active" : ""}" title="Favoritar" data-action-fav="${t.id}">♥</button>
          <button class="icon-btn" title="Adicionar à Playlist" data-action-pl="${t.id}">＋</button>
          <button class="icon-btn" title="Remover da biblioteca (mantém arquivo no PC)" data-action-del="${t.id}">✕</button>
        </div>
      </td>
    </tr>
  `;
}

export function bindTrackRowEvents(
  container: HTMLElement,
  queue: Track[],
  queueLabel: string
): void {
  container.querySelectorAll<HTMLTableRowElement>("[data-track-id]").forEach((row) => {
    row.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).closest("button")) return;
      const track = queue.find((t) => t.id === row.dataset.trackId);
      if (track) playerController.playTrack(track, queue, queueLabel);
    });
  });

  container.querySelectorAll<HTMLButtonElement>("[data-action-fav]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      playerController.toggleFavorite(btn.dataset.actionFav!);
    });
  });

  container.querySelectorAll<HTMLButtonElement>("[data-action-pl]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const trackId = btn.dataset.actionPl!;
      if (playerController.playlists.length === 0) {
        showToast("Crie uma playlist na aba PLAYLISTS primeiro.", "info");
        return;
      }
      const chosen = await openSelectModal({
        title: "ADICIONAR À PLAYLIST",
        label: "Selecione a playlist:",
        options: playerController.playlists.map((p) => ({ value: p.id, label: p.name })),
      });
      if (!chosen) return;
      try {
        await api.addPlaylistItem(chosen, "local", trackId);
        await playerController.refreshLibrary();
        showToast("Música adicionada à playlist!", "success");
      } catch (err) {
        showToast(String(err), "error");
      }
    });
  });

  container.querySelectorAll<HTMLButtonElement>("[data-action-del]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      playerController.removeTrack(btn.dataset.actionDel!);
    });
  });
}
