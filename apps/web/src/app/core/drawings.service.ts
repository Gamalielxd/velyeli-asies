import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { SettingsService } from './settings.service';
import { MediaService } from './media.service';
import { OfflineCacheService } from './offline-cache.service';
import { Drawing, DrawingLayer, DrawingStroke } from './models';
import { dateKey } from './date.utils';
import { DRAWING_CANVAS_SIZE, MAX_DRAWING_LAYERS } from './drawing.utils';

export interface ActiveDrawingBundle {
  drawing: Drawing;
  layers: DrawingLayer[];
}

@Injectable({ providedIn: 'root' })
export class DrawingsService {
  private readonly supabase = inject(SupabaseService).client;
  private readonly settings = inject(SettingsService);
  private readonly media = inject(MediaService);
  private readonly cache = inject(OfflineCacheService);

  async loadActive(): Promise<ActiveDrawingBundle | null> {
    const { data: drawing, error } = await this.supabase
      .from('drawings')
      .select('*')
      .eq('status', 'IN_PROGRESS')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle<Drawing>();

    if (error) throw error;
    if (!drawing) return null;

    const { data: layers, error: layersError } = await this.supabase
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

  async createActive(
    title: string,
    backgroundColor = '#FFFFFF',
  ): Promise<ActiveDrawingBundle> {
    const existing = await this.loadActive();
    if (existing) return existing;

    const me = this.settings.currentUser();
    const cleanTitle = title.trim() || 'Dibujo juntos';

    const { data: drawing, error } = await this.supabase
      .from('drawings')
      .insert({
        title: cleanTitle,
        status: 'IN_PROGRESS',
        background_color: backgroundColor,
        canvas_size: DRAWING_CANVAS_SIZE,
        created_by: me?.id ?? null,
      })
      .select()
      .single<Drawing>();

    if (error) throw error;

    const firstLayerName = me ? `Capa de ${me.display_name}` : 'Capa 1';
    const { data: layer, error: layerError } = await this.supabase
      .from('drawing_layers')
      .insert({
        drawing_id: drawing.id,
        name: firstLayerName,
        z_index: 0,
        created_by: me?.id ?? null,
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

  async addLayer(
    drawingId: string,
    existingLayers: DrawingLayer[],
    position: 'top' | 'bottom',
    customName?: string,
  ): Promise<DrawingLayer[]> {
    if (existingLayers.length >= MAX_DRAWING_LAYERS) {
      throw new Error(`El límite es de ${MAX_DRAWING_LAYERS} capas por dibujo.`);
    }

    const me = this.settings.currentUser();
    const defaultName = me
      ? `Capa ${existingLayers.length + 1} · ${me.display_name}`
      : `Capa ${existingLayers.length + 1}`;
    const name = customName?.trim() || defaultName;

    const ordered = [...existingLayers].sort((a, b) => a.z_index - b.z_index);

    if (position === 'bottom') {
      // Desplaza todas las capas existentes hacia arriba (+1) para insertar abajo en 0.
      for (let i = 0; i < ordered.length; i++) {
        const nextZ = i + 1;
        ordered[i] = { ...ordered[i], z_index: nextZ };
        const { error: shiftErr } = await this.supabase
          .from('drawing_layers')
          .update({ z_index: nextZ })
          .eq('id', ordered[i].id);
        if (shiftErr) throw shiftErr;
      }
    }

    const newZ = position === 'bottom' ? 0 : ordered.length;
    const { data: created, error } = await this.supabase
      .from('drawing_layers')
      .insert({
        drawing_id: drawingId,
        name,
        z_index: newZ,
        created_by: me?.id ?? null,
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

  async reorderLayers(orderedBottomToTop: DrawingLayer[]): Promise<DrawingLayer[]> {
    const updated: DrawingLayer[] = [];
    for (let i = 0; i < orderedBottomToTop.length; i++) {
      const layer = { ...orderedBottomToTop[i], z_index: i };
      const { error } = await this.supabase
        .from('drawing_layers')
        .update({ z_index: i })
        .eq('id', layer.id);
      if (error) throw error;
      updated.push(layer);
    }
    return updated;
  }

  async saveTurn(
    drawing: Pick<Drawing, 'id' | 'title' | 'background_color'>,
    layers: DrawingLayer[],
    onlyLayerIds?: ReadonlySet<string>,
  ): Promise<void> {
    const { error: drawErr } = await this.supabase
      .from('drawings')
      .update({
        title: drawing.title.trim() || 'Dibujo juntos',
        background_color: drawing.background_color,
      })
      .eq('id', drawing.id);
    if (drawErr) throw drawErr;

    const toSave = onlyLayerIds
      ? layers.filter((layer) => onlyLayerIds.has(layer.id))
      : layers;

    for (const layer of toSave) {
      const { error: layerErr } = await this.supabase
        .from('drawing_layers')
        .update({
          name: layer.name,
          z_index: layer.z_index,
          visible: layer.visible,
          opacity: layer.opacity,
          locked: layer.locked,
          strokes: layer.strokes,
        })
        .eq('id', layer.id);
      if (layerErr) throw layerErr;
    }
  }

  async deleteLayer(layerId: string): Promise<void> {
    const { error } = await this.supabase
      .from('drawing_layers')
      .delete()
      .eq('id', layerId);
    if (error) throw error;
  }

  async discardActive(drawingId: string): Promise<void> {
    // Borra los vectores de las capas primero para liberar espacio en Supabase.
    const { error: layersErr } = await this.supabase
      .from('drawing_layers')
      .delete()
      .eq('drawing_id', drawingId);
    if (layersErr) throw layersErr;

    const { error: drawErr } = await this.supabase
      .from('drawings')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', drawingId);
    if (drawErr) throw drawErr;
  }

  /**
   * Sube el PNG final 1080×1080 a la subcarpeta `Velyeli/Dibujos` en Google Drive,
   * marca el dibujo como COMPLETED y borra los vectores JSON de `drawing_layers`.
   */
  async finalizeAndArchive(
    drawing: Drawing,
    pngBlob: Blob,
  ): Promise<Drawing> {
    const me = this.settings.currentUser();
    const safeSlug = (drawing.title || 'dibujo')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'dibujo';
    const fileName = `${Date.now()}-${safeSlug}.png`;
    const file = new File([pngBlob], fileName, { type: 'image/png' });

    const form = new FormData();
    form.append('file', file, fileName);
    form.append('fileName', fileName);
    form.append('mimeType', 'image/png');
    form.append('subFolder', 'Dibujos');

    const { data: uploadData, error: uploadError } =
      await this.supabase.functions.invoke('drive-upload-url', {
        body: form,
      });

    if (uploadError) throw uploadError;
    const driveFileId = (uploadData as { id?: string } | null)?.id;
    if (!driveFileId) {
      throw new Error('Google Drive no devolvió el ID del dibujo guardado.');
    }

    const now = new Date();
    const { data: completed, error: updateError } = await this.supabase
      .from('drawings')
      .update({
        title: drawing.title.trim() || 'Dibujo juntos',
        background_color: drawing.background_color,
        status: 'COMPLETED',
        completed_by: me?.id ?? null,
        drive_file_id: driveFileId,
        drawing_date: dateKey(now),
        completed_at: now.toISOString(),
      })
      .eq('id', drawing.id)
      .select()
      .single<Drawing>();

    if (updateError) throw updateError;

    // Limpieza automática: borra todos los vectores JSON de Supabase.
    await this.supabase
      .from('drawing_layers')
      .delete()
      .eq('drawing_id', drawing.id);

    return completed;
  }

  async loadCompletedAll(): Promise<Drawing[]> {
    const cacheKey = 'drawings_completed_all';
    try {
      const { data, error } = await this.supabase
        .from('drawings')
        .select('*')
        .eq('status', 'COMPLETED')
        .is('deleted_at', null)
        .order('completed_at', { ascending: false })
        .limit(100);

      if (error) throw error;
      const list = (data ?? []) as Drawing[];
      this.cache.set(cacheKey, list);
      return list;
    } catch {
      return this.cache.get<Drawing[]>(cacheKey) ?? [];
    }
  }

  async loadCompletedMonth(year: number, month: number): Promise<Drawing[]> {
    const startKey = `${year}-${String(month).padStart(2, '0')}-01`;
    const nextMonth = new Date(year, month, 1);
    const endKey = dateKey(nextMonth);
    const cacheKey = `drawings_month_${year}_${String(month).padStart(2, '0')}`;

    try {
      const { data, error } = await this.supabase
        .from('drawings')
        .select('*')
        .eq('status', 'COMPLETED')
        .is('deleted_at', null)
        .gte('drawing_date', startKey)
        .lt('drawing_date', endKey)
        .order('completed_at', { ascending: false });

      if (error) throw error;
      const list = (data ?? []) as Drawing[];
      this.cache.set(cacheKey, list);
      return list;
    } catch {
      return this.cache.get<Drawing[]>(cacheKey) ?? [];
    }
  }

  async softDeleteCompleted(id: string): Promise<void> {
    const { error } = await this.supabase
      .from('drawings')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;
  }

  async imageUrlFor(driveFileId: string): Promise<string> {
    return this.media.urlFor(driveFileId);
  }

  /**
   * Descarga un dibujo como Blob local para que `download` funcione de forma
   * confiable en Safari iOS y navegadores modernos (evita el bloqueo cross-origin).
   */
  async downloadPng(item: Drawing): Promise<void> {
    if (!item.drive_file_id) return;
    const url = await this.imageUrlFor(item.drive_file_id);
    const res = await fetch(url);
    if (!res.ok) throw new Error('No se pudo descargar el dibujo desde Google Drive.');
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    try {
      const safeName = (item.title || 'dibujo').trim().replace(/[\\/:*?"<>|]+/g, '-');
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `${safeName}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
    }
  }
}
