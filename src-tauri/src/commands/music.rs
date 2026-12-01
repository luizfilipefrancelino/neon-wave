use crate::models::track::PlaybackState;
use crate::AppState;
use std::path::PathBuf;
use tauri::State;

#[tauri::command]
pub fn play_track(track_id: String, state: State<'_, AppState>) -> Result<PlaybackState, String> {
    let track = state
        .db
        .get_track_by_id(&track_id)?
        .ok_or_else(|| "Faixa não encontrada na biblioteca.".to_string())?;

    let path = PathBuf::from(&track.file_path);
    if !path.exists() {
        return Err(format!(
            "Arquivo não encontrado no computador: {}",
            track.file_path
        ));
    }

    state.audio.play(track.id.clone(), path, track.duration)?;
    let _ = state.db.mark_track_played(&track.id);
    let _ = state
        .db
        .record_history("local", &track.id, &track.title, &track.artist);

    Ok(state.audio.get_state())
}

#[tauri::command]
pub fn pause_audio(state: State<'_, AppState>) -> Result<PlaybackState, String> {
    state.audio.pause();
    Ok(state.audio.get_state())
}

#[tauri::command]
pub fn resume_audio(state: State<'_, AppState>) -> Result<PlaybackState, String> {
    state.audio.resume();
    Ok(state.audio.get_state())
}

#[tauri::command]
pub fn stop_audio(state: State<'_, AppState>) -> Result<PlaybackState, String> {
    state.audio.stop();
    Ok(state.audio.get_state())
}

#[tauri::command]
pub fn seek_audio(position_secs: f64, state: State<'_, AppState>) -> Result<PlaybackState, String> {
    state.audio.seek(position_secs)?;
    Ok(state.audio.get_state())
}

#[tauri::command]
pub fn set_volume(volume: f32, state: State<'_, AppState>) -> Result<PlaybackState, String> {
    state.audio.set_volume(volume);
    Ok(state.audio.get_state())
}

#[tauri::command]
pub fn get_playback_state(state: State<'_, AppState>) -> PlaybackState {
    state.audio.get_state()
}

#[tauri::command]
pub fn get_audio_spectrum(
    allow_loopback: Option<bool>,
    state: State<'_, AppState>,
) -> Vec<f32> {
    state.audio.get_spectrum(allow_loopback.unwrap_or(false))
}
