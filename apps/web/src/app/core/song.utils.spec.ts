import { describe, expect, it } from 'vitest';
import {
  SONG_NOVELTY_WINDOW_MS,
  extractYouTubeInfo,
  formatClipRange,
  formatTimestamp,
  isRecentSongDedication,
  isValidSpotifyUrl,
  normalizeSpotifyUrl,
  parseTimestamp,
  remainingNoveltyLabel,
  validateSongClip,
} from './song.utils';

describe('song.utils', () => {
  it('extracts YouTube video IDs and timestamps across common link formats', () => {
    expect(
      extractYouTubeInfo('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m12s'),
    ).toEqual({
      videoId: 'dQw4w9WgXcQ',
      initialStartSeconds: 72,
    });

    expect(extractYouTubeInfo('https://youtu.be/dQw4w9WgXcQ?t=45')).toEqual({
      videoId: 'dQw4w9WgXcQ',
      initialStartSeconds: 45,
    });

    expect(
      extractYouTubeInfo('https://music.youtube.com/watch?v=abcDEF_1234&feature=share'),
    ).toEqual({
      videoId: 'abcDEF_1234',
      initialStartSeconds: null,
    });

    expect(extractYouTubeInfo('https://www.youtube.com/shorts/xyz12345678')).toEqual({
      videoId: 'xyz12345678',
      initialStartSeconds: null,
    });

    expect(extractYouTubeInfo('dQw4w9WgXcQ')).toEqual({
      videoId: 'dQw4w9WgXcQ',
      initialStartSeconds: null,
    });

    expect(extractYouTubeInfo('https://open.spotify.com/track/12345')).toBeNull();
    expect(extractYouTubeInfo('not-a-link')).toBeNull();
  });

  it('parses and formats mm:ss and h:mm:ss timestamps', () => {
    expect(parseTimestamp('0:00')).toBe(0);
    expect(parseTimestamp('1:12')).toBe(72);
    expect(parseTimestamp('72')).toBe(72);
    expect(parseTimestamp('1:02:05')).toBe(3725);
    expect(parseTimestamp('1:65')).toBeNull();
    expect(parseTimestamp('-5')).toBeNull();
    expect(parseTimestamp('')).toBeNull();

    expect(formatTimestamp(72)).toBe('1:12');
    expect(formatTimestamp(3725)).toBe('1:02:05');
    expect(formatClipRange(72, 102)).toBe('1:12 – 1:42 (30s)');
    expect(formatClipRange(72, null)).toBe('Desde 1:12');
  });

  it('validates clip bounds against video duration', () => {
    expect(
      validateSongClip({
        startSeconds: 72,
        endSeconds: 102,
        videoDurationSeconds: 210,
      }),
    ).toEqual({
      valid: true,
      error: null,
      normalizedStart: 72,
      normalizedEnd: 102,
    });

    const startOverflow = validateSongClip({
      startSeconds: 220,
      endSeconds: 230,
      videoDurationSeconds: 210,
    });
    expect(startOverflow.valid).toBe(false);
    expect(startOverflow.error).toContain('supera la duración del video');

    const endOverflow = validateSongClip({
      startSeconds: 180,
      endSeconds: 220,
      videoDurationSeconds: 210,
    });
    expect(endOverflow.valid).toBe(false);
    expect(endOverflow.error).toContain('supera la duración del video');

    const inverted = validateSongClip({
      startSeconds: 90,
      endSeconds: 80,
      videoDurationSeconds: 210,
    });
    expect(inverted.valid).toBe(false);

    const tooShort = validateSongClip({
      startSeconds: 90,
      endSeconds: 92,
      videoDurationSeconds: 210,
    });
    expect(tooShort.valid).toBe(false);

    const openEndNearFinish = validateSongClip({
      startSeconds: 209,
      endSeconds: null,
      videoDurationSeconds: 210,
    });
    expect(openEndNearFinish.valid).toBe(false);
  });

  it('enforces the 24-hour novelty window on Inicio', () => {
    const now = Date.parse('2026-12-02T12:00:00.000Z');
    const oneHourAgo = new Date(now - 60 * 60 * 1000).toISOString();
    const expired = new Date(now - SONG_NOVELTY_WINDOW_MS - 1000).toISOString();

    expect(isRecentSongDedication({ created_at: oneHourAgo }, now)).toBe(true);
    expect(remainingNoveltyLabel({ created_at: oneHourAgo }, now)).toBe('23h en inicio');
    expect(isRecentSongDedication({ created_at: expired }, now)).toBe(false);
  });

  it('validates optional Spotify links', () => {
    expect(isValidSpotifyUrl('')).toBe(true);
    expect(isValidSpotifyUrl('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT')).toBe(true);
    expect(isValidSpotifyUrl('spotify:track:4cOdK2wGLETKBW3PvgPWqT')).toBe(true);
    expect(isValidSpotifyUrl('https://example.com/song')).toBe(false);
    expect(normalizeSpotifyUrl('open.spotify.com/track/123')).toBe(
      'https://open.spotify.com/track/123',
    );
  });
});
