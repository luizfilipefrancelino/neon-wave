import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  AppSettings,
  HistoryEntry,
  ImportSummary,
  LastSession,
  PlaybackState,
  Playlist,
  PlaylistItem,
  SearchResults,
  Track,
  YoutubeVideo,
} from "../types";

export const api = {
  // Audio Engine
  playTrack: (trackId: string) => invoke<PlaybackState>("play_track", { trackId }),
  pauseAudio: () => invoke<PlaybackState>("pause_audio"),
  resumeAudio: () => invoke<PlaybackState>("resume_audio"),
  stopAudio: () => invoke<PlaybackState>("stop_audio"),
  seekAudio: (positionSecs: number) => invoke<PlaybackState>("seek_audio", { positionSecs }),
  setVolume: (volume: number) => invoke<PlaybackState>("set_volume", { volume }),
  getPlaybackState: () => invoke<PlaybackState>("get_playback_state"),
  getAudioSpectrum: (allowLoopback = false) =>
    invoke<number[]>("get_audio_spectrum", { allowLoopback }),

  // Library & Local Music
  importMusicFiles: (paths: string[]) => invoke<ImportSummary>("import_music_files", { paths }),
  importMusicFolder: (folderPath: string) =>
    invoke<ImportSummary>("import_music_folder", { folderPath }),
  getTracks: () => invoke<Track[]>("get_tracks"),
  removeTrack: (trackId: string) => invoke<void>("remove_track_from_library", { trackId }),
  toggleFavorite: (trackId: string) => invoke<boolean>("toggle_favorite", { trackId }),
  getFavorites: () => invoke<Track[]>("get_favorites"),
  getHistory: (limit = 100) => invoke<HistoryEntry[]>("get_history", { limit }),
  recordHistory: (itemType: "local" | "youtube", itemId: string, title: string, subtitle: string) =>
    invoke<void>("record_history_entry", { itemType, itemId, title, subtitle }),
  clearHistory: () => invoke<void>("clear_history"),
  searchGlobal: (query: string) => invoke<SearchResults>("search_global", { query }),

  // YouTube
  addYoutubeVideo: (videoId: string, url: string, title: string) =>
    invoke<YoutubeVideo>("add_youtube_video", { videoId, url, title }),
  getYoutubeVideos: () => invoke<YoutubeVideo[]>("get_youtube_videos"),
  deleteYoutubeVideo: (id: string) => invoke<void>("delete_youtube_video", { id }),

  // Playlists
  createPlaylist: (name: string, description = "") =>
    invoke<Playlist>("create_playlist", { name, description }),
  getPlaylists: () => invoke<Playlist[]>("get_playlists"),
  renamePlaylist: (playlistId: string, newName: string) =>
    invoke<void>("rename_playlist", { playlistId, newName }),
  togglePlaylistFavorite: (playlistId: string) =>
    invoke<boolean>("toggle_playlist_favorite", { playlistId }),
  deletePlaylist: (playlistId: string) => invoke<void>("delete_playlist", { playlistId }),
  addPlaylistItem: (playlistId: string, itemType: "local" | "youtube", itemId: string) =>
    invoke<void>("add_playlist_item", { playlistId, itemType, itemId }),
  getPlaylistItems: (playlistId: string) =>
    invoke<PlaylistItem[]>("get_playlist_items", { playlistId }),
  removePlaylistItem: (playlistItemId: string) =>
    invoke<void>("remove_playlist_item", { playlistItemId }),
  reorderPlaylistItem: (playlistId: string, playlistItemId: string, direction: number) =>
    invoke<PlaylistItem[]>("reorder_playlist_item", { playlistId, playlistItemId, direction }),

  // Settings & Session
  getSettings: () => invoke<AppSettings>("get_settings"),
  saveSettings: (settings: AppSettings) => invoke<void>("save_settings", { settings }),
  getLastSession: () => invoke<LastSession>("get_last_session"),
  saveLastSession: (session: LastSession) => invoke<void>("save_last_session", { session }),
  getStorageInfo: () => invoke<string>("get_storage_info"),
};

export async function pickMusicFiles(): Promise<string[]> {
  const selected = await open({
    multiple: true,
    directory: false,
    title: "NEON WAVE // Selecionar Músicas Locais",
    filters: [
      {
        name: "Arquivos de Áudio",
        extensions: ["mp3", "wav", "flac", "ogg", "m4a", "aac", "mp4", "aiff"],
      },
    ],
  });
  if (!selected) return [];
  return Array.isArray(selected) ? selected : [selected];
}

export async function pickMusicFolder(): Promise<string | null> {
  const selected = await open({
    multiple: false,
    directory: true,
    title: "NEON WAVE // Selecionar Pasta de Músicas",
  });
  if (!selected || Array.isArray(selected)) return null;
  return selected;
}

export function coverSrc(coverPath: string | null | undefined): string | null {
  if (!coverPath) return null;
  if (coverPath.startsWith("http://") || coverPath.startsWith("https://") || coverPath.startsWith("data:")) {
    return coverPath;
  }
  return convertFileSrc(coverPath);
}

export function formatDuration(secs: number): string {
  if (!Number.isFinite(secs) || secs <= 0) return "0:00";
  const total = Math.floor(secs);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${rem < 10 ? "0" : ""}${rem}`;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
