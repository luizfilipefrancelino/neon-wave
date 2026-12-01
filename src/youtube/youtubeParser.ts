export interface ParsedYoutubeUrl {
  storageKey: string;
  videoId: string | null;
  playlistId: string | null;
  isPlaylist: boolean;
  canonicalUrl: string;
  embedUrl: string;
}

const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const PLAYLIST_ID_REGEX = /^[a-zA-Z0-9_-]{10,128}$/;

export function parseYoutubeUrl(raw: string): ParsedYoutubeUrl | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Direct 11-character video ID
  if (VIDEO_ID_REGEX.test(trimmed)) {
    return buildResult(trimmed, null);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
  let videoId: string | null = null;
  let playlistId: string | null = null;

  const listParam = parsed.searchParams.get("list");
  if (listParam && PLAYLIST_ID_REGEX.test(listParam)) {
    playlistId = listParam;
  }

  if (host === "youtu.be") {
    videoId = parsed.pathname.split("/").filter(Boolean)[0] ?? null;
  } else if (
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com" ||
    host === "youtube-nocookie.com"
  ) {
    if (parsed.pathname === "/watch") {
      videoId = parsed.searchParams.get("v");
    } else if (parsed.pathname === "/playlist") {
      videoId = null;
    } else if (parsed.pathname === "/embed/videoseries") {
      videoId = null;
    } else if (parsed.pathname.startsWith("/embed/")) {
      videoId = parsed.pathname.split("/")[2] ?? null;
    } else if (parsed.pathname.startsWith("/shorts/")) {
      videoId = parsed.pathname.split("/")[2] ?? null;
    } else if (parsed.pathname.startsWith("/live/")) {
      videoId = parsed.pathname.split("/")[2] ?? null;
    }
  } else {
    return null;
  }

  if (videoId && !VIDEO_ID_REGEX.test(videoId)) {
    videoId = null;
  }

  if (!videoId && !playlistId) {
    return null;
  }

  return buildResult(videoId, playlistId);
}

function buildResult(videoId: string | null, playlistId: string | null): ParsedYoutubeUrl {
  if (videoId && playlistId) {
    return {
      storageKey: `${videoId}::${playlistId}`,
      videoId,
      playlistId,
      isPlaylist: true,
      canonicalUrl: `https://www.youtube.com/watch?v=${videoId}&list=${playlistId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?list=${encodeURIComponent(playlistId)}&autoplay=1&rel=0&modestbranding=1&enablejsapi=1`,
    };
  }

  if (playlistId) {
    return {
      storageKey: `playlist:${playlistId}`,
      videoId: null,
      playlistId,
      isPlaylist: true,
      canonicalUrl: `https://www.youtube.com/playlist?list=${playlistId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(playlistId)}&autoplay=1&rel=0&modestbranding=1&enablejsapi=1`,
    };
  }

  const vid = videoId!;
  return {
    storageKey: vid,
    videoId: vid,
    playlistId: null,
    isPlaylist: false,
    canonicalUrl: `https://www.youtube.com/watch?v=${vid}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid)}?autoplay=1&rel=0&modestbranding=1&enablejsapi=1`,
  };
}

export async function fetchYoutubeTitle(parsed: ParsedYoutubeUrl): Promise<string> {
  try {
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.canonicalUrl)}&format=json`;
    const res = await fetch(endpoint);
    if (res.ok) {
      const data = (await res.json()) as { title?: string };
      if (data.title && data.title.trim()) {
        return parsed.isPlaylist && !parsed.videoId
          ? `[PLAYLIST] ${data.title.trim()}`
          : data.title.trim();
      }
    }
  } catch {
    // Offline or blocked oEmbed; fallback cleanly
  }

  if (parsed.isPlaylist && parsed.playlistId) {
    return `YouTube Playlist // ${parsed.playlistId.slice(0, 12)}`;
  }
  return `YouTube Stream // ${parsed.videoId ?? parsed.storageKey}`;
}
