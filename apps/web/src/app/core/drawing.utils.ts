import { DrawingLayer, DrawingStroke } from './models';

export const DRAWING_CANVAS_SIZE = 1080;
export const MAX_DRAWING_LAYERS = 5;

export function roundCoord(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Simplifica puntos consecutivos muy cercanos para mantener el JSON vectorial
 * ultra ligero en Supabase sin perder suavidad en las curvas.
 */
export function simplifyFlatPoints(
  points: number[],
  minDist = 2.4,
): number[] {
  if (points.length <= 4) return points.map(roundCoord);

  const out: number[] = [roundCoord(points[0]), roundCoord(points[1])];
  const minSq = minDist * minDist;
  let lastX = points[0];
  let lastY = points[1];

  for (let i = 2; i < points.length - 2; i += 2) {
    const x = points[i];
    const y = points[i + 1];
    const dx = x - lastX;
    const dy = y - lastY;
    if (dx * dx + dy * dy >= minSq) {
      out.push(roundCoord(x), roundCoord(y));
      lastX = x;
      lastY = y;
    }
  }

  // Siempre conserva el punto final exacto del trazo.
  const endX = points[points.length - 2];
  const endY = points[points.length - 1];
  out.push(roundCoord(endX), roundCoord(endY));
  return out;
}

/**
 * Dibuja todos los trazos vectoriales de una sola capa en su propio canvas
 * transparente. El borrador usa `destination-out` y solo afecta a esta capa.
 */
export function renderStrokesToContext(
  ctx: CanvasRenderingContext2D,
  strokes: DrawingStroke[],
  canvasSize = DRAWING_CANVAS_SIZE,
): void {
  ctx.clearRect(0, 0, canvasSize, canvasSize);

  for (const stroke of strokes) {
    const pts = stroke.p;
    if (!pts || pts.length < 2) continue;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1, stroke.s);

    if (stroke.t === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.fillStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = Math.max(0.05, Math.min(1, stroke.o ?? 1));
      ctx.strokeStyle = stroke.c || '#111827';
      ctx.fillStyle = stroke.c || '#111827';
    }

    if (pts.length === 2 || (pts.length === 4 && pts[0] === pts[2] && pts[1] === pts[3])) {
      ctx.beginPath();
      ctx.arc(pts[0], pts[1], Math.max(0.5, stroke.s / 2), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }

    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);

    if (pts.length === 4) {
      ctx.lineTo(pts[2], pts[3]);
    } else {
      for (let i = 2; i < pts.length - 2; i += 2) {
        const midX = (pts[i] + pts[i + 2]) / 2;
        const midY = (pts[i + 1] + pts[i + 3]) / 2;
        ctx.quadraticCurveTo(pts[i], pts[i + 1], midX, midY);
      }
      ctx.lineTo(pts[pts.length - 2], pts[pts.length - 1]);
    }

    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Combina fondo + todas las capas visibles en orden ascendente de `z_index`
 * sobre un canvas destino (usado para previsualización en vivo y exportación PNG).
 */
export function compositeLayersToCanvas(
  targetCtx: CanvasRenderingContext2D,
  backgroundColor: string,
  layers: DrawingLayer[],
  layerBuffer: HTMLCanvasElement,
  activeStrokeOverride?: { layerId: string; stroke: DrawingStroke } | null,
  canvasSize = DRAWING_CANVAS_SIZE,
): void {
  targetCtx.save();
  targetCtx.globalCompositeOperation = 'source-over';
  targetCtx.globalAlpha = 1;
  targetCtx.fillStyle = backgroundColor || '#FFFFFF';
  targetCtx.fillRect(0, 0, canvasSize, canvasSize);

  const bufCtx = layerBuffer.getContext('2d');
  if (!bufCtx) {
    targetCtx.restore();
    return;
  }

  const ordered = [...layers].sort((a, b) => a.z_index - b.z_index);
  for (const layer of ordered) {
    if (!layer.visible) continue;
    const strokes =
      activeStrokeOverride && activeStrokeOverride.layerId === layer.id
        ? [...layer.strokes, activeStrokeOverride.stroke]
        : layer.strokes;

    renderStrokesToContext(bufCtx, strokes, canvasSize);

    targetCtx.save();
    targetCtx.globalAlpha = Math.max(0, Math.min(1, Number(layer.opacity) || 1));
    targetCtx.drawImage(layerBuffer, 0, 0, canvasSize, canvasSize);
    targetCtx.restore();
  }

  targetCtx.restore();
}
