import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  WebView,
  type WebViewMessageEvent,
  type WebViewProps,
} from 'react-native-webview';
import { formatClipRange, formatTimestamp } from '../lib/song-utils';
import { getContrastTextColor } from '../lib/theme';
import type { Theme } from '../lib/types';

interface WebViewInstance {
  injectJavaScript: (script: string) => void;
}

const NativeWebView = WebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<WebViewInstance> }
>;

export interface YouTubeClipPlayerHandle {
  playClip: (start: number, end: number | null) => void;
  getCurrentTime: () => number;
}

interface YouTubeClipPlayerProps {
  videoId: string;
  startSeconds?: number;
  endSeconds?: number | null;
  mode?: 'dedication' | 'preview';
  theme: Theme;
  onVideoReady?: (meta: { duration: number; title: string }) => void;
  onEmbedError?: (message: string) => void;
}

const PLAYER_ORIGIN =
  process.env.EXPO_PUBLIC_WEB_ORIGIN || 'https://www.youtube.com';

function buildPlayerHtml(
  videoId: string,
  startSeconds: number,
  endSeconds: number | null,
  mode: 'dedication' | 'preview',
): string {
  const safeId = JSON.stringify(videoId);
  const safeStart = Math.max(0, Math.floor(startSeconds));
  const safeEnd = endSeconds !== null ? Math.floor(endSeconds) : null;
  const safeMode = JSON.stringify(mode);
  const safeOrigin = JSON.stringify(PLAYER_ORIGIN);

  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body, #player { width: 100%; height: 100%; background: #141218; overflow: hidden; }
  </style>
</head>
<body>
  <div id="player"></div>
  <script>
    var VIDEO_ID = ${safeId};
    var START_SEC = ${safeStart};
    var END_SEC = ${safeEnd === null ? 'null' : safeEnd};
    var MODE = ${safeMode};
    var player = null;
    var ready = false;
    var fullMode = false;
    var loopEnabled = false;
    var previewClampEnd = null;
    var pollTimer = null;
    var lastMetaKey = '';

    function send(payload) {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }
    }

    function syncMeta() {
      if (!player || !ready) return;
      try {
        var dur = Math.floor(player.getDuration() || 0);
        var data = player.getVideoData ? player.getVideoData() : null;
        var title = data && data.title ? String(data.title).trim() : '';
        var key = VIDEO_ID + ':' + dur + ':' + title;
        if ((dur > 0 || title) && key !== lastMetaKey) {
          lastMetaKey = key;
          send({ type: 'meta', duration: dur, title: title });
        }
      } catch (e) {}
    }

    function stopPoll() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    }

    function startPoll() {
      if (pollTimer) return;
      pollTimer = setInterval(function() {
        if (!player || !ready) return;
        var sec = 0;
        try { sec = player.getCurrentTime() || 0; } catch (e) { return; }
        send({ type: 'time', seconds: sec });

        if (MODE === 'dedication' && !fullMode && END_SEC !== null && sec >= END_SEC) {
          if (loopEnabled) {
            player.seekTo(START_SEC, true);
          } else {
            player.pauseVideo();
            send({ type: 'clipEnded', seconds: END_SEC });
          }
        } else if (MODE === 'preview' && previewClampEnd !== null && sec >= previewClampEnd) {
          player.pauseVideo();
          previewClampEnd = null;
          send({ type: 'time', seconds: sec });
        }
      }, 220);
    }

    window.__ytCmd = function(cmd) {
      if (!player || !ready) return;
      if (cmd.type === 'toggleClip') {
        var state = player.getPlayerState();
        if (state === 1 && !fullMode) {
          player.pauseVideo();
          return;
        }
        fullMode = false;
        var now = 0;
        try { now = player.getCurrentTime() || 0; } catch (e) {}
        var outside = now < START_SEC - 0.5 || (END_SEC !== null && now >= END_SEC - 0.4);
        if (outside) player.seekTo(START_SEC, true);
        player.playVideo();
      } else if (cmd.type === 'playFull') {
        fullMode = true;
        player.playVideo();
      } else if (cmd.type === 'setLoop') {
        loopEnabled = !!cmd.value;
      } else if (cmd.type === 'playClip') {
        fullMode = false;
        previewClampEnd = cmd.end !== null && cmd.end !== undefined ? Number(cmd.end) : null;
        player.seekTo(Math.max(0, Number(cmd.start || 0)), true);
        player.playVideo();
      }
    };

    function describeError(code) {
      if (code === 101 || code === 150 || code === 153) {
        return 'YouTube bloqueó la reproducción externa de este video. Prueba con la versión «Audio», «Topic» o «Lyrics».';
      }
      if (code === 100) return 'Este video no existe o es privado en YouTube.';
      if (code === 2) return 'El enlace de YouTube no es válido.';
      return 'No se pudo reproducir este video aquí.';
    }

    window.onYouTubeIframeAPIReady = function() {
      player = new YT.Player('player', {
        videoId: VIDEO_ID,
        width: '100%',
        height: '100%',
        playerVars: {
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          enablejsapi: 1,
          start: MODE === 'dedication' ? START_SEC : 0,
          origin: ${safeOrigin}
        },
        events: {
          onReady: function() {
            ready = true;
            send({ type: 'ready' });
            syncMeta();
            setTimeout(syncMeta, 750);
          },
          onStateChange: function(ev) {
            syncMeta();
            var st = ev.data;
            if (st === 1) {
              send({ type: 'state', playing: true });
              startPoll();
            } else if (st === 2 || st === 0 || st === 5) {
              send({ type: 'state', playing: false, ended: st === 0 });
              stopPoll();
            }
          },
          onError: function(ev) {
            stopPoll();
            send({ type: 'error', message: describeError(ev.data) });
          }
        }
      });
    };

    var tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  </script>
</body>
</html>`;
}

export const YouTubeClipPlayer = forwardRef<
  YouTubeClipPlayerHandle,
  YouTubeClipPlayerProps
>(function YouTubeClipPlayer(
  {
    videoId,
    startSeconds = 0,
    endSeconds = null,
    mode = 'dedication',
    theme,
    onVideoReady,
    onEmbedError,
  },
  ref,
) {
  const webViewRef = useRef<WebViewInstance | null>(null);
  const currentTimeRef = useRef(mode === 'dedication' ? startSeconds : 0);

  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [fullMode, setFullMode] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [clipEnded, setClipEnded] = useState(false);
  const [currentTime, setCurrentTime] = useState(
    mode === 'dedication' ? startSeconds : 0,
  );
  const [duration, setDuration] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setReady(false);
    setPlaying(false);
    setFullMode(false);
    setClipEnded(false);
    setDuration(0);
    setErrorMessage(null);
    const initial = mode === 'dedication' ? startSeconds : 0;
    currentTimeRef.current = initial;
    setCurrentTime(initial);
  }, [videoId, startSeconds, endSeconds, mode]);

  const html = useMemo(
    () => buildPlayerHtml(videoId, startSeconds, endSeconds, mode),
    [videoId, startSeconds, endSeconds, mode],
  );

  function sendCommand(cmd: Record<string, unknown>) {
    webViewRef.current?.injectJavaScript(
      `window.__ytCmd && window.__ytCmd(${JSON.stringify(cmd)}); true;`,
    );
  }

  useImperativeHandle(
    ref,
    () => ({
      playClip(start: number, end: number | null) {
        setFullMode(false);
        setClipEnded(false);
        sendCommand({ type: 'playClip', start, end });
      },
      getCurrentTime() {
        return currentTimeRef.current;
      },
    }),
    [],
  );

  function handleMessage(event: WebViewMessageEvent) {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as {
        type: string;
        duration?: number;
        title?: string;
        seconds?: number;
        playing?: boolean;
        ended?: boolean;
        message?: string;
      };
      if (msg.type === 'ready') {
        setReady(true);
        setLoading(false);
      } else if (msg.type === 'meta') {
        const dur = msg.duration ?? 0;
        if (dur > 0) setDuration(dur);
        onVideoReady?.({ duration: dur, title: msg.title ?? '' });
      } else if (msg.type === 'time' && typeof msg.seconds === 'number') {
        currentTimeRef.current = msg.seconds;
        setCurrentTime(msg.seconds);
      } else if (msg.type === 'state') {
        setPlaying(Boolean(msg.playing));
        if (msg.playing) setClipEnded(false);
        if (msg.ended && !fullMode && mode === 'dedication') {
          setClipEnded(true);
        }
      } else if (msg.type === 'clipEnded') {
        setPlaying(false);
        setClipEnded(true);
        if (typeof msg.seconds === 'number') {
          currentTimeRef.current = msg.seconds;
          setCurrentTime(msg.seconds);
        }
      } else if (msg.type === 'error' && msg.message) {
        setLoading(false);
        setPlaying(false);
        setErrorMessage(msg.message);
        onEmbedError?.(msg.message);
      }
    } catch {
      // Ignora mensajes no JSON.
    }
  }

  const onPrimary = getContrastTextColor(theme.primary_color);
  const onSurface = getContrastTextColor(theme.surface_color);
  const mutedColor = onSurface === '#FFFFFF' ? '#D1D5DB' : '#6B7280';

  const effectiveEnd =
    !fullMode && endSeconds !== null
      ? endSeconds
      : duration > 0
        ? duration
        : null;

  const progressPct = useMemo(() => {
    if (!fullMode && endSeconds !== null) {
      const span = Math.max(1, endSeconds - startSeconds);
      return Math.max(0, Math.min(100, ((currentTime - startSeconds) / span) * 100));
    }
    if (duration <= 0) return 0;
    return Math.max(0, Math.min(100, (currentTime / duration) * 100));
  }, [currentTime, duration, endSeconds, fullMode, startSeconds]);

  const watchUrl = `https://www.youtube.com/watch?v=${videoId}${
    startSeconds > 0 ? `&t=${Math.floor(startSeconds)}s` : ''
  }`;

  return (
    <View style={{ gap: 10 }}>
      <View
        style={[
          styles.frame,
          { borderColor: `${theme.primary_color}30` },
        ]}
      >
        <NativeWebView
          ref={webViewRef}
          source={{ html, baseUrl: PLAYER_ORIGIN }}
          style={styles.webview}
          javaScriptEnabled
          domStorageEnabled
          allowsInlineMediaPlayback
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
          originWhitelist={['*']}
          scrollEnabled={false}
          onMessage={handleMessage}
        />

        {loading && !errorMessage ? (
          <View style={styles.overlay} pointerEvents="none">
            <ActivityIndicator color="#FFFFFF" />
            <Text style={styles.overlayText}>Cargando reproductor…</Text>
          </View>
        ) : null}

        {errorMessage ? (
          <View style={styles.overlay}>
            <Text style={styles.errorTitle}>No se pudo reproducir aquí</Text>
            <Text style={styles.errorDesc}>{errorMessage}</Text>
            <Pressable
              onPress={() => void Linking.openURL(watchUrl)}
              style={[
                styles.extBtn,
                { backgroundColor: theme.primary_color },
              ]}
            >
              <Text style={{ color: onPrimary, fontWeight: '800', fontSize: 13 }}>
                Abrir en YouTube ↗
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {mode === 'dedication' ? (
        <View style={{ gap: 8 }}>
          <View style={styles.metaRow}>
            <Text
              style={{
                color: theme.primary_color,
                fontWeight: '800',
                fontSize: 12,
              }}
            >
              {fullMode
                ? 'Canción completa'
                : `Pedacito ${formatClipRange(startSeconds, endSeconds)}`}
            </Text>
            <Text
              style={{
                color: mutedColor,
                fontSize: 12,
                fontWeight: '700',
                fontVariant: ['tabular-nums'],
              }}
            >
              {formatTimestamp(currentTime)}
              {effectiveEnd !== null ? ` / ${formatTimestamp(effectiveEnd)}` : ''}
            </Text>
          </View>

          <View
            style={[
              styles.progressTrack,
              { backgroundColor: `${theme.primary_color}24` },
            ]}
          >
            <View
              style={[
                styles.progressFill,
                {
                  width: `${progressPct}%`,
                  backgroundColor: theme.primary_color,
                },
              ]}
            />
          </View>

          <View style={styles.actionsRow}>
            <Pressable
              disabled={!ready || Boolean(errorMessage)}
              onPress={() => {
                setFullMode(false);
                sendCommand({ type: 'toggleClip' });
              }}
              style={[
                styles.chipBtn,
                {
                  backgroundColor: theme.primary_color,
                  borderColor: 'transparent',
                  opacity: !ready || errorMessage ? 0.45 : 1,
                },
              ]}
            >
              <Ionicons
                name={playing && !fullMode ? 'pause' : clipEnded ? 'refresh' : 'play'}
                size={14}
                color={onPrimary}
              />
              <Text style={{ color: onPrimary, fontWeight: '800', fontSize: 12 }}>
                {playing && !fullMode
                  ? 'Pausar'
                  : clipEnded
                    ? 'Repetir pedacito'
                    : 'Reproducir pedacito'}
              </Text>
            </Pressable>

            {endSeconds !== null ? (
              <>
                <Pressable
                  disabled={!ready || Boolean(errorMessage)}
                  onPress={() => {
                    const next = !loopEnabled;
                    setLoopEnabled(next);
                    sendCommand({ type: 'setLoop', value: next });
                  }}
                  style={[
                    styles.chipBtn,
                    {
                      backgroundColor: loopEnabled
                        ? `${theme.primary_color}22`
                        : theme.surface_color,
                      borderColor: loopEnabled
                        ? theme.primary_color
                        : `${theme.primary_color}38`,
                      opacity: !ready || errorMessage ? 0.45 : 1,
                    },
                  ]}
                >
                  <Ionicons
                    name="repeat"
                    size={14}
                    color={loopEnabled ? theme.primary_color : onSurface}
                  />
                  <Text
                    style={{
                      color: loopEnabled ? theme.primary_color : onSurface,
                      fontWeight: '700',
                      fontSize: 12,
                    }}
                  >
                    Bucle
                  </Text>
                </Pressable>

                <Pressable
                  disabled={!ready || Boolean(errorMessage)}
                  onPress={() => {
                    setFullMode(true);
                    setClipEnded(false);
                    sendCommand({ type: 'playFull' });
                  }}
                  style={[
                    styles.chipBtn,
                    {
                      backgroundColor: fullMode
                        ? `${theme.primary_color}22`
                        : theme.surface_color,
                      borderColor: fullMode
                        ? theme.primary_color
                        : `${theme.primary_color}38`,
                      opacity: !ready || errorMessage ? 0.45 : 1,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: fullMode ? theme.primary_color : onSurface,
                      fontWeight: '700',
                      fontSize: 12,
                    }}
                  >
                    {fullMode ? 'Completa' : 'Escuchar completa'}
                  </Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </View>
      ) : (
        <View
          style={[
            styles.previewBar,
            { backgroundColor: `${theme.primary_color}14` },
          ]}
        >
          <Text
            style={{
              color: onSurface,
              fontSize: 12,
              fontWeight: '700',
              fontVariant: ['tabular-nums'],
            }}
          >
            Tiempo actual: {formatTimestamp(currentTime)}
          </Text>
          <Text
            style={{
              color: mutedColor,
              fontSize: 12,
              fontWeight: '700',
              fontVariant: ['tabular-nums'],
            }}
          >
            {duration > 0
              ? `Duración: ${formatTimestamp(duration)}`
              : 'Dale Play si aún no sale la duración'}
          </Text>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  frame: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#141218',
    borderWidth: 1,
  },
  webview: {
    flex: 1,
    backgroundColor: '#141218',
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(18, 15, 22, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    gap: 8,
  },
  overlayText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  errorTitle: {
    color: '#FFD1DC',
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  errorDesc: {
    color: '#FFFFFF',
    opacity: 0.9,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  extBtn: {
    marginTop: 4,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  previewBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
});
