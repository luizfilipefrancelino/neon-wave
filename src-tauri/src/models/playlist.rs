use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Playlist {
    pub id: String,
    pub name: String,
    pub description: String,
    pub is_favorite: bool,
    pub created_at: String,
    pub updated_at: String,
    pub item_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlaylistItem {
    pub id: String,
    pub playlist_id: String,
    pub item_type: String, // "local" | "youtube"
    pub item_id: String,
    pub position: i64,
    pub added_at: String,
    pub title: String,
    pub subtitle: String,
    pub duration: f64,
    pub cover_or_thumb: Option<String>,
    pub extra_url: Option<String>,
}
