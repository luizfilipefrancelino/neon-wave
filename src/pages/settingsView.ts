import { api, escapeHtml, pickMusicFolder } from "../services/api";
import { playerController } from "../player/playerController";
import { showToast } from "../components/toast";
import type { AppSettings, RepeatMode, VisualizerMode } from "../types";

export async function renderSettingsView(container: HTMLElement): Promise<void> {
  const s = playerController.settings;
  let storagePath = "AppData/Roaming/com.neonwave.player";
  try {
    storagePath = await api.getStorageInfo();
  } catch {
    // fallback
  }

  container.innerHTML = `
    <div class="view-container">
      <div class="section-header" style="margin-bottom:0;">
        <div>
          <div class="section-title">CONFIGURAÇÕES DO SISTEMA</div>
          <div class="section-subtitle">Personalize visual HUD, efeitos neon, reprodução e visualizador FFT</div>
        </div>
      </div>

      <div class="settings-grid">
        <section class="hud-panel">
          <div class="rp-section-title">IDENTIDADE VISUAL & HUD</div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Tema Cyberpunk</div>
              <div class="setting-desc">Paleta principal da interface HUD</div>
            </div>
            <select id="set-theme" class="cyber-select">
              <option value="night-city" ${s.theme === "night-city" ? "selected" : ""}>Night City (Amarelo / Ciano)</option>
              <option value="netrunner-cyan" ${s.theme === "netrunner-cyan" ? "selected" : ""}>Netrunner (Ciano Neon)</option>
              <option value="arasaka-crimson" ${s.theme === "arasaka-crimson" ? "selected" : ""}>Crimson Deck (Magenta / Ouro)</option>
            </select>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Intensidade dos Efeitos Visuais</div>
              <div class="setting-desc">Controla brilho neon e grade de fundo</div>
            </div>
            <select id="set-fx" class="cyber-select">
              <option value="low" ${s.fx_intensity === "low" ? "selected" : ""}>Baixa</option>
              <option value="medium" ${s.fx_intensity === "medium" ? "selected" : ""}>Média</option>
              <option value="high" ${s.fx_intensity === "high" ? "selected" : ""}>Alta (Neon Max)</option>
            </select>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Efeito Glitch</div>
              <div class="setting-desc">Distorção cromática sutil nos títulos</div>
            </div>
            <label class="cyber-switch">
              <input id="set-glitch" type="checkbox" ${s.glitch_enabled ? "checked" : ""} />
              <span class="cyber-slider"></span>
            </label>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Animações de Interface</div>
              <div class="setting-desc">Transições de tela e microinterações</div>
            </div>
            <label class="cyber-switch">
              <input id="set-anim" type="checkbox" ${s.animations_enabled ? "checked" : ""} />
              <span class="cyber-slider"></span>
            </label>
          </div>
        </section>

        <section class="hud-panel">
          <div class="rp-section-title">REPRODUÇÃO & ÁUDIO RUST</div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Volume Padrão (${Math.round(s.default_volume * 100)}%)</div>
              <div class="setting-desc">Volume inicial ao abrir o NEON WAVE</div>
            </div>
            <input id="set-vol" class="cyber-range" style="width:140px;" type="range" min="0" max="100" value="${Math.round(s.default_volume * 100)}" />
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Avançar Automaticamente</div>
              <div class="setting-desc">Reproduzir a próxima faixa da fila ao terminar</div>
            </div>
            <label class="cyber-switch">
              <input id="set-autoplay" type="checkbox" ${s.autoplay_next ? "checked" : ""} />
              <span class="cyber-slider"></span>
            </label>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Modo de Repetição Padrão</div>
              <div class="setting-desc">Comportamento de repetição ao iniciar</div>
            </div>
            <select id="set-repeat" class="cyber-select">
              <option value="off" ${s.repeat_mode === "off" ? "selected" : ""}>Desativado</option>
              <option value="all" ${s.repeat_mode === "all" ? "selected" : ""}>Repetir Playlist</option>
              <option value="one" ${s.repeat_mode === "one" ? "selected" : ""}>Repetir Faixa</option>
            </select>
          </div>

          <div class="setting-row">
            <div style="min-width:0;">
              <div class="setting-label">Pasta da Biblioteca Musical</div>
              <div class="setting-desc" style="word-break:break-all;">
                ${escapeHtml(s.library_directory || "Nenhuma pasta padrão definida")}
              </div>
            </div>
            <button id="set-pick-dir" class="btn btn-cyan btn-sm">ESCOLHER</button>
          </div>
        </section>

        <section class="hud-panel">
          <div class="rp-section-title">VISUALIZADOR DE FREQUÊNCIA</div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Estilo do Visualizador</div>
              <div class="setting-desc">Baseado em dados FFT reais do motor Rust</div>
            </div>
            <select id="set-viz-mode" class="cyber-select">
              <option value="capri" ${s.visualizer_mode === "capri" ? "selected" : ""}>Núcleo CAPRI (Radial / Neural)</option>
              <option value="dual" ${s.visualizer_mode === "dual" ? "selected" : ""}>Dual (Barras + Onda)</option>
              <option value="bars" ${s.visualizer_mode === "bars" ? "selected" : ""}>Equalizador Neon</option>
              <option value="wave" ${s.visualizer_mode === "wave" ? "selected" : ""}>Onda Digital</option>
            </select>
          </div>

          <div class="setting-row">
            <div>
              <div class="setting-label">Sensibilidade (${s.visualizer_sensitivity.toFixed(2)}x)</div>
              <div class="setting-desc">Ganho visual das bandas de frequência</div>
            </div>
            <input id="set-viz-sens" class="cyber-range" style="width:140px;" type="range" min="50" max="200" value="${Math.round(s.visualizer_sensitivity * 100)}" />
          </div>
        </section>

        <section class="hud-panel">
          <div class="rp-section-title">SOBRE O APLICATIVO</div>
          <div style="display:flex;flex-direction:column;gap:8px;font-size:14px;">
            <div style="font-family:var(--font-display);font-size:20px;color:var(--accent-primary);">NEON WAVE v1.0.0</div>
            <div style="font-family:var(--font-hud);letter-spacing:0.15em;color:var(--neon-cyan);">YOUR MUSIC. YOUR NIGHT. YOUR CITY.</div>
            <p class="setting-desc" style="margin-top:4px;">
              Reprodutor multimídia desktop desenvolvido em <strong>Rust + Tauri v2 + TypeScript</strong> com motor de áudio nativo (rodio/symphonia), análise espectral FFT em tempo real (rustfft), leitura de metadados (lofty), banco local SQLite (rusqlite) e YouTube Player oficial integrado.
            </p>
            <div class="sys-status-box" style="margin-top:6px;flex-direction:column;align-items:flex-start;gap:4px;">
              <span style="color:var(--text-muted);font-size:10px;">BANCO DE DADOS & CACHE LOCAL:</span>
              <span style="color:var(--neon-cyan);word-break:break-all;font-size:11px;">${escapeHtml(storagePath)}</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  `;

  container.querySelector<HTMLSelectElement>("#set-theme")?.addEventListener("change", (e) => {
    playerController.updateSettings({
      theme: (e.target as HTMLSelectElement).value as AppSettings["theme"],
    });
  });

  container.querySelector<HTMLSelectElement>("#set-fx")?.addEventListener("change", (e) => {
    playerController.updateSettings({
      fx_intensity: (e.target as HTMLSelectElement).value as AppSettings["fx_intensity"],
    });
  });

  container.querySelector<HTMLInputElement>("#set-glitch")?.addEventListener("change", (e) => {
    playerController.updateSettings({ glitch_enabled: (e.target as HTMLInputElement).checked });
  });

  container.querySelector<HTMLInputElement>("#set-anim")?.addEventListener("change", (e) => {
    playerController.updateSettings({ animations_enabled: (e.target as HTMLInputElement).checked });
  });

  container.querySelector<HTMLInputElement>("#set-vol")?.addEventListener("change", (e) => {
    const val = Number((e.target as HTMLInputElement).value) / 100;
    playerController.updateSettings({ default_volume: val });
    playerController.setVolume(val);
    showToast(`Volume padrão salvo em ${Math.round(val * 100)}%`, "success", 1800);
  });

  container.querySelector<HTMLInputElement>("#set-autoplay")?.addEventListener("change", (e) => {
    playerController.updateSettings({ autoplay_next: (e.target as HTMLInputElement).checked });
  });

  container.querySelector<HTMLSelectElement>("#set-repeat")?.addEventListener("change", (e) => {
    const mode = (e.target as HTMLSelectElement).value as RepeatMode;
    playerController.repeatMode = mode;
    playerController.updateSettings({ repeat_mode: mode });
  });

  container.querySelector<HTMLSelectElement>("#set-viz-mode")?.addEventListener("change", (e) => {
    playerController.updateSettings({
      visualizer_mode: (e.target as HTMLSelectElement).value as VisualizerMode,
    });
  });

  container.querySelector<HTMLInputElement>("#set-viz-sens")?.addEventListener("change", (e) => {
    const val = Number((e.target as HTMLInputElement).value) / 100;
    playerController.updateSettings({ visualizer_sensitivity: val });
  });

  container.querySelector("#set-pick-dir")?.addEventListener("click", async () => {
    const folder = await pickMusicFolder();
    if (!folder) return;
    await playerController.updateSettings({ library_directory: folder });
    showToast("Pasta da biblioteca atualizada. Escaneando faixas...", "info");
    const summary = await api.importMusicFolder(folder);
    await playerController.refreshLibrary();
    showToast(`${summary.imported.length} nova(s) faixa(s) importada(s).`, "success");
  });
}
