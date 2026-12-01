import { playerController } from "../player/playerController";
import type { AppView } from "../types";
import neonWaveLogo from "../assets/neon-wave-icon.png";

interface NavDef {
  id: AppView;
  label: string;
  icon: string;
  badge?: () => number | null;
}

const NAV_MAIN: NavDef[] = [
  {
    id: "home",
    label: "HOME",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/></svg>`,
  },
  {
    id: "library",
    label: "MINHA BIBLIOTECA",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5V4h4v15.5M10 19.5V4h4v15.5M16 4l4 15.5"/></svg>`,
    badge: () => playerController.tracks.length || null,
  },
  {
    id: "local",
    label: "MÚSICAS LOCAIS",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
  },
  {
    id: "youtube",
    label: "YOUTUBE PLAYER",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><polygon points="10 9 16 12 10 15 10 9" fill="currentColor"/></svg>`,
    badge: () => playerController.youtubeVideos.length || null,
  },
  {
    id: "visualizer",
    label: "VISUALIZADOR",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><line x1="12" y1="3" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="21"/><line x1="3" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="21" y2="12"/></svg>`,
  },
  {
    id: "playlists",
    label: "PLAYLISTS",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="6" x2="15" y2="6"/><line x1="3" y1="12" x2="15" y2="12"/><line x1="3" y1="18" x2="11" y2="18"/><polygon points="16 14 21 17 16 20 16 14" fill="currentColor"/></svg>`,
    badge: () => playerController.playlists.length || null,
  },
  {
    id: "favorites",
    label: "FAVORITOS",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6.5 5.5 5.5 0 0 1 21.5 12C19 16.5 12 21 12 21z"/></svg>`,
    badge: () => playerController.tracks.filter((t) => t.is_favorite).length || null,
  },
  {
    id: "history",
    label: "HISTÓRICO",
    icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>`,
  },
];

export function renderSidebar(container: HTMLElement): void {
  const active = playerController.currentView;

  const itemsHtml = NAV_MAIN.map((item) => {
    const count = item.badge ? item.badge() : null;
    return `
      <button class="nav-item ${active === item.id ? "active" : ""}" data-nav="${item.id}">
        ${item.icon}
        <span>${item.label}</span>
        ${count !== null ? `<span class="nav-badge">${count}</span>` : ""}
      </button>
    `;
  }).join("");

  container.innerHTML = `
    <div class="brand-block" style="display:flex;align-items:center;gap:11px;">
      <img
        src="${neonWaveLogo}"
        alt="NEON WAVE"
        style="width:46px;height:46px;border-radius:10px;flex-shrink:0;border:1px solid rgba(0,240,255,0.45);box-shadow:var(--glow-cyan);"
      />
      <div style="min-width:0;">
        <div class="brand-tag">AUDIO DECK // MK.IV</div>
        <div class="brand-title glitch-text" style="font-size:17px;">NEON WAVE</div>
        <div class="brand-sub" style="font-size:9px;">NIGHT CITY SOUND</div>
      </div>
    </div>

    <div class="nav-section-label">Navegação HUD</div>
    <nav class="nav-list">
      ${itemsHtml}
    </nav>

    <div class="sidebar-footer">
      <button class="nav-item ${active === "settings" ? "active" : ""}" data-nav="settings">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="3"/>
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
        </svg>
        <span>CONFIGURAÇÕES</span>
      </button>
      <div class="sys-status-box">
        <span><span class="sys-dot"></span>RUST AUDIO CORE</span>
        <span style="color:var(--accent-primary);">ONLINE</span>
      </div>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.nav as AppView;
      playerController.setView(target);
    });
  });
}
