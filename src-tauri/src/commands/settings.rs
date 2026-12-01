use crate::models::settings::{AppSettings, LastSession};
use crate::AppState;
use tauri::State;

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    state.db.get_settings()
}

#[tauri::command]
pub fn save_settings(settings: AppSettings, state: State<'_, AppState>) -> Result<(), String> {
    state.db.save_settings(&settings)
}

#[tauri::command]
pub fn get_last_session(state: State<'_, AppState>) -> Result<LastSession, String> {
    state.db.get_last_session()
}

#[tauri::command]
pub fn save_last_session(session: LastSession, state: State<'_, AppState>) -> Result<(), String> {
    state.db.save_last_session(&session)
}

#[tauri::command]
pub fn get_storage_info(state: State<'_, AppState>) -> String {
    state.storage.data_dir.to_string_lossy().to_string()
}
