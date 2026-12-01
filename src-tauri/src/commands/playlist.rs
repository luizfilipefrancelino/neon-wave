use crate::models::playlist::{Playlist, PlaylistItem};
use crate::AppState;
use tauri::State;

#[tauri::command]
pub fn create_playlist(
    name: String,
    description: Option<String>,
    state: State<'_, AppState>,
) -> Result<Playlist, String> {
    state
        .db
        .create_playlist(&name, description.as_deref().unwrap_or(""))
}

#[tauri::command]
pub fn get_playlists(state: State<'_, AppState>) -> Result<Vec<Playlist>, String> {
    state.db.get_playlists()
}

#[tauri::command]
pub fn rename_playlist(
    playlist_id: String,
    new_name: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    state.db.rename_playlist(&playlist_id, &new_name)
}

#[tauri::command]
pub fn toggle_playlist_favorite(
    playlist_id: String,
    state: State<'_, AppState>,
) -> Result<bool, String> {
    state.db.toggle_playlist_favorite(&playlist_id)
}

#[tauri::command]
pub fn delete_playlist(playlist_id: String, state: State<'_, AppState>) -> Result<(), String> {
    state.db.delete_playlist(&playlist_id)
}

#[tauri::command]
pub fn add_playlist_item(
    playlist_id: String,
    item_type: String,
    item_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    state.db.add_playlist_item(&playlist_id, &item_type, &item_id)
}

#[tauri::command]
pub fn get_playlist_items(
    playlist_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<PlaylistItem>, String> {
    state.db.get_playlist_items(&playlist_id)
}

#[tauri::command]
pub fn remove_playlist_item(
    playlist_item_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    state.db.remove_playlist_item(&playlist_item_id)
}

#[tauri::command]
pub fn reorder_playlist_item(
    playlist_id: String,
    playlist_item_id: String,
    direction: i64,
    state: State<'_, AppState>,
) -> Result<Vec<PlaylistItem>, String> {
    state
        .db
        .reorder_playlist_item(&playlist_id, &playlist_item_id, direction)
}
