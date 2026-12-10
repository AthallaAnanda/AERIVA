import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, Rect, Text } from 'react-native-svg';
import { readVectorTemplate, readVectorTile, vectorViewport } from './openFreeMap';
import type { VectorTileDrawing } from './openFreeMap';
import type { Camera } from './routeGeometry';
import { tileKey } from './routeTiles';

const paints = [
  ['park', '#D6E3CC', 0], ['water', '#BAD6DE', 0], ['stream', '#BAD6DE', 1.1],
  ['building', '#E3DED7', 0], ['path', '#FCF9F2', 0.85], ['road', '#FFFFFF', 1.5], ['arterial', '#FFF2D4', 2.7],
] as const;

export function VectorBasemap({ camera, width, height, onStatus }: {
  camera: Camera; width: number; height: number; onStatus: (state: 'loading' | 'ready' | 'failed') => void;
}) {
  const [completed, setCompleted] = useState('');
  const [failed, setFailed] = useState('');
  const cache = useRef(new Map<string, VectorTileDrawing>());
  const template = useRef<string>(undefined);
  const visible = vectorViewport(camera, width, height);
  const key = [...new Set(visible.map(tileKey))].join(',');
  const tiles = useMemo(() => key.split(',').filter(Boolean).map(value => {
    const [z, x, y] = value.split('/').map(Number);
    return { z, x, y };
  }), [key]);

  useEffect(() => {
    if (!tiles.length || tiles.length > 64) return;
    const pending = tiles.filter(tile => !cache.current.has(tileKey(tile)));
    if (!pending.length) { setCompleted(key); return; }
    const controller = new AbortController();
    const deadline = setTimeout(() => {
      controller.abort();
      setFailed(cache.current.size && tiles.some(tile => cache.current.has(tileKey(tile))) ? '' : key);
      setCompleted(key);
    }, 12_000);
    const delay = setTimeout(() => void (async () => {
      try {
        const url = template.current ?? await readVectorTemplate(controller.signal);
        template.current = url;
        let index = 0;
        let errors = 0;
        const worker = async () => {
          while (!controller.signal.aborted && index < pending.length) {
            const tile = pending[index++];
            try {
              const drawings = await readVectorTile(url, tile, controller.signal);
              if (!controller.signal.aborted) cache.current.set(tileKey(tile), drawings);
            } catch {
              if (controller.signal.aborted) return;
              errors++;
            }
          }
        };
        await Promise.all([worker(), worker(), worker(), worker()]);
        if (controller.signal.aborted) return;
        const currentTiles = new Set(tiles.map(tileKey));
        for (const id of cache.current.keys()) if (cache.current.size > 64 && !currentTiles.has(id)) cache.current.delete(id);
        setFailed(errors === pending.length && pending.length === tiles.length ? key : '');
        setCompleted(key);
      } catch {
        if (!controller.signal.aborted) { setFailed(key); setCompleted(key); }
      } finally { clearTimeout(deadline); }
    })(), 130);
    return () => { clearTimeout(delay); clearTimeout(deadline); controller.abort(); };
  }, [key, tiles]);

  useEffect(() => {
    onStatus(completed !== key ? 'loading' : failed === key ? 'failed' : 'ready');
  }, [completed, failed, key, onStatus]);

  return <View pointerEvents="none" accessible={false} aria-hidden style={StyleSheet.absoluteFill}>
    {visible.map(tile => {
      const drawing = cache.current.get(tileKey(tile));
      if (!drawing) return null;
      return <Svg key={tile.key} viewBox="0 0 256 256" width={tile.size} height={tile.size}
        style={{ position: 'absolute', left: tile.left, top: tile.top, overflow: 'hidden' }}>
        <Rect width={256} height={256} fill="#EFEDE7" />
        {paints.map(([layer, color, stroke]) => !!drawing.shapes[layer] && <Path key={layer} d={drawing.shapes[layer]!}
          fill={stroke ? 'none' : color} stroke={stroke ? color : 'none'} strokeWidth={stroke} strokeLinecap="round" />)}
        {drawing.names.map(({ name, x, y }) => <Text key={`${x}:${y}`} x={x} y={y} textAnchor="middle"
          fill="#565752" fontSize={11 * 256 / tile.size} fontWeight="600">{name}</Text>)}
      </Svg>;
    })}
  </View>;
}
