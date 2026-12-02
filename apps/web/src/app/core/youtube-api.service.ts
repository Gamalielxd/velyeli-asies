import { Injectable } from '@angular/core';

export interface YouTubePlayer {
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  cueVideoById(options: {
    videoId: string;
    startSeconds?: number;
    endSeconds?: number;
  }): void;
  loadVideoById(options: {
    videoId: string;
    startSeconds?: number;
    endSeconds?: number;
  }): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getVideoData?(): { title?: string; author?: string; video_id?: string };
  destroy(): void;
}

export interface YouTubePlayerOptions {
  videoId: string;
  width?: string | number;
  height?: string | number;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (event: { target: YouTubePlayer }) => void;
    onStateChange?: (event: { target: YouTubePlayer; data: number }) => void;
    onError?: (event: { target: YouTubePlayer; data: number }) => void;
  };
}

export interface YouTubeNamespace {
  Player: new (
    element: HTMLElement | string,
    options: YouTubePlayerOptions,
  ) => YouTubePlayer;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

@Injectable({ providedIn: 'root' })
export class YouTubeApiService {
  private pending: Promise<YouTubeNamespace> | null = null;

  load(): Promise<YouTubeNamespace> {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return Promise.reject(new Error('YouTube Player solo está disponible en el navegador.'));
    }

    if (window.YT?.Player) {
      return Promise.resolve(window.YT);
    }

    if (this.pending) {
      return this.pending;
    }

    this.pending = new Promise<YouTubeNamespace>((resolve, reject) => {
      const previousReady = window.onYouTubeIframeAPIReady;
      const timeout = window.setTimeout(() => {
        this.pending = null;
        reject(new Error('No se pudo cargar el reproductor de YouTube. Revisa tu conexión.'));
      }, 15_000);

      window.onYouTubeIframeAPIReady = () => {
        window.clearTimeout(timeout);
        if (typeof previousReady === 'function') {
          try {
            previousReady();
          } catch {
            // Ignora errores de listeners previos.
          }
        }
        if (window.YT?.Player) {
          resolve(window.YT);
        } else {
          this.pending = null;
          reject(new Error('YouTube IFrame API no quedó disponible.'));
        }
      };

      const existing = document.querySelector<HTMLScriptElement>(
        'script[src="https://www.youtube.com/iframe_api"]',
      );
      if (!existing) {
        const script = document.createElement('script');
        script.src = 'https://www.youtube.com/iframe_api';
        script.async = true;
        script.onerror = () => {
          window.clearTimeout(timeout);
          this.pending = null;
          reject(new Error('No se pudo descargar el reproductor de YouTube.'));
        };
        document.head.appendChild(script);
      }
    });

    return this.pending;
  }
}
