use crate::models::track::{HistoryEntry, ImportSummary, SearchResults, Track, YoutubeVideo};
use crate::services::metadata::extract_track_metadata;
use crate::services::storage::{is_supported_audio, scan_audio_folder, MAX_LIBRARY_TRACKS};
use crate::AppState;
use std::path::PathBuf;
use tauri::State;

#[tauri::command]
pub async fn import_music_files(
    paths: Vec<String>,
    state: State<'_, AppState>,
) -> Result<ImportSummary, String> {
    let current_count = state.db.count_tracks()?;
    let remaining_capacity = MAX_LIBRARY_TRACKS.saturating_sub(current_count);
    if remaining_capacity == 0 {
        return Err(format!(
            "Limite máximo da biblioteca atingido ({MAX_LIBRARY_TRACKS} músicas)."
        ));
    }

    let storage = state.storage.clone();
    let (extracted, mut skipped, mut errors) = tauri::async_runtime::spawn_blocking(move || {
        let mut out = Vec::new();
        let mut sk = 0usize;
        let mut errs = Vec::new();

        for raw in paths {
            if out.len() >= remaining_capacity {
                sk += 1;
                continue;
            }
            let p = PathBuf::from(&raw);
            if !p.is_file() || !is_supported_audio(&p) {
                sk += 1;
                continue;
            }
            match extract_track_metadata(&p, &storage) {
                Ok(track) => out.push(track),
                Err(e) => {
                    if errs.len() < 10 {
                        errs.push(e);
                    }
                }
            }
        }
        (out, sk, errs)
    })
    .await
    .map_err(|e| format!("Falha na importação em segundo plano: {e}"))?;

    let (imported, dup_skipped) = state.db.bulk_upsert_tracks(&extracted)?;
    skipped += dup_skipped;

    if current_count + imported.len() >= MAX_LIBRARY_TRACKS {
        errors.push(format!(
            "Limite de {MAX_LIBRARY_TRACKS} músicas na biblioteca atingido."
        ));
    }

    Ok(ImportSummary {
        imported,
        skipped,
        errors,
    })
}

#[tauri::command]
pub async fn import_music_folder(
    folder_path: String,
    state: State<'_, AppState>,
) -> Result<ImportSummary, String> {
    let folder = PathBuf::from(&folder_path);
    if !folder.is_dir() {
        return Err("Pasta selecionada não é válida.".to_string());
    }

    let current_count = state.db.count_tracks()?;
    let remaining_capacity = MAX_LIBRARY_TRACKS.saturating_sub(current_count);
    if remaining_capacity == 0 {
        return Err(format!(
            "Limite máximo da biblioteca atingido ({MAX_LIBRARY_TRACKS} músicas)."
        ));
    }

    let files = tauri::async_runtime::spawn_blocking(move || {
        scan_audio_folder(&folder, remaining_capacity)
    })
    .await
    .map_err(|e| format!("Falha ao escanear pasta: {e}"))?;

    let paths: Vec<String> = files
        .into_iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect();

    import_music_files(paths, state).await
}

#[tauri::command]
pub fn get_tracks(state: State<'_, AppState>) -> Result<Vec<Track>, String> {
    state.db.get_all_tracks()
}

#[tauri::command]
pub fn remove_track_from_library(
    track_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    // Only removes database entry; never deletes the original file on disk.
    let st = state.audio.get_state();
    if st.track_id.as_deref() == Some(track_id.as_str()) {
        state.audio.stop();
    }
    state.db.delete_track(&track_id)
}

#[tauri::command]
pub fn toggle_favorite(track_id: String, state: State<'_, AppState>) -> Result<bool, String> {
    state.db.toggle_track_favorite(&track_id)
}

#[tauri::command]
pub fn get_favorites(state: State<'_, AppState>) -> Result<Vec<Track>, String> {
    state.db.get_favorite_tracks()
}

#[tauri::command]
pub fn get_history(limit: Option<i64>, state: State<'_, AppState>) -> Result<Vec<HistoryEntry>, String> {
    state.db.get_history(limit.unwrap_or(100))
}

#[tauri::command]
pub fn record_history_entry(
    item_type: String,
    item_id: String,
    title: String,
    subtitle: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    state
        .db
        .record_history(&item_type, &item_id, &title, &subtitle)
}

#[tauri::command]
pub fn clear_history(state: State<'_, AppState>) -> Result<(), String> {
    state.db.clear_history()
}

#[tauri::command]
pub fn search_global(query: String, state: State<'_, AppState>) -> Result<SearchResults, String> {
    state.db.search_global(&query)
}

#[tauri::command]
pub fn add_youtube_video(
    video_id: String,
    url: String,
    title: String,
    state: State<'_, AppState>,
) -> Result<YoutubeVideo, String> {
    state.db.add_youtube_video(&video_id, &url, &title)
}

#[tauri::command]
pub fn get_youtube_videos(state: State<'_, AppState>) -> Result<Vec<YoutubeVideo>, String> {
    state.db.get_youtube_videos()
}

#[tauri::command]
pub fn delete_youtube_video(id: String, state: State<'_, AppState>) -> Result<(), String> {
    state.db.delete_youtube_video(&id)
}
