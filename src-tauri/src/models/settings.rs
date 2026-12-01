use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub theme: String,                // "night-city" | "netrunner-cyan" | "arasaka-crimson"
    pub fx_intensity: String,         // "low" | "medium" | "high"
    pub glitch_enabled: bool,
    pub animations_enabled: bool,
    pub default_volume: f32,          // 0.0..=1.0
    pub library_directory: String,
    pub autoplay_next: bool,
    pub shuffle_default: bool,
    pub repeat_mode: String,          // "off" | "one" | "all"
    pub visualizer_mode: String,      // "bars" | "wave" | "dual"
    pub visualizer_sensitivity: f32,  // 0.5..=2.0
    pub right_panel_open: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "night-city".to_string(),
            fx_intensity: "high".to_string(),
            glitch_enabled: true,
            animations_enabled: true,
            default_volume: 0.75,
            library_directory: String::new(),
            autoplay_next: true,
            shuffle_default: false,
            repeat_mode: "off".to_string(),
            visualizer_mode: "dual".to_string(),
            visualizer_sensitivity: 1.25,
            right_panel_open: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct LastSession {
    pub last_track_id: Option<String>,
    pub last_position_secs: f64,
    pub last_volume: f32,
    pub last_view: String,
    pub last_youtube_video_id: Option<String>,
}
