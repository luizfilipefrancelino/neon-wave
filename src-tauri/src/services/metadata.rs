use crate::models::track::Track;
use crate::services::storage::StoragePaths;
use chrono::Utc;
use lofty::file::{AudioFile, TaggedFileExt};
use lofty::probe::Probe;
use lofty::tag::Accessor;
use std::path::Path;
use uuid::Uuid;

pub fn extract_track_metadata(path: &Path, storage: &StoragePaths) -> Result<Track, String> {
    if !path.exists() {
        return Err(format!("Arquivo não encontrado: {}", path.display()));
    }

    let fallback_title = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Faixa Desconhecida")
        .to_string();

    let format = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("AUDIO")
        .to_ascii_uppercase();

    let mut title = fallback_title;
    let mut artist = "Artista Desconhecido".to_string();
    let mut album = "Álbum Desconhecido".to_string();
    let mut duration = 0.0_f64;
    let mut cover_path: Option<String> = None;

    let probe_res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        Probe::open(path).ok().and_then(|p| p.read().ok())
    }));

    if let Ok(Some(tagged_file)) = probe_res {
        duration = tagged_file.properties().duration().as_secs_f64();

        if let Some(tag) = tagged_file
            .primary_tag()
            .or_else(|| tagged_file.first_tag())
        {
            if let Some(t) = tag.title() {
                let s = t.trim();
                if !s.is_empty() {
                    title = s.to_string();
                }
            }
            if let Some(a) = tag.artist() {
                let s = a.trim();
                if !s.is_empty() {
                    artist = s.to_string();
                }
            }
            if let Some(al) = tag.album() {
                let s = al.trim();
                if !s.is_empty() {
                    album = s.to_string();
                }
            }
            if let Some(pic) = tag.pictures().first() {
                let mime = pic.mime_type().map(|m| m.as_str());
                if let Ok(saved) = storage.save_cover_bytes(pic.data(), mime) {
                    cover_path = Some(saved);
                }
            }
        }
    }

    Ok(Track {
        id: Uuid::new_v4().to_string(),
        title,
        artist,
        album,
        duration,
        format,
        file_path: path.to_string_lossy().to_string(),
        cover_path,
        is_favorite: false,
        play_count: 0,
        added_at: Utc::now().to_rfc3339(),
        last_played_at: None,
    })
}
