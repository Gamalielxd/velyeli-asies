import AsyncStorage from '@react-native-async-storage/async-storage';
import { dateKey } from './dates';
import { uploadBase64PngToDrive } from './media';
import { supabase } from './supabase';
import type { Drawing, DrawingLayer, DrawingStroke } from './types';

export const DRAWING_CANVAS_SIZE = 1080;
export const MAX_DRAWING_LAYERS = 5;
export const DRAWING_SUBFOLDER = 'Dibujos';

const COMPLETED_CACHE_KEY = 'velyeli_completed_drawings_v1';

export interface ActiveDrawingBundle {
  drawing: Drawing;
  layers: DrawingLayer[];
}

export async function readCachedCompletedDrawings(): Promise<Drawing[]> {
  try {
    const raw = await AsyncStorage.getItem(COMPLETED_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Drawing[]) : [];
  } catch {
    return [];
  }
}

async function writeCachedCompletedDrawings(list: Drawing[]): Promise<void> {
  try {
    await AsyncStorage.setItem(COMPLETED_CACHE_KEY, JSON.stringify(list));
  } catch {
    // Ignora si el almacenamiento está restringido.
  }
}

export async function loadActiveDrawing(): Promise<ActiveDrawingBundle | null> {
  const { data: drawing, error } = await supabase
    .from('drawings')
    .select('*')
    .eq('status', 'IN_PROGRESS')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle<Drawing>();

  if (error) throw error;
  if (!drawing) return null;

  const { data: layers, error: layersError } = await supabase
    .from('drawing_layers')
    .select('*')
    .eq('drawing_id', drawing.id)
    .order('z_index', { ascending: true });

  if (layersError) throw layersError;

  const normalized: DrawingLayer[] = ((layers ?? []) as DrawingLayer[]).map(
    (layer) => ({
      ...layer,
      opacity: Number(layer.opacity ?? 1),
      strokes: Array.isArray(layer.strokes)
        ? (layer.strokes as DrawingStroke[])
        : [],
    }),
  );

  return { drawing, layers: normalized };
}

export async function createActiveDrawing(
  title: string,
  backgroundColor: string,
  userId: string | null,
  displayName: string | null,
): Promise<ActiveDrawingBundle> {
  const existing = await loadActiveDrawing();
  if (existing) return existing;

  const cleanTitle = title.trim() || 'Dibujo juntos';
  const { data: drawing, error } = await supabase
    .from('drawings')
    .insert({
      title: cleanTitle,
      status: 'IN_PROGRESS',
      background_color: backgroundColor,
      canvas_size: DRAWING_CANVAS_SIZE,
      created_by: userId,
    })
    .select()
    .single<Drawing>();

  if (error) throw error;

  const firstLayerName = displayName ? `Capa de ${displayName}` : 'Capa 1';
  const { data: layer, error: layerError } = await supabase
    .from('drawing_layers')
    .insert({
      drawing_id: drawing.id,
      name: firstLayerName,
      z_index: 0,
      created_by: userId,
      visible: true,
      opacity: 1,
      locked: false,
      strokes: [],
    })
    .select()
    .single<DrawingLayer>();

  if (layerError) throw layerError;

  return {
    drawing,
    layers: [{ ...layer, opacity: Number(layer.opacity ?? 1), strokes: [] }],
  };
}

export async function addDrawingLayer(
  drawingId: string,
  existingLayers: DrawingLayer[],
  position: 'top' | 'bottom',
  userId: string | null,
  displayName: string | null,
): Promise<DrawingLayer[]> {
  if (existingLayers.length >= MAX_DRAWING_LAYERS) {
    throw new Error(`El límite es de ${MAX_DRAWING_LAYERS} capas por dibujo.`);
  }

  const ordered = [...existingLayers].sort((a, b) => a.z_index - b.z_index);
  if (position === 'bottom') {
    for (let i = 0; i < ordered.length; i++) {
      const nextZ = i + 1;
      ordered[i] = { ...ordered[i], z_index: nextZ };
      const { error: shiftErr } = await supabase
        .from('drawing_layers')
        .update({ z_index: nextZ })
        .eq('id', ordered[i].id);
      if (shiftErr) throw shiftErr;
    }
  }

  const name = displayName
    ? `Capa ${existingLayers.length + 1} · ${displayName}`
    : `Capa ${existingLayers.length + 1}`;
  const newZ = position === 'bottom' ? 0 : ordered.length;

  const { data: created, error } = await supabase
    .from('drawing_layers')
    .insert({
      drawing_id: drawingId,
      name,
      z_index: newZ,
      created_by: userId,
      visible: true,
      opacity: 1,
      locked: false,
      strokes: [],
    })
    .select()
    .single<DrawingLayer>();

  if (error) throw error;

  const normalized: DrawingLayer = {
    ...created,
    opacity: Number(created.opacity ?? 1),
    strokes: [],
  };
  return [...ordered, normalized].sort((a, b) => a.z_index - b.z_index);
}

export async function reorderDrawingLayers(
  layers: DrawingLayer[],
): Promise<DrawingLayer[]> {
  const reindexed = layers.map((layer, index) => ({
    ...layer,
    z_index: index,
  }));
  for (const layer of reindexed) {
    const { error } = await supabase
      .from('drawing_layers')
      .update({ z_index: layer.z_index })
      .eq('id', layer.id);
    if (error) throw error;
  }
  return reindexed;
}

export async function deleteDrawingLayer(
  layerId: string,
  remainingLayers: DrawingLayer[],
): Promise<DrawingLayer[]> {
  const { error } = await supabase
    .from('drawing_layers')
    .delete()
    .eq('id', layerId);
  if (error) throw error;
  return reorderDrawingLayers(remainingLayers.filter((l) => l.id !== layerId));
}

export async function saveDrawingTurn(
  drawingId: string,
  title: string,
  backgroundColor: string,
  layers: DrawingLayer[],
  onlyLayerIds?: ReadonlySet<string>,
): Promise<void> {
  const { error: drawingErr } = await supabase
    .from('drawings')
    .update({
      title: title.trim() || 'Dibujo juntos',
      background_color: backgroundColor,
    })
    .eq('id', drawingId);

  if (drawingErr) throw drawingErr;

  const targets = onlyLayerIds
    ? layers.filter((layer) => onlyLayerIds.has(layer.id))
    : layers;

  for (const layer of targets) {
    const { error } = await supabase
      .from('drawing_layers')
      .update({
        name: layer.name,
        z_index: layer.z_index,
        visible: layer.visible,
        opacity: Number(layer.opacity.toFixed(2)),
        locked: layer.locked,
        strokes: layer.strokes,
      })
      .eq('id', layer.id);
    if (error) throw error;
  }
}

export async function finalizeDrawing(
  drawing: Drawing,
  title: string,
  pngBase64: string,
  completedBy: string | null,
): Promise<Drawing> {
  const cleanTitle = title.trim() || 'Dibujo juntos';
  const slug = cleanTitle
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const stamp = dateKey(new Date());
  const fileName = `dibujo-${stamp}-${slug || 'velyeli'}.png`;

  const driveFileId = await uploadBase64PngToDrive(
    pngBase64,
    fileName,
    DRAWING_SUBFOLDER,
  );

  const nowIso = new Date().toISOString();
  const { data: updated, error: updateErr } = await supabase
    .from('drawings')
    .update({
      title: cleanTitle,
      status: 'COMPLETED',
      drive_file_id: driveFileId,
      completed_by: completedBy,
      completed_at: nowIso,
      drawing_date: stamp,
    })
    .eq('id', drawing.id)
    .select()
    .single<Drawing>();

  if (updateErr) throw updateErr;

  // Limpia los vectores temporales en Supabase para mantener la BD ligera.
  await supabase.from('drawing_layers').delete().eq('drawing_id', drawing.id);

  const cached = await readCachedCompletedDrawings();
  await writeCachedCompletedDrawings([
    updated,
    ...cached.filter((item) => item.id !== updated.id),
  ]);
  return updated;
}

export async function discardActiveDrawing(drawingId: string): Promise<void> {
  const { error } = await supabase
    .from('drawings')
    .delete()
    .eq('id', drawingId);
  if (error) throw error;
}

export async function loadCompletedDrawings(): Promise<Drawing[]> {
  try {
    const { data, error } = await supabase
      .from('drawings')
      .select('*')
      .eq('status', 'COMPLETED')
      .is('deleted_at', null)
      .order('completed_at', { ascending: false })
      .limit(60);

    if (error) throw error;
    const list = (data ?? []) as Drawing[];
    await writeCachedCompletedDrawings(list);
    return list;
  } catch (err) {
    const cached = await readCachedCompletedDrawings();
    if (cached.length > 0) return cached;
    throw err;
  }
}

export async function loadCompletedDrawingsForMonth(
  year: number,
  month: number,
): Promise<Drawing[]> {
  const first = dateKey(new Date(year, month - 1, 1));
  const last = dateKey(new Date(year, month, 0));
  try {
    const { data, error } = await supabase
      .from('drawings')
      .select('*')
      .eq('status', 'COMPLETED')
      .is('deleted_at', null)
      .gte('drawing_date', first)
      .lte('drawing_date', last)
      .order('completed_at', { ascending: false });

    if (error) throw error;
    return (data ?? []) as Drawing[];
  } catch {
    const cached = await readCachedCompletedDrawings();
    return cached.filter((d) => {
      const key = (d.drawing_date ?? d.completed_at ?? '').slice(0, 10);
      return key >= first && key <= last;
    });
  }
}

export async function softDeleteDrawing(drawingId: string): Promise<void> {
  const { error } = await supabase
    .from('drawings')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', drawingId);
  if (error) throw error;

  const cached = await readCachedCompletedDrawings();
  await writeCachedCompletedDrawings(cached.filter((item) => item.id !== drawingId));
}
