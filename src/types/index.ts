export type AppView =
  | "home"
  | "library"
  | "local"
  | "youtube"
  | "visualizer"
  | "playlists"
  | "favorites"
  | "history"
  | "search"
  | "settings";

export type RepeatMode = "off" | "one" | "all";
export type VisualizerMode = "bars" | "wave" | "dual" | "capri";

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  format: string;
  file_path: string;
  cover_path: string | null;
  is_favorite: boolean;
  play_count: number;
  added_at: string;
  last_played_at: string | null;
}

export interface YoutubeVideo {
  id: string;
  video_id: string;
  url: string;
  title: string;
  thumbnail_url: string;
  added_at: string;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  is_favorite: boolean;
  created_at: string;
  updated_at: string;
  item_count: number;
}

export interface PlaylistItem {
  id: string;
  playlist_id: string;
  item_type: "local" | "youtube";
  item_id: string;
  position: number;
  added_at: string;
  title: string;
  subtitle: string;
  duration: number;
  cover_or_thumb: string | null;
  extra_url: string | null;
}

export interface HistoryEntry {
  id: number;
  item_type: "local" | "youtube";
  item_id: string;
  title: string;
  subtitle: string;
  played_at: string;
}

export interface PlaybackState {
  track_id: string | null;
  is_playing: boolean;
  is_paused: boolean;
  is_finished: boolean;
  position_secs: number;
  duration_secs: number;
  volume: number;
}

export interface ImportSummary {
  imported: Track[];
  skipped: number;
  errors: string[];
}

export interface SearchResults {
  tracks: Track[];
  artists: string[];
  albums: string[];
  playlists: Playlist[];
  youtube_videos: YoutubeVideo[];
}

export interface AppSettings {
  theme: "night-city" | "netrunner-cyan" | "arasaka-crimson";
  fx_intensity: "low" | "medium" | "high";
  glitch_enabled: boolean;
  animations_enabled: boolean;
  default_volume: number;
  library_directory: string;
  autoplay_next: boolean;
  shuffle_default: boolean;
  repeat_mode: RepeatMode;
  visualizer_mode: VisualizerMode;
  visualizer_sensitivity: number;
  right_panel_open: boolean;
}

export interface LastSession {
  last_track_id: string | null;
  last_position_secs: number;
  last_volume: number;
  last_view: string;
  last_youtube_video_id: string | null;
}
