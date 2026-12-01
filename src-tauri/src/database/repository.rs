use crate::models::playlist::{Playlist, PlaylistItem};
use crate::models::settings::{AppSettings, LastSession};
use crate::models::track::{HistoryEntry, SearchResults, Track, YoutubeVideo};
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::BTreeSet;
use std::path::Path;
use std::sync::Mutex;
use uuid::Uuid;

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn open(db_path: &Path) -> Result<Self, String> {
        let conn = Connection::open(db_path)
            .map_err(|e| format!("Falha ao abrir banco SQLite: {e}"))?;

        conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")
            .map_err(|e| format!("Falha ao configurar PRAGMA SQLite: {e}"))?;

        let db = Self {
            conn: Mutex::new(conn),
        };
        db.init_schema()?;
        Ok(db)
    }

    fn init_schema(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS tracks (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                album TEXT NOT NULL,
                duration REAL NOT NULL DEFAULT 0,
                format TEXT NOT NULL,
                file_path TEXT NOT NULL UNIQUE,
                cover_path TEXT,
                is_favorite INTEGER NOT NULL DEFAULT 0,
                play_count INTEGER NOT NULL DEFAULT 0,
                added_at TEXT NOT NULL,
                last_played_at TEXT
            );

            CREATE TABLE IF NOT EXISTS youtube_videos (
                id TEXT PRIMARY KEY,
                video_id TEXT NOT NULL UNIQUE,
                url TEXT NOT NULL,
                title TEXT NOT NULL,
                thumbnail_url TEXT NOT NULL,
                added_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS playlists (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                is_favorite INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS playlist_items (
                id TEXT PRIMARY KEY,
                playlist_id TEXT NOT NULL,
                item_type TEXT NOT NULL,
                item_id TEXT NOT NULL,
                position INTEGER NOT NULL,
                added_at TEXT NOT NULL,
                FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                item_type TEXT NOT NULL,
                item_id TEXT NOT NULL,
                title TEXT NOT NULL,
                subtitle TEXT NOT NULL,
                played_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS kv_store (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_tracks_title ON tracks(title);
            CREATE INDEX IF NOT EXISTS idx_tracks_artist ON tracks(artist);
            CREATE INDEX IF NOT EXISTS idx_playlist_items_pid ON playlist_items(playlist_id, position);
            CREATE INDEX IF NOT EXISTS idx_history_played_at ON history(played_at DESC);
            ",
        )
        .map_err(|e| format!("Falha ao inicializar schema SQLite: {e}"))?;

        Ok(())
    }

    // ==================== TRACKS ====================

    pub fn upsert_track(&self, track: &Track) -> Result<bool, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let existing: Option<String> = conn
            .query_row(
                "SELECT id FROM tracks WHERE file_path = ?1",
                params![track.file_path],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if existing.is_some() {
            return Ok(false);
        }

        conn.execute(
            "INSERT INTO tracks (id, title, artist, album, duration, format, file_path, cover_path, is_favorite, play_count, added_at, last_played_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![
                track.id,
                track.title,
                track.artist,
                track.album,
                track.duration,
                track.format,
                track.file_path,
                track.cover_path,
                if track.is_favorite { 1 } else { 0 },
                track.play_count,
                track.added_at,
                track.last_played_at,
            ],
        )
        .map_err(|e| format!("Erro ao inserir música: {e}"))?;

        Ok(true)
    }

    pub fn count_tracks(&self) -> Result<usize, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM tracks", [], |row| row.get(0))
            .map_err(|e| e.to_string())?;
        Ok(count.max(0) as usize)
    }

    /// High-throughput single-transaction batch insert for importing up to 10,000 tracks smoothly.
    pub fn bulk_upsert_tracks(&self, tracks: &[Track]) -> Result<(Vec<Track>, usize), String> {
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn
            .transaction()
            .map_err(|e| format!("Falha ao iniciar transação SQLite: {e}"))?;

        let mut inserted = Vec::with_capacity(tracks.len());
        let mut skipped = 0usize;

        {
            let mut stmt = tx
                .prepare_cached(
                    "INSERT OR IGNORE INTO tracks (id, title, artist, album, duration, format, file_path, cover_path, is_favorite, play_count, added_at, last_played_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                )
                .map_err(|e| e.to_string())?;

            for track in tracks {
                let changed = stmt
                    .execute(params![
                        track.id,
                        track.title,
                        track.artist,
                        track.album,
                        track.duration,
                        track.format,
                        track.file_path,
                        track.cover_path,
                        if track.is_favorite { 1 } else { 0 },
                        track.play_count,
                        track.added_at,
                        track.last_played_at,
                    ])
                    .map_err(|e| format!("Erro ao inserir música em lote: {e}"))?;

                if changed > 0 {
                    inserted.push(track.clone());
                } else {
                    skipped += 1;
                }
            }
        }

        tx.commit()
            .map_err(|e| format!("Falha ao confirmar transação SQLite: {e}"))?;

        Ok((inserted, skipped))
    }

    pub fn get_all_tracks(&self) -> Result<Vec<Track>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, title, artist, album, duration, format, file_path, cover_path, is_favorite, play_count, added_at, last_played_at
                 FROM tracks ORDER BY added_at DESC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| Self::row_to_track(row))
            .map_err(|e| e.to_string())?;

        let mut tracks = Vec::new();
        for row in rows {
            tracks.push(row.map_err(|e| e.to_string())?);
        }
        Ok(tracks)
    }

    pub fn get_track_by_id(&self, id: &str) -> Result<Option<Track>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, title, artist, album, duration, format, file_path, cover_path, is_favorite, play_count, added_at, last_played_at
             FROM tracks WHERE id = ?1",
            params![id],
            |row| Self::row_to_track(row),
        )
        .optional()
        .map_err(|e| e.to_string())
    }

    pub fn delete_track(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM playlist_items WHERE item_type = 'local' AND item_id = ?1",
            params![id],
        )
        .map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM tracks WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn toggle_track_favorite(&self, id: &str) -> Result<bool, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let current: i64 = conn
            .query_row(
                "SELECT is_favorite FROM tracks WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .map_err(|e| format!("Música não encontrada: {e}"))?;
        let next = if current == 0 { 1 } else { 0 };
        conn.execute(
            "UPDATE tracks SET is_favorite = ?1 WHERE id = ?2",
            params![next, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(next == 1)
    }

    pub fn get_favorite_tracks(&self) -> Result<Vec<Track>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, title, artist, album, duration, format, file_path, cover_path, is_favorite, play_count, added_at, last_played_at
                 FROM tracks WHERE is_favorite = 1 ORDER BY title COLLATE NOCASE ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| Self::row_to_track(row))
            .map_err(|e| e.to_string())?;
        let mut tracks = Vec::new();
        for row in rows {
            tracks.push(row.map_err(|e| e.to_string())?);
        }
        Ok(tracks)
    }

    pub fn mark_track_played(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "UPDATE tracks SET play_count = play_count + 1, last_played_at = ?1 WHERE id = ?2",
            params![now, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    fn row_to_track(row: &rusqlite::Row<'_>) -> rusqlite::Result<Track> {
        Ok(Track {
            id: row.get(0)?,
            title: row.get(1)?,
            artist: row.get(2)?,
            album: row.get(3)?,
            duration: row.get(4)?,
            format: row.get(5)?,
            file_path: row.get(6)?,
            cover_path: row.get(7)?,
            is_favorite: row.get::<_, i64>(8)? != 0,
            play_count: row.get(9)?,
            added_at: row.get(10)?,
            last_played_at: row.get(11)?,
        })
    }

    // ==================== YOUTUBE VIDEOS ====================

    pub fn add_youtube_video(
        &self,
        video_id: &str,
        url: &str,
        title: &str,
    ) -> Result<YoutubeVideo, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let existing: Option<YoutubeVideo> = conn
            .query_row(
                "SELECT id, video_id, url, title, thumbnail_url, added_at FROM youtube_videos WHERE video_id = ?1",
                params![video_id],
                |row| {
                    Ok(YoutubeVideo {
                        id: row.get(0)?,
                        video_id: row.get(1)?,
                        url: row.get(2)?,
                        title: row.get(3)?,
                        thumbnail_url: row.get(4)?,
                        added_at: row.get(5)?,
                    })
                },
            )
            .optional()
            .map_err(|e| e.to_string())?;

        if let Some(mut v) = existing {
            if !title.is_empty() && v.title != title {
                conn.execute(
                    "UPDATE youtube_videos SET title = ?1 WHERE id = ?2",
                    params![title, v.id],
                )
                .map_err(|e| e.to_string())?;
                v.title = title.to_string();
            }
            return Ok(v);
        }

        let thumbnail_url = if video_id.starts_with("playlist:") {
            String::new()
        } else {
            let raw_vid = video_id.split("::").next().unwrap_or(video_id);
            format!("https://i.ytimg.com/vi/{raw_vid}/hqdefault.jpg")
        };

        let video = YoutubeVideo {
            id: Uuid::new_v4().to_string(),
            video_id: video_id.to_string(),
            url: url.to_string(),
            title: if title.trim().is_empty() {
                format!("YouTube // {video_id}")
            } else {
                title.trim().to_string()
            },
            thumbnail_url,
            added_at: Utc::now().to_rfc3339(),
        };

        conn.execute(
            "INSERT INTO youtube_videos (id, video_id, url, title, thumbnail_url, added_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                video.id,
                video.video_id,
                video.url,
                video.title,
                video.thumbnail_url,
                video.added_at
            ],
        )
        .map_err(|e| format!("Erro ao salvar vídeo do YouTube: {e}"))?;

        Ok(video)
    }

    pub fn get_youtube_videos(&self) -> Result<Vec<YoutubeVideo>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, video_id, url, title, thumbnail_url, added_at
                 FROM youtube_videos ORDER BY added_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(YoutubeVideo {
                    id: row.get(0)?,
                    video_id: row.get(1)?,
                    url: row.get(2)?,
                    title: row.get(3)?,
                    thumbnail_url: row.get(4)?,
                    added_at: row.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| e.to_string())?);
        }
        Ok(out)
    }

    pub fn delete_youtube_video(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "DELETE FROM playlist_items WHERE item_type = 'youtube' AND item_id = ?1",
            params![id],
        )
        .map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM youtube_videos WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // ==================== PLAYLISTS ====================

    pub fn create_playlist(&self, name: &str, description: &str) -> Result<Playlist, String> {
        let clean = name.trim();
        if clean.is_empty() {
            return Err("O nome da playlist não pode estar vazio.".to_string());
        }
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();
        let pl = Playlist {
            id: Uuid::new_v4().to_string(),
            name: clean.to_string(),
            description: description.trim().to_string(),
            is_favorite: false,
            created_at: now.clone(),
            updated_at: now,
            item_count: 0,
        };
        conn.execute(
            "INSERT INTO playlists (id, name, description, is_favorite, created_at, updated_at)
             VALUES (?1, ?2, ?3, 0, ?4, ?5)",
            params![pl.id, pl.name, pl.description, pl.created_at, pl.updated_at],
        )
        .map_err(|e| e.to_string())?;
        Ok(pl)
    }

    pub fn get_playlists(&self) -> Result<Vec<Playlist>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT p.id, p.name, p.description, p.is_favorite, p.created_at, p.updated_at,
                        (SELECT COUNT(*) FROM playlist_items pi WHERE pi.playlist_id = p.id) AS item_count
                 FROM playlists p
                 ORDER BY p.is_favorite DESC, p.updated_at DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |row| {
                Ok(Playlist {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    description: row.get(2)?,
                    is_favorite: row.get::<_, i64>(3)? != 0,
                    created_at: row.get(4)?,
                    updated_at: row.get(5)?,
                    item_count: row.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| e.to_string())?);
        }
        Ok(out)
    }

    pub fn rename_playlist(&self, id: &str, new_name: &str) -> Result<(), String> {
        let clean = new_name.trim();
        if clean.is_empty() {
            return Err("O nome da playlist não pode estar vazio.".to_string());
        }
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "UPDATE playlists SET name = ?1, updated_at = ?2 WHERE id = ?3",
            params![clean, now, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn toggle_playlist_favorite(&self, id: &str) -> Result<bool, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let current: i64 = conn
            .query_row(
                "SELECT is_favorite FROM playlists WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;
        let next = if current == 0 { 1 } else { 0 };
        conn.execute(
            "UPDATE playlists SET is_favorite = ?1 WHERE id = ?2",
            params![next, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(next == 1)
    }

    pub fn delete_playlist(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM playlists WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn add_playlist_item(
        &self,
        playlist_id: &str,
        item_type: &str,
        item_id: &str,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let max_pos: i64 = conn
            .query_row(
                "SELECT COALESCE(MAX(position), -1) FROM playlist_items WHERE playlist_id = ?1",
                params![playlist_id],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;

        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO playlist_items (id, playlist_id, item_type, item_id, position, added_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                Uuid::new_v4().to_string(),
                playlist_id,
                item_type,
                item_id,
                max_pos + 1,
                now
            ],
        )
        .map_err(|e| e.to_string())?;

        conn.execute(
            "UPDATE playlists SET updated_at = ?1 WHERE id = ?2",
            params![now, playlist_id],
        )
        .map_err(|e| e.to_string())?;

        Ok(())
    }

    pub fn get_playlist_items(&self, playlist_id: &str) -> Result<Vec<PlaylistItem>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT pi.id, pi.playlist_id, pi.item_type, pi.item_id, pi.position, pi.added_at,
                        COALESCE(t.title, y.title, 'Item removido') AS title,
                        COALESCE(t.artist, 'YouTube Stream') AS subtitle,
                        COALESCE(t.duration, 0) AS duration,
                        COALESCE(t.cover_path, y.thumbnail_url) AS cover_or_thumb,
                        y.video_id AS extra_url
                 FROM playlist_items pi
                 LEFT JOIN tracks t ON pi.item_type = 'local' AND pi.item_id = t.id
                 LEFT JOIN youtube_videos y ON pi.item_type = 'youtube' AND pi.item_id = y.id
                 WHERE pi.playlist_id = ?1
                 ORDER BY pi.position ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![playlist_id], |row| {
                Ok(PlaylistItem {
                    id: row.get(0)?,
                    playlist_id: row.get(1)?,
                    item_type: row.get(2)?,
                    item_id: row.get(3)?,
                    position: row.get(4)?,
                    added_at: row.get(5)?,
                    title: row.get(6)?,
                    subtitle: row.get(7)?,
                    duration: row.get(8)?,
                    cover_or_thumb: row.get(9)?,
                    extra_url: row.get(10)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut items = Vec::new();
        for r in rows {
            items.push(r.map_err(|e| e.to_string())?);
        }
        Ok(items)
    }

    pub fn remove_playlist_item(&self, playlist_item_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let pid: Option<String> = conn
            .query_row(
                "SELECT playlist_id FROM playlist_items WHERE id = ?1",
                params![playlist_item_id],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        conn.execute(
            "DELETE FROM playlist_items WHERE id = ?1",
            params![playlist_item_id],
        )
        .map_err(|e| e.to_string())?;

        if let Some(playlist_id) = pid {
            Self::renumber_playlist_items(&conn, &playlist_id)?;
        }
        Ok(())
    }

    pub fn reorder_playlist_item(
        &self,
        playlist_id: &str,
        item_id: &str,
        direction: i64,
    ) -> Result<Vec<PlaylistItem>, String> {
        {
            let conn = self.conn.lock().map_err(|e| e.to_string())?;
            Self::renumber_playlist_items(&conn, playlist_id)?;
            let mut stmt = conn
                .prepare(
                    "SELECT id, position FROM playlist_items WHERE playlist_id = ?1 ORDER BY position ASC",
                )
                .map_err(|e| e.to_string())?;
            let mut ids: Vec<String> = stmt
                .query_map(params![playlist_id], |row| row.get::<_, String>(0))
                .map_err(|e| e.to_string())?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?;

            if let Some(idx) = ids.iter().position(|x| x == item_id) {
                let target = if direction < 0 {
                    idx.saturating_sub(1)
                } else {
                    (idx + 1).min(ids.len().saturating_sub(1))
                };
                if target != idx {
                    ids.swap(idx, target);
                    for (pos, pid) in ids.iter().enumerate() {
                        conn.execute(
                            "UPDATE playlist_items SET position = ?1 WHERE id = ?2",
                            params![pos as i64, pid],
                        )
                        .map_err(|e| e.to_string())?;
                    }
                    let now = Utc::now().to_rfc3339();
                    conn.execute(
                        "UPDATE playlists SET updated_at = ?1 WHERE id = ?2",
                        params![now, playlist_id],
                    )
                    .map_err(|e| e.to_string())?;
                }
            }
        }
        self.get_playlist_items(playlist_id)
    }

    fn renumber_playlist_items(conn: &Connection, playlist_id: &str) -> Result<(), String> {
        let mut stmt = conn
            .prepare(
                "SELECT id FROM playlist_items WHERE playlist_id = ?1 ORDER BY position ASC, added_at ASC",
            )
            .map_err(|e| e.to_string())?;
        let ids: Vec<String> = stmt
            .query_map(params![playlist_id], |row| row.get::<_, String>(0))
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;

        for (i, id) in ids.iter().enumerate() {
            conn.execute(
                "UPDATE playlist_items SET position = ?1 WHERE id = ?2",
                params![i as i64, id],
            )
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    // ==================== HISTORY ====================

    pub fn record_history(
        &self,
        item_type: &str,
        item_id: &str,
        title: &str,
        subtitle: &str,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO history (item_type, item_id, title, subtitle, played_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![item_type, item_id, title, subtitle, now],
        )
        .map_err(|e| e.to_string())?;

        // Keep history bounded to latest 300 entries
        conn.execute(
            "DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY id DESC LIMIT 300)",
            [],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_history(&self, limit: i64) -> Result<Vec<HistoryEntry>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, item_type, item_id, title, subtitle, played_at
                 FROM history ORDER BY id DESC LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![limit], |row| {
                Ok(HistoryEntry {
                    id: row.get(0)?,
                    item_type: row.get(1)?,
                    item_id: row.get(2)?,
                    title: row.get(3)?,
                    subtitle: row.get(4)?,
                    played_at: row.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| e.to_string())?);
        }
        Ok(out)
    }

    pub fn clear_history(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM history", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    // ==================== GLOBAL SEARCH ====================

    pub fn search_global(&self, query: &str) -> Result<SearchResults, String> {
        let q = query.trim();
        if q.is_empty() {
            return Ok(SearchResults {
                tracks: vec![],
                artists: vec![],
                albums: vec![],
                playlists: vec![],
                youtube_videos: vec![],
            });
        }
        let pattern = format!("%{}%", q.to_lowercase());
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        let mut tracks = Vec::new();
        let mut artists_set = BTreeSet::new();
        let mut albums_set = BTreeSet::new();

        {
            let mut stmt = conn
                .prepare(
                    "SELECT id, title, artist, album, duration, format, file_path, cover_path, is_favorite, play_count, added_at, last_played_at
                     FROM tracks
                     WHERE LOWER(title) LIKE ?1 OR LOWER(artist) LIKE ?1 OR LOWER(album) LIKE ?1 OR LOWER(file_path) LIKE ?1
                     ORDER BY title COLLATE NOCASE ASC LIMIT 500",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![&pattern], |row| Self::row_to_track(row))
                .map_err(|e| e.to_string())?;
            for r in rows {
                let tr = r.map_err(|e| e.to_string())?;
                if tr.artist.to_lowercase().contains(&q.to_lowercase()) {
                    artists_set.insert(tr.artist.clone());
                }
                if tr.album.to_lowercase().contains(&q.to_lowercase()) {
                    albums_set.insert(tr.album.clone());
                }
                tracks.push(tr);
            }
        }

        let mut playlists = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT p.id, p.name, p.description, p.is_favorite, p.created_at, p.updated_at,
                            (SELECT COUNT(*) FROM playlist_items pi WHERE pi.playlist_id = p.id) AS item_count
                     FROM playlists p
                     WHERE LOWER(p.name) LIKE ?1 OR LOWER(p.description) LIKE ?1
                     ORDER BY p.name COLLATE NOCASE ASC LIMIT 50",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![&pattern], |row| {
                    Ok(Playlist {
                        id: row.get(0)?,
                        name: row.get(1)?,
                        description: row.get(2)?,
                        is_favorite: row.get::<_, i64>(3)? != 0,
                        created_at: row.get(4)?,
                        updated_at: row.get(5)?,
                        item_count: row.get(6)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            for r in rows {
                playlists.push(r.map_err(|e| e.to_string())?);
            }
        }

        let mut youtube_videos = Vec::new();
        {
            let mut stmt = conn
                .prepare(
                    "SELECT id, video_id, url, title, thumbnail_url, added_at
                     FROM youtube_videos
                     WHERE LOWER(title) LIKE ?1 OR LOWER(video_id) LIKE ?1 OR LOWER(url) LIKE ?1
                     ORDER BY added_at DESC LIMIT 50",
                )
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map(params![&pattern], |row| {
                    Ok(YoutubeVideo {
                        id: row.get(0)?,
                        video_id: row.get(1)?,
                        url: row.get(2)?,
                        title: row.get(3)?,
                        thumbnail_url: row.get(4)?,
                        added_at: row.get(5)?,
                    })
                })
                .map_err(|e| e.to_string())?;
            for r in rows {
                youtube_videos.push(r.map_err(|e| e.to_string())?);
            }
        }

        Ok(SearchResults {
            tracks,
            artists: artists_set.into_iter().collect(),
            albums: albums_set.into_iter().collect(),
            playlists,
            youtube_videos,
        })
    }

    // ==================== SETTINGS & SESSION ====================

    pub fn get_settings(&self) -> Result<AppSettings, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT value FROM kv_store WHERE key = 'app_settings'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        match raw {
            Some(json) => Ok(serde_json::from_str(&json).unwrap_or_default()),
            None => Ok(AppSettings::default()),
        }
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let json = serde_json::to_string(settings).map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO kv_store (key, value) VALUES ('app_settings', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![json],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_last_session(&self) -> Result<LastSession, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let raw: Option<String> = conn
            .query_row(
                "SELECT value FROM kv_store WHERE key = 'last_session'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;

        match raw {
            Some(json) => Ok(serde_json::from_str(&json).unwrap_or_default()),
            None => Ok(LastSession {
                last_track_id: None,
                last_position_secs: 0.0,
                last_volume: 0.75,
                last_view: "home".to_string(),
                last_youtube_video_id: None,
            }),
        }
    }

    pub fn save_last_session(&self, session: &LastSession) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let json = serde_json::to_string(session).map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO kv_store (key, value) VALUES ('last_session', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![json],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn temp_db() -> (Database, PathBuf) {
        let p = std::env::temp_dir().join(format!("neon_wave_test_{}.db", Uuid::new_v4()));
        let db = Database::open(&p).expect("open test db");
        (db, p)
    }

    #[test]
    fn test_library_playlists_youtube_search_and_settings() {
        let (db, path) = temp_db();

        let track = Track {
            id: Uuid::new_v4().to_string(),
            title: "Night City Pulse".to_string(),
            artist: "Cyber Runner".to_string(),
            album: "Neon Horizon".to_string(),
            duration: 215.0,
            format: "FLAC".to_string(),
            file_path: "C:\\Music\\night_city_pulse.flac".to_string(),
            cover_path: None,
            is_favorite: false,
            play_count: 0,
            added_at: Utc::now().to_rfc3339(),
            last_played_at: None,
        };

        assert!(db.upsert_track(&track).unwrap());
        assert!(!db.upsert_track(&track).unwrap()); // duplicate path skipped
        assert_eq!(db.get_all_tracks().unwrap().len(), 1);

        assert!(db.toggle_track_favorite(&track.id).unwrap());
        assert_eq!(db.get_favorite_tracks().unwrap().len(), 1);

        let yt = db
            .add_youtube_video(
                "dQw4w9WgXcQ",
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                "Cyber Synth Live",
            )
            .unwrap();
        assert_eq!(db.get_youtube_videos().unwrap().len(), 1);

        let pl = db.create_playlist("Night Drive", "Synthwave").unwrap();
        db.rename_playlist(&pl.id, "Night City Drive").unwrap();
        db.add_playlist_item(&pl.id, "local", &track.id).unwrap();
        db.add_playlist_item(&pl.id, "youtube", &yt.id).unwrap();

        let items = db.get_playlist_items(&pl.id).unwrap();
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].item_type, "local");
        assert_eq!(items[1].item_type, "youtube");

        // Reorder second item up
        let reordered = db.reorder_playlist_item(&pl.id, &items[1].id, -1).unwrap();
        assert_eq!(reordered[0].item_type, "youtube");

        // Search across tracks, playlists, and YouTube
        let search = db.search_global("Night").unwrap();
        assert_eq!(search.tracks.len(), 1);
        assert_eq!(search.playlists.len(), 1);

        let yt_search = db.search_global("Synth").unwrap();
        assert_eq!(yt_search.youtube_videos.len(), 1);

        // History & Settings
        db.record_history("local", &track.id, &track.title, &track.artist)
            .unwrap();
        assert_eq!(db.get_history(10).unwrap().len(), 1);

        let mut s = db.get_settings().unwrap();
        s.theme = "netrunner-cyan".to_string();
        db.save_settings(&s).unwrap();
        assert_eq!(db.get_settings().unwrap().theme, "netrunner-cyan");

        drop(db);
        let _ = std::fs::remove_file(path);
    }
}
