import { SongDedication } from './models';

export const SONG_NOVELTY_WINDOW_MS = 24 * 60 * 60 * 1000;
export const MIN_SONG_CLIP_SECONDS = 3;

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
]);

export interface ParsedYouTubeLink {
  videoId: string;
  initialStartSeconds: number | null;
}

export interface ClipValidationResult {
  valid: boolean;
  error: string | null;
  normalizedStart: number;
  normalizedEnd: number | null;
}

export function parseYouTubeTimeParam(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10);
  }

  const match = trimmed.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (!match || (!match[1] && !match[2] && !match[3])) return null;

  const hours = match[1] ? Number.parseInt(match[1], 10) : 0;
  const minutes = match[2] ? Number.parseInt(match[2], 10) : 0;
  const seconds = match[3] ? Number.parseInt(match[3], 10) : 0;
  return hours * 3600 + minutes * 60 + seconds;
}

export function extractYouTubeInfo(rawInput: string): ParsedYouTubeLink | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (YOUTUBE_ID_RE.test(trimmed)) {
    return { videoId: trimmed, initialStartSeconds: null };
  }

  let url: URL;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    url = new URL(withProtocol);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  let candidate: string | null = null;
  const segments = url.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    candidate = segments[0] ?? null;
  } else if (url.pathname === '/watch' || segments[0] === 'watch') {
    candidate = url.searchParams.get('v');
  } else if (
    segments.length >= 2 &&
    ['shorts', 'embed', 'live', 'v'].includes(segments[0])
  ) {
    candidate = segments[1];
  }

  if (!candidate || !YOUTUBE_ID_RE.test(candidate)) return null;

  const initialStartSeconds =
    parseYouTubeTimeParam(url.searchParams.get('t')) ??
    parseYouTubeTimeParam(url.searchParams.get('start'));

  return {
    videoId: candidate,
    initialStartSeconds,
  };
}

export function parseTimestamp(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^\d+$/.test(trimmed)) {
    const secs = Number.parseInt(trimmed, 10);
    return Number.isFinite(secs) && secs >= 0 ? secs : null;
  }

  const parts = trimmed.split(':');
  if (parts.length < 2 || parts.length > 3) return null;
  if (!parts.every((p) => /^\d+$/.test(p))) return null;

  const nums = parts.map((p) => Number.parseInt(p, 10));
  if (parts.length === 2) {
    const [minutes, seconds] = nums;
    if (seconds >= 60) return null;
    return minutes * 60 + seconds;
  }

  const [hours, minutes, seconds] = nums;
  if (minutes >= 60 || seconds >= 60) return null;
  return hours * 3600 + minutes * 60 + seconds;
}

export function formatTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${minutes}:${pad(seconds)}`;
}

export function formatClipRange(
  startSeconds: number,
  endSeconds: number | null,
): string {
  const start = formatTimestamp(startSeconds);
  if (endSeconds === null) {
    return `Desde ${start}`;
  }
  const duration = Math.max(0, endSeconds - startSeconds);
  return `${start} – ${formatTimestamp(endSeconds)} (${duration}s)`;
}

export function validateSongClip(params: {
  startSeconds: number | null;
  endSeconds: number | null;
  videoDurationSeconds: number | null;
  minClipSeconds?: number;
}): ClipValidationResult {
  const minClip = params.minClipSeconds ?? MIN_SONG_CLIP_SECONDS;
  const start = params.startSeconds;
  const end = params.endSeconds;
  const duration =
    params.videoDurationSeconds !== null && params.videoDurationSeconds > 0
      ? Math.floor(params.videoDurationSeconds)
      : null;

  if (start === null || !Number.isFinite(start) || start < 0) {
    return {
      valid: false,
      error: 'Escribe un tiempo de inicio válido (por ejemplo 0:45 o 1:12).',
      normalizedStart: 0,
      normalizedEnd: null,
    };
  }

  const normalizedStart = Math.floor(start);
  const normalizedEnd =
    end === null ? null : Number.isFinite(end) ? Math.floor(end) : Number.NaN;

  if (normalizedEnd !== null && (Number.isNaN(normalizedEnd) || normalizedEnd < 0)) {
    return {
      valid: false,
      error: 'Escribe un tiempo final válido (por ejemplo 1:42) o déjalo vacío.',
      normalizedStart,
      normalizedEnd: null,
    };
  }

  if (duration !== null) {
    if (normalizedStart >= duration) {
      return {
        valid: false,
        error: `El inicio (${formatTimestamp(normalizedStart)}) supera la duración del video (${formatTimestamp(duration)}).`,
        normalizedStart,
        normalizedEnd,
      };
    }

    if (normalizedEnd !== null && normalizedEnd > duration) {
      return {
        valid: false,
        error: `El fin (${formatTimestamp(normalizedEnd)}) supera la duración del video (${formatTimestamp(duration)}).`,
        normalizedStart,
        normalizedEnd,
      };
    }
  }

  if (normalizedEnd !== null) {
    if (normalizedEnd <= normalizedStart) {
      return {
        valid: false,
        error: 'El tiempo final debe ser mayor al tiempo inicial.',
        normalizedStart,
        normalizedEnd,
      };
    }
    if (normalizedEnd - normalizedStart < minClip) {
      return {
        valid: false,
        error: `El fragmento debe durar al menos ${minClip} segundos.`,
        normalizedStart,
        normalizedEnd,
      };
    }
  } else if (duration !== null && duration >= minClip && duration - normalizedStart < minClip) {
    return {
      valid: false,
      error: `Quedan menos de ${minClip} segundos desde ${formatTimestamp(normalizedStart)} hasta el final del video (${formatTimestamp(duration)}).`,
      normalizedStart,
      normalizedEnd: null,
    };
  }

  return {
    valid: true,
    error: null,
    normalizedStart,
    normalizedEnd,
  };
}

export function isValidSpotifyUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('spotify:')) return true;
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return url.hostname.toLowerCase().endsWith('spotify.com');
  } catch {
    return false;
  }
}

export function normalizeSpotifyUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('spotify:')) return trimmed;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function isRecentSongDedication(
  song: Pick<SongDedication, 'created_at'>,
  nowMs = Date.now(),
): boolean {
  const createdMs = Date.parse(song.created_at);
  if (!Number.isFinite(createdMs)) return false;
  const elapsedMs = nowMs - createdMs;
  return elapsedMs < SONG_NOVELTY_WINDOW_MS;
}

export function remainingNoveltyLabel(
  song: Pick<SongDedication, 'created_at'>,
  nowMs = Date.now(),
): string {
  const createdMs = Date.parse(song.created_at);
  if (!Number.isFinite(createdMs)) return '';
  const remainingMs = Math.max(0, SONG_NOVELTY_WINDOW_MS - (nowMs - createdMs));
  const hours = Math.floor(remainingMs / 3_600_000);
  if (hours >= 1) {
    return `${hours}h en inicio`;
  }
  const minutes = Math.max(1, Math.ceil(remainingMs / 60_000));
  return `${minutes}m en inicio`;
}

export function youtubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}
