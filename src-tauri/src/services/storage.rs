use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

pub const SUPPORTED_EXTENSIONS: &[&str] = &["mp3", "wav", "flac", "ogg", "m4a", "aac", "mp4", "aiff"];
pub const MAX_LIBRARY_TRACKS: usize = 10_000;

#[derive(Debug, Clone)]
pub struct StoragePaths {
    pub data_dir: PathBuf,
    pub db_path: PathBuf,
    pub covers_dir: PathBuf,
}

impl StoragePaths {
    pub fn init(base_dir: PathBuf) -> Result<Self, String> {
        fs::create_dir_all(&base_dir)
            .map_err(|e| format!("Erro ao criar diretório de dados: {e}"))?;
        let covers_dir = base_dir.join("covers");
        fs::create_dir_all(&covers_dir)
            .map_err(|e| format!("Erro ao criar diretório de capas: {e}"))?;
        let db_path = base_dir.join("neon_wave.db");

        Ok(Self {
            data_dir: base_dir,
            db_path,
            covers_dir,
        })
    }

    pub fn save_cover_bytes(&self, bytes: &[u8], mime_hint: Option<&str>) -> Result<String, String> {
        let mut hasher = Sha256::new();
        hasher.update(bytes);
        let hash = hex::encode(hasher.finalize());
        let ext = match mime_hint.unwrap_or("") {
            m if m.contains("png") => "png",
            m if m.contains("webp") => "webp",
            _ => "jpg",
        };
        let filename = format!("{}.{ext}", &hash[..24]);
        let path = self.covers_dir.join(filename);
        if !path.exists() {
            fs::write(&path, bytes).map_err(|e| format!("Falha ao salvar capa: {e}"))?;
        }
        Ok(path.to_string_lossy().to_string())
    }
}

pub fn is_supported_audio(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| SUPPORTED_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

pub fn scan_audio_folder(folder: &Path, limit: usize) -> Vec<PathBuf> {
    let mut files = Vec::new();
    let cap = limit.min(MAX_LIBRARY_TRACKS);
    for entry in WalkDir::new(folder)
        .follow_links(true)
        .max_depth(12)
        .into_iter()
        .flatten()
    {
        if files.len() >= cap {
            break;
        }
        let p = entry.path();
        if p.is_file() && is_supported_audio(p) {
            files.push(p.to_path_buf());
        }
    }
    files
}
