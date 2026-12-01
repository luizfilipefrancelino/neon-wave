import "./styles/tokens.css";
import "./styles/layout.css";
import "./styles/components.css";
import "./styles/views.css";

import { playerController } from "./player/playerController";
import { renderSidebar } from "./components/sidebar";
import { renderTopbar } from "./components/topbar";
import { renderRightPanel } from "./components/rightPanel";
import {
  renderExpandedPlayerOverlay,
  renderPlayerBar,
  updatePlayerProgressOnly,
} from "./player/playerBar";
import { renderHomeView } from "./pages/homeView";
import { renderLibraryView } from "./library/libraryView";
import { renderYoutubeView } from "./youtube/youtubeView";
import { renderPlaylistsView } from "./playlists/playlistsView";
import { renderFavoritesView } from "./pages/favoritesView";
import { renderHistoryView } from "./pages/historyView";
import { renderSearchView } from "./pages/searchView";
import { renderSettingsView } from "./pages/settingsView";
import { renderVisualizerView } from "./pages/visualizerView";

function mountApp(): void {
  const app = document.getElementById("app");
  if (!app) return;

  app.innerHTML = `
    <aside id="sidebar" class="sidebar"></aside>
    <header id="topbar" class="topbar"></header>
    <main id="main-content" class="main-content">
      <div id="view-stage"></div>
      <div id="youtube-stage" class="yt-stage-background"></div>
    </main>
    <aside id="right-panel" class="right-panel"></aside>
    <footer id="player-bar" class="player-bar"></footer>
  `;

  const sidebarEl = document.getElementById("sidebar")!;
  const topbarEl = document.getElementById("topbar")!;
  const viewStageEl = document.getElementById("view-stage")!;
  const youtubeStageEl = document.getElementById("youtube-stage")!;
  const rightEl = document.getElementById("right-panel")!;
  const playerBarEl = document.getElementById("player-bar")!;

  let renderToken = 0;

  const renderAll = async () => {
    const token = ++renderToken;
    renderSidebar(sidebarEl);
    renderTopbar(topbarEl);
    renderRightPanel(rightEl);
    renderPlayerBar(playerBarEl);
    renderExpandedPlayerOverlay(app);

    const view = playerController.currentView;

    // Always keep the YouTube stage synced without ever destroying its iframe
    renderYoutubeView(youtubeStageEl);

    if (view === "youtube") {
      viewStageEl.style.display = "none";
      youtubeStageEl.className = "yt-stage-visible";
      return;
    }

    viewStageEl.style.display = "block";
    youtubeStageEl.className = "yt-stage-background";

    switch (view) {
      case "home":
        renderHomeView(viewStageEl);
        break;
      case "library":
        renderLibraryView(viewStageEl, "library");
        break;
      case "local":
        renderLibraryView(viewStageEl, "local");
        break;
      case "visualizer":
        renderVisualizerView(viewStageEl);
        break;
      case "playlists":
        await renderPlaylistsView(viewStageEl);
        break;
      case "favorites":
        renderFavoritesView(viewStageEl);
        break;
      case "history":
        renderHistoryView(viewStageEl);
        break;
      case "search":
        await renderSearchView(viewStageEl);
        break;
      case "settings":
        await renderSettingsView(viewStageEl);
        break;
    }

    // Prevent stale async renders if user navigated quickly
    if (token !== renderToken) return;
  };

  playerController.subscribe(() => {
    renderAll();
  });

  playerController.subscribePlayback(() => {
    updatePlayerProgressOnly(playerBarEl);
  });

  // Global keyboard shortcut: Spacebar for Play/Pause when not typing
  window.addEventListener("keydown", (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.code === "Space") {
      e.preventDefault();
      playerController.togglePlayPause();
    }
  });

  playerController.init();
}

document.addEventListener("DOMContentLoaded", mountApp);
