use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Track {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration: f64,
    pub format: String,
    pub file_path: String,
    pub cover_path: Option<String>,
    pub is_favorite: bool,
    pub play_count: i64,
    pub added_at: String,
    pub last_played_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YoutubeVideo {
    pub id: String,
    pub video_id: String,
    pub url: String,
    pub title: String,
    pub thumbnail_url: String,
    pub added_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryEntry {
    pub id: i64,
    pub item_type: String, // "local" | "youtube"
    pub item_id: String,
    pub title: String,
    pub subtitle: String,
    pub played_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlaybackState {
    pub track_id: Option<String>,
    pub is_playing: bool,
    pub is_paused: bool,
    pub is_finished: bool,
    pub position_secs: f64,
    pub duration_secs: f64,
    pub volume: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportSummary {
    pub imported: Vec<Track>,
    pub skipped: usize,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchResults {
    pub tracks: Vec<Track>,
    pub artists: Vec<String>,
    pub albums: Vec<String>,
    pub playlists: Vec<crate::models::playlist::Playlist>,
    pub youtube_videos: Vec<YoutubeVideo>,
}
