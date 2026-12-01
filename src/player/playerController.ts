import { api, pickMusicFiles, pickMusicFolder } from "../services/api";
import { showToast } from "../components/toast";
import { neonVisualizer } from "./visualizer";
import type {
  AppSettings,
  AppView,
  HistoryEntry,
  PlaybackState,
  Playlist,
  RepeatMode,
  Track,
  YoutubeVideo,
} from "../types";

type Listener = () => void;

class PlayerController {
  tracks: Track[] = [];
  playlists: Playlist[] = [];
  youtubeVideos: YoutubeVideo[] = [];
  history: HistoryEntry[] = [];
  settings: AppSettings = {
    theme: "night-city",
    fx_intensity: "high",
    glitch_enabled: true,
    animations_enabled: true,
    default_volume: 0.75,
    library_directory: "",
    autoplay_next: true,
    shuffle_default: false,
    repeat_mode: "off",
    visualizer_mode: "dual",
    visualizer_sensitivity: 1.25,
    right_panel_open: true,
  };

  currentView: AppView = "home";
  searchQuery = "";
  selectedPlaylistId: string | null = null;

  queue: Track[] = [];
  queueIndex = -1;
  activeQueueLabel = "Biblioteca Local";

  currentTrack: Track | null = null;
  playback: PlaybackState = {
    track_id: null,
    is_playing: false,
    is_paused: false,
    is_finished: false,
    position_secs: 0,
    duration_secs: 0,
    volume: 0.75,
  };

  shuffle = false;
  repeatMode: RepeatMode = "off";
  rightPanelOpen = true;
  expandedPlayerOpen = false;
  activeYoutubeVideo: YoutubeVideo | null = null;
  youtubePlaying = false;
  youtubeMaximized = false;

  private listeners = new Set<Listener>();
  private stateListeners = new Set<Listener>();
  private pollInterval: number | null = null;
  private handlingFinish = false;
  private sessionSaveTimer: number | null = null;

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  subscribePlayback(fn: Listener): () => void {
    this.stateListeners.add(fn);
    return () => this.stateListeners.delete(fn);
  }

  notifyAll(): void {
    for (const fn of this.listeners) fn();
    for (const fn of this.stateListeners) fn();
  }

  notifyPlaybackOnly(): void {
    for (const fn of this.stateListeners) fn();
  }

  async init(): Promise<void> {
    try {
      const [settings, session, tracks, playlists, ytVideos, history] = await Promise.all([
        api.getSettings(),
        api.getLastSession(),
        api.getTracks(),
        api.getPlaylists(),
        api.getYoutubeVideos(),
        api.getHistory(80),
      ]);

      this.settings = settings;
      this.tracks = tracks;
      this.playlists = playlists;
      this.youtubeVideos = ytVideos;
      this.history = history;

      this.shuffle = settings.shuffle_default;
      this.repeatMode = settings.repeat_mode;
      this.rightPanelOpen = settings.right_panel_open;
      this.applySettingsToDOM();

      const startVol =
        Number.isFinite(session.last_volume) && session.last_volume >= 0
          ? session.last_volume
          : settings.default_volume;
      this.playback.volume = startVol;
      await api.setVolume(startVol);

      if (tracks.length > 0) {
        this.queue = [...tracks];
        if (session.last_track_id) {
          const foundIdx = tracks.findIndex((t) => t.id === session.last_track_id);
          if (foundIdx >= 0) {
            this.queueIndex = foundIdx;
            this.currentTrack = tracks[foundIdx];
            this.playback.track_id = this.currentTrack.id;
            this.playback.duration_secs = this.currentTrack.duration;
          }
        }
      }

      if (session.last_youtube_video_id) {
        const yt = ytVideos.find((v) => v.video_id === session.last_youtube_video_id);
        if (yt) this.activeYoutubeVideo = yt;
      }

      this.startPolling();
      this.notifyAll();
    } catch (err) {
      showToast(`Erro ao inicializar sistema: ${String(err)}`, "error");
    }
  }

  applySettingsToDOM(): void {
    document.body.dataset.theme = this.settings.theme;
    document.body.dataset.fx = this.settings.fx_intensity;
    document.body.dataset.glitch = String(this.settings.glitch_enabled);
    document.body.dataset.animations = String(this.settings.animations_enabled);
    neonVisualizer.setConfig(this.settings.visualizer_mode, this.settings.visualizer_sensitivity);
  }

  private startPolling(): void {
    if (this.pollInterval !== null) return;
    this.pollInterval = window.setInterval(async () => {
      try {
        const st = await api.getPlaybackState();
        const prevPlaying = this.playback.is_playing;
        this.playback = st;
        neonVisualizer.setPlaying(st.is_playing);

        if (st.is_finished && !this.handlingFinish && this.currentTrack) {
          this.handlingFinish = true;
          await this.handleTrackFinished();
          this.handlingFinish = false;
        } else if (st.is_playing || prevPlaying !== st.is_playing) {
          this.notifyPlaybackOnly();
        }
      } catch {
        // Ignore transient IPC polling error
      }
    }, 260);
  }

  private async handleTrackFinished(): Promise<void> {
    this.playback.is_finished = false;
    if (this.repeatMode === "one" && this.currentTrack) {
      await this.playTrack(this.currentTrack, this.queue, this.activeQueueLabel);
      return;
    }
    if (this.settings.autoplay_next && this.hasNextTrack()) {
      await this.nextTrack(true);
      return;
    }

    // No next track available: cleanly stop playback without attempting to advance
    this.playback.is_playing = false;
    this.playback.is_paused = false;
    neonVisualizer.setPlaying(false);
    this.notifyAll();
  }

  scheduleSessionSave(): void {
    if (this.sessionSaveTimer !== null) {
      window.clearTimeout(this.sessionSaveTimer);
    }
    this.sessionSaveTimer = window.setTimeout(() => {
      api
        .saveLastSession({
          last_track_id: this.currentTrack?.id ?? null,
          last_position_secs: this.playback.position_secs,
          last_volume: this.playback.volume,
          last_view: this.currentView,
          last_youtube_video_id: this.activeYoutubeVideo?.video_id ?? null,
        })
        .catch(() => {});
    }, 500);
  }

  setView(view: AppView): void {
    this.currentView = view;
    this.expandedPlayerOpen = false;
    this.scheduleSessionSave();
    this.notifyAll();
  }

  setSearchQuery(query: string): void {
    this.searchQuery = query;
    if (query.trim().length > 0 && this.currentView !== "search") {
      this.currentView = "search";
    }
    this.notifyAll();
  }

  toggleRightPanel(): void {
    this.rightPanelOpen = !this.rightPanelOpen;
    this.settings.right_panel_open = this.rightPanelOpen;
    api.saveSettings(this.settings).catch(() => {});
    this.notifyAll();
  }

  toggleExpandedPlayer(): void {
    this.expandedPlayerOpen = !this.expandedPlayerOpen;
    this.notifyAll();
  }

  async refreshLibrary(): Promise<void> {
    const [tracks, playlists, ytVideos, history] = await Promise.all([
      api.getTracks(),
      api.getPlaylists(),
      api.getYoutubeVideos(),
      api.getHistory(80),
    ]);
    this.tracks = tracks;
    this.playlists = playlists;
    this.youtubeVideos = ytVideos;
    this.history = history;

    if (this.currentTrack) {
      const updated = tracks.find((t) => t.id === this.currentTrack?.id);
      if (updated) this.currentTrack = updated;
    }
    this.notifyAll();
  }

  async importFiles(): Promise<void> {
    try {
      const paths = await pickMusicFiles();
      if (paths.length === 0) return;
      showToast(`Importando ${paths.length} arquivo(s)...`, "info");
      const summary = await api.importMusicFiles(paths);
      await this.refreshLibrary();
      if (summary.imported.length > 0) {
        showToast(
          `${summary.imported.length} música(s) adicionada(s) à biblioteca.`,
          "success"
        );
      } else if (summary.skipped > 0) {
        showToast("As faixas selecionadas já estão na biblioteca.", "info");
      }
      if (summary.errors.length > 0) {
        showToast(summary.errors[0], "error");
      }
    } catch (err) {
      showToast(`Falha ao importar músicas: ${String(err)}`, "error");
    }
  }

  async importFolder(): Promise<void> {
    try {
      const folder = await pickMusicFolder();
      if (!folder) return;
      showToast("Escaneando pasta de músicas...", "info");
      const summary = await api.importMusicFolder(folder);
      this.settings.library_directory = folder;
      await api.saveSettings(this.settings);
      await this.refreshLibrary();
      showToast(
        `Pasta escaneada: ${summary.imported.length} nova(s), ${summary.skipped} já existente(s).`,
        "success"
      );
      if (summary.errors.length > 0) {
        showToast(`Avisos: ${summary.errors.length} arquivo(s) ignorado(s).`, "error");
      }
    } catch (err) {
      showToast(`Falha ao importar pasta: ${String(err)}`, "error");
    }
  }

  async playTrack(track: Track, newQueue?: Track[], queueLabel?: string): Promise<void> {
    try {
      if (newQueue && newQueue.length > 0) {
        this.queue = [...newQueue];
        this.activeQueueLabel = queueLabel ?? "Fila Atual";
      } else if (this.queue.length === 0) {
        this.queue = [...this.tracks];
      }

      const idx = this.queue.findIndex((t) => t.id === track.id);
      if (idx >= 0) {
        this.queueIndex = idx;
      } else {
        this.queue.unshift(track);
        this.queueIndex = 0;
      }

      this.currentTrack = track;
      this.youtubePlaying = false;
      neonVisualizer.setYoutubeActive(false);
      const st = await api.playTrack(track.id);
      this.playback = st;
      neonVisualizer.setPlaying(true);
      this.history = await api.getHistory(80);
      this.scheduleSessionSave();
      this.notifyAll();
    } catch (err) {
      showToast(String(err), "error");
    }
  }

  async togglePlayPause(): Promise<void> {
    if (!this.currentTrack) {
      if (this.tracks.length > 0) {
        await this.playTrack(this.tracks[0], this.tracks, "Biblioteca Local");
      } else {
        showToast("Importe músicas locais para iniciar a reprodução.", "info");
      }
      return;
    }

    try {
      if (this.playback.is_playing) {
        this.playback = await api.pauseAudio();
        neonVisualizer.setPlaying(false);
      } else if (this.playback.is_paused) {
        this.playback = await api.resumeAudio();
        neonVisualizer.setPlaying(true);
      } else {
        await this.playTrack(this.currentTrack, this.queue, this.activeQueueLabel);
        return;
      }
      this.notifyAll();
    } catch (err) {
      showToast(String(err), "error");
    }
  }

  hasNextTrack(): boolean {
    if (this.queue.length <= 1) return false;
    if (this.shuffle || this.repeatMode === "all") return true;
    return this.queueIndex >= 0 && this.queueIndex + 1 < this.queue.length;
  }

  hasPrevTrack(): boolean {
    if (this.queue.length <= 1) return false;
    if (this.repeatMode === "all") return true;
    return this.queueIndex > 0;
  }

  async nextTrack(autoTriggered = false): Promise<void> {
    if (!this.hasNextTrack()) {
      this.playback.is_playing = false;
      this.playback.is_finished = false;
      neonVisualizer.setPlaying(false);
      if (!autoTriggered) {
        showToast("Não há próxima música na fila.", "info", 1800);
      }
      this.notifyAll();
      return;
    }

    let nextIdx: number;
    if (this.shuffle && this.queue.length > 1) {
      do {
        nextIdx = Math.floor(Math.random() * this.queue.length);
      } while (nextIdx === this.queueIndex);
    } else {
      nextIdx = this.queueIndex + 1;
      if (nextIdx >= this.queue.length) {
        if (this.repeatMode === "all") {
          nextIdx = 0;
        } else {
          this.playback.is_playing = false;
          this.playback.is_finished = false;
          neonVisualizer.setPlaying(false);
          this.notifyAll();
          return;
        }
      }
    }

    this.queueIndex = nextIdx;
    await this.playTrack(this.queue[nextIdx]);
  }

  async prevTrack(): Promise<void> {
    if (this.queue.length === 0) return;
    if (this.playback.position_secs > 4 && this.currentTrack) {
      await this.seek(0);
      return;
    }
    if (!this.hasPrevTrack()) {
      showToast("Você já está na primeira música da fila.", "info", 1800);
      return;
    }
    let prevIdx = this.queueIndex - 1;
    if (prevIdx < 0) prevIdx = this.queue.length - 1;
    this.queueIndex = prevIdx;
    await this.playTrack(this.queue[prevIdx]);
  }

  async seek(secs: number): Promise<void> {
    try {
      this.playback = await api.seekAudio(secs);
      this.notifyPlaybackOnly();
    } catch (err) {
      showToast(String(err), "error");
    }
  }

  async setVolume(volume: number): Promise<void> {
    const clamped = Math.max(0, Math.min(1, volume));
    this.playback.volume = clamped;
    try {
      await api.setVolume(clamped);
      this.scheduleSessionSave();
      this.notifyPlaybackOnly();
    } catch {
      // Ignore
    }
  }

  toggleShuffle(): void {
    this.shuffle = !this.shuffle;
    this.settings.shuffle_default = this.shuffle;
    api.saveSettings(this.settings).catch(() => {});
    showToast(this.shuffle ? "Modo aleatório ATIVADO" : "Modo aleatório DESATIVADO", "info", 1800);
    this.notifyAll();
  }

  cycleRepeat(): void {
    const order: RepeatMode[] = ["off", "all", "one"];
    const next = order[(order.indexOf(this.repeatMode) + 1) % order.length];
    this.repeatMode = next;
    this.settings.repeat_mode = next;
    api.saveSettings(this.settings).catch(() => {});
    const labels: Record<RepeatMode, string> = {
      off: "Repetição DESATIVADA",
      all: "Repetir PLAYLIST",
      one: "Repetir FAIXA ATUAL",
    };
    showToast(labels[next], "info", 1800);
    this.notifyAll();
  }

  async toggleFavorite(trackId: string): Promise<void> {
    try {
      const next = await api.toggleFavorite(trackId);
      const t = this.tracks.find((x) => x.id === trackId);
      if (t) t.is_favorite = next;
      if (this.currentTrack?.id === trackId) {
        this.currentTrack.is_favorite = next;
      }
      showToast(next ? "Adicionada aos Favoritos" : "Removida dos Favoritos", "success", 1800);
      this.notifyAll();
    } catch (err) {
      showToast(String(err), "error");
    }
  }

  async removeTrack(trackId: string): Promise<void> {
    try {
      await api.removeTrack(trackId);
      if (this.currentTrack?.id === trackId) {
        this.currentTrack = null;
        this.playback.is_playing = false;
        neonVisualizer.setPlaying(false);
      }
      this.queue = this.queue.filter((t) => t.id !== trackId);
      await this.refreshLibrary();
      showToast("Faixa removida da biblioteca (arquivo preservado no PC).", "info");
    } catch (err) {
      showToast(String(err), "error");
    }
  }

  async playYoutubeVideo(video: YoutubeVideo): Promise<void> {
    // Pause local audio so YouTube audio plays cleanly without overlap
    if (this.playback.is_playing) {
      await api.pauseAudio();
      this.playback.is_playing = false;
      neonVisualizer.setPlaying(false);
    }
    this.activeYoutubeVideo = video;
    this.youtubePlaying = true;
    neonVisualizer.setYoutubeActive(true);
    this.currentView = "youtube";
    await api.recordHistory("youtube", video.id, video.title, "YouTube Stream").catch(() => {});
    this.history = await api.getHistory(80).catch(() => this.history);
    this.scheduleSessionSave();
    this.notifyAll();
  }

  stopYoutubePlayback(): void {
    this.youtubePlaying = false;
    neonVisualizer.setYoutubeActive(false);
    this.notifyAll();
  }

  async updateSettings(patch: Partial<AppSettings>): Promise<void> {
    this.settings = { ...this.settings, ...patch };
    this.applySettingsToDOM();
    try {
      await api.saveSettings(this.settings);
      this.notifyAll();
    } catch (err) {
      showToast(`Erro ao salvar configurações: ${String(err)}`, "error");
    }
  }
}

export const playerController = new PlayerController();
