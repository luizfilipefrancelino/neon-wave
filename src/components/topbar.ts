import { escapeHtml } from "../services/api";
import { playerController } from "../player/playerController";

let searchTimer: number | null = null;

export function renderTopbar(container: HTMLElement): void {
  const existingInput = container.querySelector<HTMLInputElement>("#global-search-input");
  const hadFocus = document.activeElement === existingInput;
  const cursorPos = existingInput?.selectionStart ?? null;

  container.innerHTML = `
    <div class="search-box">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="11" cy="11" r="7"/>
        <line x1="21" y1="21" x2="16.65" y2="16.65"/>
      </svg>
      <input
        id="global-search-input"
        class="search-input"
        type="text"
        value="${escapeHtml(playerController.searchQuery)}"
        placeholder="PESQUISAR MÚSICAS, ARTISTAS, ÁLBUNS, PLAYLISTS, YOUTUBE..."
      />
      ${
        playerController.searchQuery
          ? `<button id="global-search-clear" class="search-clear" title="Limpar busca">✕</button>`
          : ""
      }
    </div>

    <div class="topbar-actions">
      <button id="topbar-import-btn" class="btn btn-primary btn-sm">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v3h16v-3"/>
        </svg>
        IMPORT MUSIC
      </button>
      <button id="topbar-right-panel-toggle" class="hud-pill ${playerController.rightPanelOpen ? "active" : ""}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="3" y="3" width="18" height="18"/>
          <line x1="15" y1="3" x2="15" y2="21"/>
        </svg>
        HUD LATERAL
      </button>
    </div>
  `;

  const input = container.querySelector<HTMLInputElement>("#global-search-input")!;
  if (hadFocus) {
    input.focus();
    if (cursorPos !== null) input.setSelectionRange(cursorPos, cursorPos);
  }

  input.addEventListener("input", () => {
    const val = input.value;
    if (searchTimer !== null) window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      playerController.setSearchQuery(val);
    }, 160);
  });

  container.querySelector("#global-search-clear")?.addEventListener("click", () => {
    playerController.searchQuery = "";
    if (playerController.currentView === "search") {
      playerController.setView("home");
    } else {
      playerController.notifyAll();
    }
  });

  container.querySelector("#topbar-import-btn")?.addEventListener("click", () => {
    playerController.importFiles();
  });

  container.querySelector("#topbar-right-panel-toggle")?.addEventListener("click", () => {
    playerController.toggleRightPanel();
  });
}
