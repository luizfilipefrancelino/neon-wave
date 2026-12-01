pub mod commands;
pub mod database;
pub mod models;
pub mod services;

use database::repository::Database;
use services::audio::AudioEngine;
use services::storage::StoragePaths;
use tauri::Manager;

pub struct AppState {
    pub db: Database,
    pub audio: AudioEngine,
    pub storage: StoragePaths,
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("Falha ao resolver app_data_dir: {e}"))?;

            let storage = StoragePaths::init(app_data_dir)?;
            let db = Database::open(&storage.db_path)?;

            let initial_volume = db
                .get_last_session()
                .map(|s| s.last_volume)
                .unwrap_or_else(|_| {
                    db.get_settings()
                        .map(|s| s.default_volume)
                        .unwrap_or(0.75)
                });

            let audio = AudioEngine::new(initial_volume);

            app.manage(AppState { db, audio, storage });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Music & Audio
            commands::music::play_track,
            commands::music::pause_audio,
            commands::music::resume_audio,
            commands::music::stop_audio,
            commands::music::seek_audio,
            commands::music::set_volume,
            commands::music::get_playback_state,
            commands::music::get_audio_spectrum,
            // Library, Favorites, History, Search, YouTube
            commands::library::import_music_files,
            commands::library::import_music_folder,
            commands::library::get_tracks,
            commands::library::remove_track_from_library,
            commands::library::toggle_favorite,
            commands::library::get_favorites,
            commands::library::get_history,
            commands::library::record_history_entry,
            commands::library::clear_history,
            commands::library::search_global,
            commands::library::add_youtube_video,
            commands::library::get_youtube_videos,
            commands::library::delete_youtube_video,
            // Playlists
            commands::playlist::create_playlist,
            commands::playlist::get_playlists,
            commands::playlist::rename_playlist,
            commands::playlist::toggle_playlist_favorite,
            commands::playlist::delete_playlist,
            commands::playlist::add_playlist_item,
            commands::playlist::get_playlist_items,
            commands::playlist::remove_playlist_item,
            commands::playlist::reorder_playlist_item,
            // Settings & Session
            commands::settings::get_settings,
            commands::settings::save_settings,
            commands::settings::get_last_session,
            commands::settings::save_last_session,
            commands::settings::get_storage_info,
        ])
        .run(tauri::generate_context!())
        .expect("Erro ao executar aplicação NEON WAVE");
}
