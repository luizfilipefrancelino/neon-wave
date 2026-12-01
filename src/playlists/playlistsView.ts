import { api, coverSrc, escapeHtml, formatDuration } from "../services/api";
import { playerController } from "../player/playerController";
import { openPromptModal, openSelectModal } from "../components/modal";
import { showToast } from "../components/toast";
import type { PlaylistItem, Track } from "../types";

let activeItems: PlaylistItem[] = [];
let loadedForPlaylistId: string | null = null;

export async function renderPlaylistsView(container: HTMLElement): Promise<void> {
  const playlists = playerController.playlists;
  if (!playerController.selectedPlaylistId && playlists.length > 0) {
    playerController.selectedPlaylistId = playlists[0].id;
  }
  if (
    playerController.selectedPlaylistId &&
    !playlists.some((p) => p.id === playerController.selectedPlaylistId)
  ) {
    playerController.selectedPlaylistId = playlists[0]?.id ?? null;
  }

  const selected = playlists.find((p) => p.id === playerController.selectedPlaylistId) ?? null;

  if (selected) {
    try {
      activeItems = await api.getPlaylistItems(selected.id);
      loadedForPlaylistId = selected.id;
    } catch {
      activeItems = [];
    }
  } else {
    activeItems = [];
    loadedForPlaylistId = null;
  }

  const sidebarHtml =
    playlists.length === 0
      ? `<div class="empty-state" style="padding:20px;">
           <h3>SEM PLAYLISTS</h3>
           <p>Crie sua primeira playlist cyberpunk para combinar músicas locais e vídeos do YouTube.</p>
         </div>`
      : playlists
          .map(
            (p) => `
          <div class="playlist-list-item ${selected?.id === p.id ? "active" : ""}" data-select-pl="${p.id}">
            <div style="min-width:0;">
              <div class="track-title" style="font-size:13px;">
                ${p.is_favorite ? "★ " : ""}${escapeHtml(p.name)}
              </div>
              <div class="track-sub" style="font-size:11px;">${p.item_count} item(ns)</div>
            </div>
            <span style="color:var(--neon-cyan);font-size:12px;">›</span>
          </div>
        `
          )
          .join("");

  const detailHtml = !selected
    ? `<div class="empty-state">
         <h3>SELECIONE OU CRIE UMA PLAYLIST</h3>
         <p>Organize faixas locais e vídeos salvos do YouTube em listas permanentes.</p>
         <button id="pl-empty-create" class="btn btn-primary btn-sm">NOVA PLAYLIST</button>
       </div>`
    : `
      <div class="section-header" style="margin-bottom:14px;">
        <div>
          <div class="section-title">${escapeHtml(selected.name)}</div>
          <div class="section-subtitle">${activeItems.length} item(ns) • Salva permanentemente em SQLite</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="pl-play" class="btn btn-primary btn-sm" ${activeItems.length === 0 ? "disabled" : ""}>▶ REPRODUZIR</button>
          <button id="pl-add-local" class="btn btn-cyan btn-sm">＋ MÚSICA LOCAL</button>
          <button id="pl-add-yt" class="btn btn-cyan btn-sm">＋ YOUTUBE</button>
          <button id="pl-fav" class="btn btn-ghost btn-sm">${selected.is_favorite ? "★ FAVORITA" : "☆ FAVORITAR"}</button>
          <button id="pl-rename" class="btn btn-ghost btn-sm">RENOMEAR</button>
          <button id="pl-delete" class="btn btn-magenta btn-sm">EXCLUIR</button>
        </div>
      </div>

      ${
        activeItems.length === 0
          ? `<div class="empty-state">
               <h3>PLAYLIST VAZIA</h3>
               <p>Adicione músicas locais ou vídeos salvos do YouTube usando os botões acima.</p>
             </div>`
          : `<div class="track-table-wrap">
               <table class="track-table">
                 <thead>
                   <tr>
                     <th style="width:40px;">#</th>
                     <th>ITEM</th>
                     <th>ORIGEM</th>
                     <th>DURAÇÃO</th>
                     <th style="text-align:right;">ORDEM / AÇÕES</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${activeItems
                     .map((item, idx) => {
                       const art = coverSrc(item.cover_or_thumb);
                       return `
                         <tr class="track-row" data-pl-play-item="${item.id}">
                           <td class="time-label">${idx + 1}</td>
                           <td>
                             <div class="track-cell-main">
                               <div class="track-cover">
                                 ${art ? `<img src="${art}" alt="" />` : item.item_type === "youtube" ? "YT" : "MP3"}
                               </div>
                               <div>
                                 <div class="track-title">${escapeHtml(item.title)}</div>
                                 <div class="track-sub">${escapeHtml(item.subtitle)}</div>
                               </div>
                             </div>
                           </td>
                           <td>
                             <span class="format-badge ${item.item_type === "youtube" ? "yt" : ""}">
                               ${item.item_type === "youtube" ? "YOUTUBE" : "LOCAL"}
                             </span>
                           </td>
                           <td class="time-label" style="text-align:left;">
                             ${item.item_type === "youtube" ? "STREAM" : formatDuration(item.duration)}
                           </td>
                           <td>
                             <div class="row-actions">
                               <button class="icon-btn" title="Mover para cima" data-move-up="${item.id}" ${idx === 0 ? "disabled" : ""}>▲</button>
                               <button class="icon-btn" title="Mover para baixo" data-move-down="${item.id}" ${idx === activeItems.length - 1 ? "disabled" : ""}>▼</button>
                               <button class="icon-btn" title="Remover da playlist" data-remove-item="${item.id}">✕</button>
                             </div>
                           </td>
                         </tr>
                       `;
                     })
                     .join("")}
                 </tbody>
               </table>
             </div>`
      }
    `;

  container.innerHTML = `
    <div class="view-container">
      <div class="section-header" style="margin-bottom:0;">
        <div>
          <div class="section-title">PLAYLISTS</div>
          <div class="section-subtitle">Gerencie, reordene e reproduza listas híbridas (Local + YouTube)</div>
        </div>
        <button id="pl-create-btn" class="btn btn-primary btn-sm">＋ NOVA PLAYLIST</button>
      </div>

      <div class="playlists-layout">
        <div class="hud-panel">
          <div class="rp-section-title">SUAS PLAYLISTS (${playlists.length})</div>
          <div class="playlist-sidebar-list">${sidebarHtml}</div>
        </div>
        <div class="hud-panel">${detailHtml}</div>
      </div>
    </div>
  `;

  const handleCreate = async () => {
    const name = await openPromptModal({
      title: "CRIAR NOVA PLAYLIST",
      label: "Nome da playlist:",
      placeholder: "Ex: Night City Synthwave",
      confirmText: "Criar",
    });
    if (!name) return;
    try {
      const created = await api.createPlaylist(name);
      playerController.selectedPlaylistId = created.id;
      await playerController.refreshLibrary();
      showToast(`Playlist "${created.name}" criada!`, "success");
    } catch (err) {
      showToast(String(err), "error");
    }
  };

  container.querySelector("#pl-create-btn")?.addEventListener("click", handleCreate);
  container.querySelector("#pl-empty-create")?.addEventListener("click", handleCreate);

  container.querySelectorAll<HTMLElement>("[data-select-pl]").forEach((el) => {
    el.addEventListener("click", () => {
      playerController.selectedPlaylistId = el.dataset.selectPl!;
      renderPlaylistsView(container);
    });
  });

  if (!selected) return;

  container.querySelector("#pl-rename")?.addEventListener("click", async () => {
    const next = await openPromptModal({
      title: "RENOMEAR PLAYLIST",
      label: "Novo nome:",
      initialValue: selected.name,
      confirmText: "Salvar",
    });
    if (!next) return;
    try {
      await api.renamePlaylist(selected.id, next);
      await playerController.refreshLibrary();
      showToast("Playlist renomeada.", "success");
    } catch (err) {
      showToast(String(err), "error");
    }
  });

  container.querySelector("#pl-fav")?.addEventListener("click", async () => {
    await api.togglePlaylistFavorite(selected.id);
    await playerController.refreshLibrary();
  });

  container.querySelector("#pl-delete")?.addEventListener("click", async () => {
    try {
      await api.deletePlaylist(selected.id);
      playerController.selectedPlaylistId = null;
      await playerController.refreshLibrary();
      showToast(`Playlist "${selected.name}" excluída.`, "info");
    } catch (err) {
      showToast(String(err), "error");
    }
  });

  container.querySelector("#pl-add-local")?.addEventListener("click", async () => {
    if (playerController.tracks.length === 0) {
      showToast("Importe músicas locais primeiro.", "info");
      return;
    }
    const chosen = await openSelectModal({
      title: "ADICIONAR MÚSICA LOCAL",
      label: "Escolha a música:",
      options: playerController.tracks.map((t) => ({
        value: t.id,
        label: `${t.title} — ${t.artist}`,
      })),
    });
    if (!chosen) return;
    await api.addPlaylistItem(selected.id, "local", chosen);
    await playerController.refreshLibrary();
    showToast("Música adicionada à playlist.", "success");
  });

  container.querySelector("#pl-add-yt")?.addEventListener("click", async () => {
    if (playerController.youtubeVideos.length === 0) {
      showToast("Adicione vídeos na aba YOUTUBE PLAYER primeiro.", "info");
      return;
    }
    const chosen = await openSelectModal({
      title: "ADICIONAR VÍDEO DO YOUTUBE",
      label: "Escolha o vídeo salvo:",
      options: playerController.youtubeVideos.map((v) => ({
        value: v.id,
        label: v.title,
      })),
    });
    if (!chosen) return;
    await api.addPlaylistItem(selected.id, "youtube", chosen);
    await playerController.refreshLibrary();
    showToast("Vídeo adicionado à playlist.", "success");
  });

  const playItem = (item: PlaylistItem) => {
    if (item.item_type === "local") {
      const localTracks: Track[] = activeItems
        .filter((x) => x.item_type === "local")
        .map((x) => playerController.tracks.find((t) => t.id === x.item_id))
        .filter((t): t is Track => Boolean(t));
      const target = localTracks.find((t) => t.id === item.item_id);
      if (target) {
        playerController.playTrack(target, localTracks, selected.name);
      }
    } else {
      const yt = playerController.youtubeVideos.find((v) => v.id === item.item_id);
      if (yt) {
        playerController.playYoutubeVideo(yt);
      }
    }
  };

  container.querySelector("#pl-play")?.addEventListener("click", () => {
    if (activeItems.length > 0) playItem(activeItems[0]);
  });

  container.querySelectorAll<HTMLTableRowElement>("[data-pl-play-item]").forEach((row) => {
    row.addEventListener("click", (e) => {
      if ((e.target as HTMLElement).closest("button")) return;
      const item = activeItems.find((i) => i.id === row.dataset.plPlayItem);
      if (item) playItem(item);
    });
  });

  container.querySelectorAll<HTMLButtonElement>("[data-move-up]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!loadedForPlaylistId) return;
      await api.reorderPlaylistItem(loadedForPlaylistId, btn.dataset.moveUp!, -1);
      renderPlaylistsView(container);
    });
  });

  container.querySelectorAll<HTMLButtonElement>("[data-move-down]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!loadedForPlaylistId) return;
      await api.reorderPlaylistItem(loadedForPlaylistId, btn.dataset.moveDown!, 1);
      renderPlaylistsView(container);
    });
  });

  container.querySelectorAll<HTMLButtonElement>("[data-remove-item]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      await api.removePlaylistItem(btn.dataset.removeItem!);
      await playerController.refreshLibrary();
      showToast("Item removido da playlist.", "info");
    });
  });
}
