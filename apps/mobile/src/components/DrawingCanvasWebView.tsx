import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View } from 'react-native';
import {
  WebView,
  type WebViewMessageEvent,
  type WebViewProps,
} from 'react-native-webview';
import type { DrawingLayer, DrawingStroke } from '../lib/types';

interface WebViewInstance {
  injectJavaScript: (script: string) => void;
}

const NativeWebView = WebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<WebViewInstance> }
>;

export type DrawingTool = 'pen' | 'eraser' | 'pan';

export interface DrawingCanvasHandle {
  exportPng: () => Promise<string>;
  resetView: () => void;
}

interface DrawingCanvasWebViewProps {
  backgroundColor: string;
  layers: DrawingLayer[];
  activeLayerId: string | null;
  tool: DrawingTool;
  color: string;
  size: number;
  opacity: number;
  zoom: 1 | 2 | 3;
  onStrokeComplete: (layerId: string, stroke: DrawingStroke) => void;
  onLockedTouch?: () => void;
  onDrawingGestureChange?: (drawing: boolean) => void;
}

const CANVAS_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-user-select: none; user-select: none; }
    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #ece7e4;
      touch-action: none;
    }
    #stage {
      width: 100%;
      height: 100%;
      position: relative;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      touch-action: none;
    }
    canvas {
      width: 100%;
      height: 100%;
      display: block;
      transform-origin: center center;
      touch-action: none;
      background: #ffffff;
    }
  </style>
</head>
<body>
  <div id="stage">
    <canvas id="main" width="1080" height="1080"></canvas>
  </div>
  <script>
    var SIZE = 1080;
    var canvas = document.getElementById('main');
    var ctx = canvas.getContext('2d');
    var offscreen = document.createElement('canvas');
    offscreen.width = SIZE;
    offscreen.height = SIZE;
    var octx = offscreen.getContext('2d');

    var state = {
      backgroundColor: '#FFFFFF',
      layers: [],
      activeLayerId: null,
      tool: 'pen',
      color: '#1F2937',
      size: 16,
      opacity: 1,
      zoom: 1
    };
    var panX = 0;
    var panY = 0;
    var activePointer = null;
    var liveStroke = null;
    var panStart = null;

    function post(payload) {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }
    }

    function applyTransform() {
      var maxPan = state.zoom > 1 ? ((state.zoom - 1) * canvas.clientWidth) / 2 : 0;
      panX = Math.max(-maxPan, Math.min(maxPan, panX));
      panY = Math.max(-maxPan, Math.min(maxPan, panY));
      canvas.style.transform = 'translate(' + panX + 'px, ' + panY + 'px) scale(' + state.zoom + ')';
    }

    function drawStroke(targetCtx, stroke) {
      var pts = stroke.p || [];
      if (pts.length < 2) return;
      targetCtx.save();
      targetCtx.lineCap = 'round';
      targetCtx.lineJoin = 'round';
      targetCtx.lineWidth = Math.max(1, stroke.s || 8);
      if (stroke.t === 'eraser') {
        targetCtx.globalCompositeOperation = 'destination-out';
        targetCtx.globalAlpha = 1;
        targetCtx.strokeStyle = 'rgba(0,0,0,1)';
        targetCtx.fillStyle = 'rgba(0,0,0,1)';
      } else {
        targetCtx.globalCompositeOperation = 'source-over';
        targetCtx.globalAlpha = Math.max(0.05, Math.min(1, stroke.o != null ? stroke.o : 1));
        targetCtx.strokeStyle = stroke.c || '#1F2937';
        targetCtx.fillStyle = stroke.c || '#1F2937';
      }

      if (pts.length === 2) {
        targetCtx.beginPath();
        targetCtx.arc(pts[0], pts[1], targetCtx.lineWidth / 2, 0, Math.PI * 2);
        targetCtx.fill();
        targetCtx.restore();
        return;
      }

      targetCtx.beginPath();
      targetCtx.moveTo(pts[0], pts[1]);
      for (var i = 2; i < pts.length - 2; i += 2) {
        var mx = (pts[i] + pts[i + 2]) / 2;
        var my = (pts[i + 1] + pts[i + 3]) / 2;
        targetCtx.quadraticCurveTo(pts[i], pts[i + 1], mx, my);
      }
      targetCtx.lineTo(pts[pts.length - 2], pts[pts.length - 1]);
      targetCtx.stroke();
      targetCtx.restore();
    }

    function render() {
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = state.backgroundColor || '#FFFFFF';
      ctx.fillRect(0, 0, SIZE, SIZE);

      var ordered = state.layers.slice().sort(function(a, b) {
        return (a.z_index || 0) - (b.z_index || 0);
      });

      for (var i = 0; i < ordered.length; i++) {
        var layer = ordered[i];
        if (!layer.visible) continue;
        octx.clearRect(0, 0, SIZE, SIZE);
        var strokes = layer.strokes || [];
        for (var j = 0; j < strokes.length; j++) {
          drawStroke(octx, strokes[j]);
        }
        if (liveStroke && layer.id === state.activeLayerId) {
          drawStroke(octx, liveStroke);
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity != null ? layer.opacity : 1));
        ctx.drawImage(offscreen, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    }

    function toCanvasPoint(clientX, clientY) {
      var rect = canvas.getBoundingClientRect();
      var x = ((clientX - rect.left) / rect.width) * SIZE;
      var y = ((clientY - rect.top) / rect.height) * SIZE;
      return [
        Math.round(Math.max(0, Math.min(SIZE, x)) * 10) / 10,
        Math.round(Math.max(0, Math.min(SIZE, y)) * 10) / 10
      ];
    }

    function getActiveLayer() {
      for (var i = 0; i < state.layers.length; i++) {
        if (state.layers[i].id === state.activeLayerId) return state.layers[i];
      }
      return null;
    }

    canvas.addEventListener('pointerdown', function(ev) {
      ev.preventDefault();
      if (activePointer !== null) return;
      activePointer = ev.pointerId;
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
      post({ type: 'gesture', active: true });

      if (state.tool === 'pan') {
        panStart = { x: ev.clientX, y: ev.clientY, px: panX, py: panY };
        return;
      }

      var layer = getActiveLayer();
      if (!layer || layer.locked || !layer.visible) {
        activePointer = null;
        post({ type: 'gesture', active: false });
        post({ type: 'locked' });
        return;
      }

      var pt = toCanvasPoint(ev.clientX, ev.clientY);
      liveStroke = {
        t: state.tool === 'eraser' ? 'eraser' : 'pen',
        c: state.color,
        s: state.size,
        o: state.opacity,
        p: [pt[0], pt[1]]
      };
      render();
    }, { passive: false });

    canvas.addEventListener('pointermove', function(ev) {
      if (ev.pointerId !== activePointer) return;
      ev.preventDefault();

      if (state.tool === 'pan' && panStart) {
        panX = panStart.px + (ev.clientX - panStart.x);
        panY = panStart.py + (ev.clientY - panStart.y);
        applyTransform();
        return;
      }

      if (!liveStroke) return;
      var pt = toCanvasPoint(ev.clientX, ev.clientY);
      var p = liveStroke.p;
      var dx = pt[0] - p[p.length - 2];
      var dy = pt[1] - p[p.length - 1];
      if (dx * dx + dy * dy < 6) return;
      p.push(pt[0], pt[1]);
      render();
    }, { passive: false });

    function finishPointer(ev) {
      if (ev.pointerId !== activePointer) return;
      ev.preventDefault();
      activePointer = null;
      panStart = null;
      post({ type: 'gesture', active: false });

      if (liveStroke && state.activeLayerId) {
        var finished = liveStroke;
        liveStroke = null;
        var layer = getActiveLayer();
        if (layer) {
          layer.strokes = (layer.strokes || []).concat([finished]);
        }
        render();
        post({ type: 'strokeEnd', layerId: state.activeLayerId, stroke: finished });
      }
    }

    canvas.addEventListener('pointerup', finishPointer, { passive: false });
    canvas.addEventListener('pointercancel', finishPointer, { passive: false });

    window.__drawCmd = function(cmd) {
      if (cmd.type === 'sync') {
        state.backgroundColor = cmd.backgroundColor || '#FFFFFF';
        state.layers = cmd.layers || [];
        state.activeLayerId = cmd.activeLayerId || null;
        state.tool = cmd.tool || 'pen';
        state.color = cmd.color || '#1F2937';
        state.size = cmd.size || 16;
        state.opacity = cmd.opacity != null ? cmd.opacity : 1;
        var prevZoom = state.zoom;
        state.zoom = cmd.zoom || 1;
        if (state.zoom === 1 && prevZoom !== 1) {
          panX = 0;
          panY = 0;
        }
        applyTransform();
        render();
      } else if (cmd.type === 'resetView') {
        panX = 0;
        panY = 0;
        applyTransform();
      } else if (cmd.type === 'exportPng') {
        render();
        try {
          var dataUrl = canvas.toDataURL('image/png');
          post({ type: 'pngExport', requestId: cmd.requestId, dataUrl: dataUrl });
        } catch (err) {
          post({ type: 'pngError', requestId: cmd.requestId, message: String(err) });
        }
      }
    };

    post({ type: 'ready' });
  </script>
</body>
</html>`;

export const DrawingCanvasWebView = forwardRef<
  DrawingCanvasHandle,
  DrawingCanvasWebViewProps
>(function DrawingCanvasWebView(
  {
    backgroundColor,
    layers,
    activeLayerId,
    tool,
    color,
    size,
    opacity,
    zoom,
    onStrokeComplete,
    onLockedTouch,
    onDrawingGestureChange,
  },
  ref,
) {
  const webViewRef = useRef<WebViewInstance | null>(null);
  const [ready, setReady] = useState(false);
  const pendingExports = useRef<
    Map<string, { resolve: (dataUrl: string) => void; reject: (err: Error) => void }>
  >(new Map());

  const syncPayload = useMemo(
    () => ({
      type: 'sync',
      backgroundColor,
      layers,
      activeLayerId,
      tool,
      color,
      size,
      opacity,
      zoom,
    }),
    [backgroundColor, layers, activeLayerId, tool, color, size, opacity, zoom],
  );

  useEffect(() => {
    if (!ready) return;
    webViewRef.current?.injectJavaScript(
      `window.__drawCmd && window.__drawCmd(${JSON.stringify(syncPayload)}); true;`,
    );
  }, [ready, syncPayload]);

  useImperativeHandle(
    ref,
    () => ({
      exportPng() {
        return new Promise<string>((resolve, reject) => {
          if (!webViewRef.current || !ready) {
            reject(new Error('El lienzo aún está cargando.'));
            return;
          }
          const requestId = `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const timeout = setTimeout(() => {
            pendingExports.current.delete(requestId);
            reject(new Error('Tiempo agotado al generar el PNG del dibujo.'));
          }, 12_000);

          pendingExports.current.set(requestId, {
            resolve: (dataUrl) => {
              clearTimeout(timeout);
              resolve(dataUrl);
            },
            reject: (err) => {
              clearTimeout(timeout);
              reject(err);
            },
          });

          webViewRef.current.injectJavaScript(
            `window.__drawCmd && window.__drawCmd(${JSON.stringify({
              type: 'exportPng',
              requestId,
            })}); true;`,
          );
        });
      },
      resetView() {
        webViewRef.current?.injectJavaScript(
          `window.__drawCmd && window.__drawCmd({ type: 'resetView' }); true;`,
        );
      },
    }),
    [ready],
  );

  function handleMessage(event: WebViewMessageEvent) {
    try {
      const msg = JSON.parse(event.nativeEvent.data) as {
        type: string;
        layerId?: string;
        stroke?: DrawingStroke;
        active?: boolean;
        requestId?: string;
        dataUrl?: string;
        message?: string;
      };
      if (msg.type === 'ready') {
        setReady(true);
      } else if (msg.type === 'strokeEnd' && msg.layerId && msg.stroke) {
        onStrokeComplete(msg.layerId, msg.stroke);
      } else if (msg.type === 'locked') {
        onLockedTouch?.();
      } else if (msg.type === 'gesture') {
        onDrawingGestureChange?.(Boolean(msg.active));
      } else if (msg.type === 'pngExport' && msg.requestId && msg.dataUrl) {
        const entry = pendingExports.current.get(msg.requestId);
        if (entry) {
          pendingExports.current.delete(msg.requestId);
          entry.resolve(msg.dataUrl);
        }
      } else if (msg.type === 'pngError' && msg.requestId) {
        const entry = pendingExports.current.get(msg.requestId);
        if (entry) {
          pendingExports.current.delete(msg.requestId);
          entry.reject(new Error(msg.message || 'No se pudo exportar el PNG.'));
        }
      }
    } catch {
      // Ignora mensajes no válidos.
    }
  }

  return (
    <View style={styles.container}>
      <NativeWebView
        ref={webViewRef}
        source={{ html: CANVAS_HTML }}
        style={styles.webview}
        javaScriptEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        nestedScrollEnabled={false}
        originWhitelist={['*']}
        onMessage={handleMessage}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.12)',
  },
  webview: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
});
