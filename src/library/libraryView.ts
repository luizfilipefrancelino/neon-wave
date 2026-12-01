import { api, coverSrc, escapeHtml, formatDuration } from "../services/api";
import { playerController } from "../player/playerController";
import { openSelectModal } from "../components/modal";
import { showToast } from "../components/toast";
import type { Track } from "../types";

type SortKey = "added_at" | "title" | "artist" | "album" | "duration" | "format";

const PAGE_STEP = 200;
const MAX_TRACKS_DISPLAY = 10000;

let localFilter = "";
let sortBy: SortKey = "added_at";
let selectedFolder: string | null = null; // null = Todas as pastas
let visibleLimit = PAGE_STEP;

interface FolderGroup {
  path: string;
  name: string;
  tracks: Track[];
}

export function getFolderPath(filePath: string): string {
  const normalized = filePath.replace(/\//g, "\\");
  const lastSlash = normalized.lastIndexOf("\\");
  if (lastSlash <= 0) return "Pasta Raiz";
  return normalized.slice(0, lastSlash);
}

export function getFolderName(folderPath: string): string {
  const normalized = folderPath.replace(/[\\/]+$/, "");
  const lastSlash = Math.max(normalized.lastIndexOf("\\"), normalized.lastIndexOf("/"));
  return lastSlash >= 0 ? normalized.slice(lastSlash + 1) || normalized : normalized;
}

function buildFolderGroups(tracks: Track[]): FolderGroup[] {
  const map = new Map<string, FolderGroup>();
  for (const t of tracks) {
    const fPath = getFolderPath(t.file_path);
    const key = fPath.toLowerCase();
    let group = map.get(key);
    if (!group) {
      group = { path: fPath, name: getFolderName(fPath), tracks: [] };
      map.set(key, group);
    }
    group.tracks.push(t);
  }
  return Array.from(map.values()).sort((a, b) =>
    a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" })
  );
}

export function renderLibraryView(container: HTMLElement, mode: "library" | "local"): void {
  const allTracks = playerController.tracks;
  const folders = buildFolderGroups(allTracks);

  // Reset selectedFolder if it no longer exists
  if (selectedFolder && !folders.some((f) => f.path.toLowerCase() === selectedFolder!.toLowerCase())) {
    selectedFolder = null;
  }

  const activeFolderObj = selectedFolder
    ? folders.find((f) => f.path.toLowerCase() === selectedFolder!.toLowerCase()) ?? null
    : null;

  const baseTracks = activeFolderObj ? activeFolderObj.tracks : allTracks;
  const q = localFilter.trim().toLowerCase();

  const filtered = baseTracks
    .filter((t) => {
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        t.format.toLowerCase().includes(q) ||
        getFolderName(getFolderPath(t.file_path)).toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (sortBy === "duration") return b.duration - a.duration;
      if (sortBy === "added_at") return b.added_at.localeCompare(a.added_at);
      return a[sortBy].localeCompare(b[sortBy], "pt-BR", { sensitivity: "base" });
    });

  const visibleTracks = filtered.slice(0, visibleLimit);
  const remainingCount = Math.max(0, filtered.length - visibleTracks.length);

  const title = mode === "local" ? "MÚSICAS LOCAIS" : "MINHA BIBLIOTECA";
  const queueLabel = activeFolderObj ? `Pasta: ${activeFolderObj.name}` : title;
  const subtitle = activeFolderObj
    ? `Pasta: ${activeFolderObj.path} • ${filtered.length} música(s)`
    : `${allTracks.length} / ${MAX_TRACKS_DISPLAY.toLocaleString("pt-BR")} músicas em ${folders.length} pasta(s) • MP3, WAV, FLAC, OGG, M4A, AAC`;

  const folderChipsHtml =
    folders.length === 0
      ? ""
      : `
      <div class="hud-panel" style="padding:14px 16px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:10px;">
          <div class="rp-section-title" style="margin:0;">PASTAS IMPORTADAS (${folders.length})</div>
          <span class="setting-desc">Clique em uma pasta para separar e tocar apenas as músicas dela</span>
        </div>
        <div class="folder-strip">
          <div class="folder-chip ${selectedFolder === null ? "active" : ""}" data-select-folder="">
            <div class="folder-chip-icon">◈</div>
            <div style="min-width:0;flex:1;">
              <div class="folder-chip-name">TODAS AS PASTAS</div>
              <div class="folder-chip-meta">${allTracks.length} música(s)</div>
            </div>
          </div>
          ${folders
            .map((f) => {
              const isAct = activeFolderObj?.path.toLowerCase() === f.path.toLowerCase();
              return `
                <div class="folder-chip ${isAct ? "active" : ""}" data-select-folder="${escapeHtml(f.path)}" title="${escapeHtml(f.path)}">
                  <div class="folder-chip-icon">▤</div>
                  <div style="min-width:0;flex:1;">
                    <div class="folder-chip-name">${escapeHtml(f.name)}</div>
                    <div class="folder-chip-meta">${f.tracks.length} música(s)</div>
                  </div>
                  <button class="icon-btn folder-play-btn" title="Tocar esta pasta" data-play-folder="${escapeHtml(f.path)}">▶</button>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `;

  const rowsHtml =
    visibleTracks.length === 0
      ? `<tr><td colspan="6">
           <div class="empty-state" style="margin:14px 0;">
             <h3>${allTracks.length === 0 ? "BIBLIOTECA VAZIA" : "NENHUM RESULTADO ENCONTRADO"}</h3>
             <p>${
               allTracks.length === 0
                 ? "Clique em IMPORT MUSIC ou IMPORTAR PASTA para carregar até 10.000 músicas separadas automaticamente por pasta."
                 : "Tente limpar o filtro ou selecionar outra pasta acima."
             }</p>
             ${
               allTracks.length === 0
                 ? `<button id="lib-empty-import" class="btn btn-primary btn-sm">IMPORTAR PASTA</button>`
                 : ""
             }
           </div>
         </td></tr>`
      : visibleTracks.map((t, idx) => renderTrackRow(t, idx)).join("");

  container.innerHTML = `
    <div class="view-container">
      <div class="section-header" style="margin-bottom:0;">
        <div>
          <div class="section-title">${title}</div>
          <div class="section-subtitle">${escapeHtml(subtitle)}</div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button id="lib-import-files" class="btn btn-primary btn-sm">IMPORT MUSIC</button>
          <button id="lib-import-folder" class="btn btn-cyan btn-sm">IMPORTAR PASTA</button>
          ${
            filtered.length > 0
              ? `<button id="lib-play-all" class="btn btn-ghost btn-sm">▶ ${activeFolderObj ? "TOCAR PASTA" : "TOCAR TUDO"}</button>`
              : ""
          }
        </div>
      </div>

      ${folderChipsHtml}

      <div class="hud-panel">
        <div style="display:flex;gap:12px;align-items:center;margin-bottom:14px;flex-wrap:wrap;">
          <input
            id="lib-filter-input"
            class="cyber-input"
            style="flex:1;min-width:220px;"
            type="text"
            value="${escapeHtml(localFilter)}"
            placeholder="Filtrar por música, artista, álbum, pasta ou formato..."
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
                <th>PASTA / ÁLBUM</th>
                <th>FORMATO</th>
                <th>DURAÇÃO</th>
                <th style="text-align:right;">AÇÕES</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>

        ${
          remainingCount > 0
            ? `<div style="display:flex;justify-content:center;align-items:center;gap:12px;margin-top:16px;">
                 <span class="setting-desc">Exibindo ${visibleTracks.length} de ${filtered.length} músicas</span>
                 <button id="lib-load-more" class="btn btn-cyan btn-sm">CARREGAR MAIS (+${Math.min(PAGE_STEP, remainingCount)})</button>
                 <button id="lib-load-all" class="btn btn-ghost btn-sm">MOSTRAR TODAS</button>
               </div>`
            : ""
        }
      </div>
    </div>
  `;

  container.querySelector("#lib-import-files")?.addEventListener("click", () => playerController.importFiles());
  container.querySelector("#lib-empty-import")?.addEventListener("click", () => playerController.importFolder());
  container.querySelector("#lib-import-folder")?.addEventListener("click", () => playerController.importFolder());
  container.querySelector("#lib-play-all")?.addEventListener("click", () => {
    if (filtered.length > 0) {
      playerController.playTrack(filtered[0], filtered, queueLabel);
    }
  });

  container.querySelectorAll<HTMLElement>("[data-select-folder]").forEach((el) => {
    el.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).closest("[data-play-folder]")) return;
      const val = el.dataset.selectFolder ?? "";
      selectedFolder = val || null;
      visibleLimit = PAGE_STEP;
      renderLibraryView(container, mode);
    });
  });

  container.querySelectorAll<HTMLButtonElement>("[data-play-folder]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const targetPath = btn.dataset.playFolder!;
      const group = folders.find((f) => f.path.toLowerCase() === targetPath.toLowerCase());
      if (group && group.tracks.length > 0) {
        selectedFolder = group.path;
        playerController.playTrack(group.tracks[0], group.tracks, `Pasta: ${group.name}`);
      }
    });
  });

  container.querySelector("#lib-load-more")?.addEventListener("click", () => {
    visibleLimit += PAGE_STEP;
    renderLibraryView(container, mode);
  });

  container.querySelector("#lib-load-all")?.addEventListener("click", () => {
    visibleLimit = filtered.length;
    renderLibraryView(container, mode);
  });

  const filterInput = container.querySelector<HTMLInputElement>("#lib-filter-input")!;
  filterInput.addEventListener("input", () => {
    localFilter = filterInput.value;
    visibleLimit = PAGE_STEP;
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

  bindTrackRowEvents(container, filtered, queueLabel);
}

export function renderTrackRow(t: Track, idx: number): string {
  const isCurrent = playerController.currentTrack?.id === t.id;
  const isPlaying = isCurrent && playerController.playback.is_playing;
  const art = coverSrc(t.cover_path);
  const folderName = getFolderName(getFolderPath(t.file_path));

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
      <td>
        <div class="track-sub" style="color:var(--neon-cyan);font-size:11px;">▤ ${escapeHtml(folderName)}</div>
        <div class="track-sub" style="font-size:11px;">${escapeHtml(t.album)}</div>
      </td>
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
