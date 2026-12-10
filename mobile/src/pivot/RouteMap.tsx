import { useRef, useState } from 'react';
import { Image, Linking, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Layers, LocateFixed } from 'lucide-react-native';
import { useIsFocused } from '@react-navigation/native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { colors, Label } from './PivotUI';
import { fitMap, project, shiftMap, visibleTiles } from './routeGeometry';
import type { Camera, Coordinate, RoutePoint } from './routeGeometry';
import { configuredMap, tileKey, tileUrl } from './routeTiles';
import type { OfflineMap } from './routeTiles';
import { VectorBasemap } from './VectorBasemap';

const height = 218;
const maxWidth = 750;
const provider = configuredMap;

function lines(points: readonly RoutePoint[], camera: Camera, width: number, height: number) {
  const paths: string[][] = [];
  const size = 256 * 2 ** camera.zoom;
  let lastSegment: number | undefined, lastX: number | undefined;
  for (const point of points) {
    const { x, y } = project(point, camera, width, height);
    if (point.segment !== lastSegment || lastX === undefined || Math.abs(x - lastX) > size / 2) paths.push([]);
    paths[paths.length - 1].push(`${x.toFixed(1)},${y.toFixed(1)}`);
    lastSegment = point.segment; lastX = x;
  }
  return paths;
}

export function RouteMap({ points = [], planned = [], centre, position, dark, recording, offline, fill, controlsBottom = 12,
  publicArea, locate, onMapOnly }: {
  points?: readonly RoutePoint[]; planned?: readonly RoutePoint[]; centre?: Coordinate; position?: Coordinate;
  dark?: boolean; recording?: boolean; offline?: OfflineMap; fill?: boolean; controlsBottom?: number;
  publicArea?: boolean; locate?: () => void; onMapOnly?: boolean;
}) {
  const [size, setSize] = useState({ width: 320, height });
  const visible = useIsFocused();
  const { width, height: mapHeight } = size;
  const [moved, move] = useState<Camera>();
  const [online, setOnline] = useState(Boolean(publicArea && !provider));
  const [fail, setFail] = useState(false);
  const [vectorState, setVectorState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const fitted = fitMap([...planned, ...points, ...(position ? [position] : []), ...(!points.length && !planned.length && centre ? [centre] : [])], width, mapHeight);
  const focus = fill && fitted && !points.length && !planned.length ? { ...fitted, zoom: 16 } : fitted;
  const camera = moved ?? focus;
  const current = useRef(camera);
  current.current = camera;
  const gesture = useRef<Camera | null>(null);
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy }) => Boolean(current.current && (fill ? Math.hypot(dx, dy) > 7 : Math.abs(dx) > 7 && Math.abs(dx) >= Math.abs(dy))),
    onPanResponderGrant: () => { gesture.current = current.current; },
    onPanResponderMove: (_, { dx, dy }) => { if (gesture.current) move(shiftMap(gesture.current, dx, dy)); },
    onPanResponderRelease: () => { gesture.current = null; },
    onPanResponderTerminate: () => { gesture.current = null; },
  })).current;
  const zoom = (delta: number) => {
    if (camera) move({ ...camera, zoom: Math.min(17, Math.max(1, camera.zoom + delta)) });
  };
  const liveTiles = Boolean(provider && visible && online && !recording && camera && !fail);
  const vector = !provider && visible && online && !recording && camera;
  const showOffline = Boolean(offline && (!vector || vectorState === 'failed') && !liveTiles);
  const tiles = camera && (liveTiles || showOffline) ? visibleTiles(camera, width, mapHeight) : [];
  const offlineVisible = offline && !liveTiles ? tiles.filter(tile => offline.tiles[tileKey(tile)]).length : 0;
  const marker = position ?? points.at(-1);
  const pin = camera && marker ? project(marker, camera, width, mapHeight) : null;
  const mapFailed = fail || (!!vector && vectorState === 'failed');
  const hasMap = liveTiles || !!vector && vectorState === 'ready' || offlineVisible > 0;
  const toggleTiles = () => { setVectorState('loading'); setOnline(!online || mapFailed); setFail(false); };
  const mapStatus = offlineVisible ? offlineVisible < tiles.length ? 'Partial offline area' : 'Offline basemap'
    : mapFailed ? 'Basemap could not be loaded' : vector ? 'Loading OpenStreetMap…' : offline ? 'Outside downloaded map' : 'Basemap unavailable';
  return <View style={[s.shell, dark && s.dark, fill && s.shellFill]}>
    <View style={[s.viewport, fill && s.viewportFill]} onLayout={event => {
      const layout = event.nativeEvent.layout;
      const next = { width: Math.max(1, Math.min(fill ? 1600 : maxWidth, layout.width)), height: Math.max(1, layout.height) };
      if (next.width !== width || next.height !== mapHeight) setSize(next);
    }}
      {...pan.panHandlers} accessibilityLabel={points.length ? 'Map of recorded GPS sections' : planned.length ? 'Map of saved route sections' : 'Area map'}>
      {tiles.map(tile => {
        const uri = liveTiles && provider ? tileUrl(provider, tile) : offline?.tiles[tileKey(tile)];
        return uri && <Image accessible={false} key={tile.key} source={{ uri }}
          onError={liveTiles ? () => setFail(true) : undefined} fadeDuration={0}
          style={{ position: 'absolute', width: 256, height: 256, left: tile.left, top: tile.top }} />;
      })}
      {vector && vectorState !== 'failed' && <VectorBasemap camera={vector} width={width} height={mapHeight} onStatus={setVectorState} />}
      {camera && <Svg width={width} height={mapHeight} style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
        {lines(planned, camera, width, mapHeight).map((path, i) => <Polyline key={`route:${i}`} points={path.join(' ')} fill="none" stroke="#2367AF"
          strokeDasharray="5 4" strokeWidth={4} strokeLinejoin="round" />)}
        {lines(points, camera, width, mapHeight).map((path, i) => <Polyline key={`trace:${i}`} points={path.join(' ')} fill="none"
          stroke={dark ? colors.yellow : '#A64819'} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />)}
        {pin && <Circle cx={pin.x} cy={pin.y} r={5} fill={dark ? colors.yellow : '#A64819'} stroke={colors.canvas} strokeWidth={2} />}
      </Svg>}
      {(!hasMap || offlineVisible > 0) && !onMapOnly && <View pointerEvents="none" style={[s.badge,
        fill ? { bottom: controlsBottom + 58, maxWidth: '65%' } : s.badgeInline, dark && s.dark]}>
        <Label light={dark} muted={!dark} small>{mapStatus}</Label>
        {fill && camera && !recording && !online && <Label muted small>Online tiles share the viewed area.</Label>}
      </View>}
    </View>
    {hasMap && <View style={[s.credit, fill && !onMapOnly ? { bottom: controlsBottom + 58, left: 16, right: undefined, maxWidth: '65%' }
      : { bottom: fill ? 4 : 54 }]}>
      {liveTiles || offlineVisible > 0 ? <Label small>{liveTiles ? provider?.attribution : offline?.attribution}</Label> : <>
        <Credit text="© OpenStreetMap contributors" url="https://www.openstreetmap.org/copyright" />
        <Credit text="© OpenMapTiles" url="https://www.openmaptiles.org/" />
        <Credit text="OpenFreeMap" url="https://openfreemap.org/" />
      </>}
    </View>}
    {camera && fill && !onMapOnly && <View style={[s.floatControls, { bottom: controlsBottom }]} pointerEvents="box-none">
      {!recording && <View style={s.zoomPill}>
        <Control label="Zoom in" text="+" pressed={() => zoom(1)} />
        <Control label="Zoom out" text="−" pressed={() => zoom(-1)} />
      </View>}
      {!recording && <Pressable accessibilityRole="button" accessibilityLabel={online && !mapFailed ? 'Hide online map' : 'Load online map'}
        onPress={toggleTiles}
        style={[s.fab, online && !mapFailed && s.fabActive]}><Layers size={19} color={online && !mapFailed ? colors.canvas : colors.ink} /></Pressable>}
      <Pressable accessibilityRole="button" accessibilityLabel={locate ? 'Use current location for forecast' : 'Fit map'}
        onPress={() => { move(undefined); locate?.(); }} style={s.fab}><LocateFixed size={19} color={colors.ink} /></Pressable>
    </View>}
    {camera && !fill && <View style={s.controls}>
      <Control label="Zoom in" text="+" pressed={() => zoom(1)} />
      <Control label="Zoom out" text="−" pressed={() => zoom(-1)} />
      <Control label="Fit map" text="Fit" pressed={() => move(undefined)} />
      {!recording && <Control label={online && !mapFailed ? 'Hide online map' : 'Load online map'} text={online && !mapFailed ? 'Hide online map' : 'Load online map'}
        pressed={toggleTiles} />}
    </View>}
    {camera && !recording && !online && !fill && <Label light={dark} muted={!dark} small>Online tiles share the area being viewed with the map provider.</Label>}
    {!!planned.length && !fill && <Label light={dark} muted={!dark} small>Blue dashed line: saved route, not verified road access. Breaks are not connected.</Label>}
  </View>;
}

function Credit({ text, url }: { text: string; url: string }) {
  return <Text accessibilityRole="link" onPress={() => { void Linking.openURL(url).catch(() => undefined); }} style={s.creditText}>{text}</Text>;
}

function Control({ label, text, pressed }: { label: string; text: string; pressed: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={pressed} style={s.control}><Label small>{text}</Label></Pressable>;
}

const s = StyleSheet.create({
  shell: { backgroundColor: '#ECF0EB', borderRadius: 16, overflow: 'hidden' },
  shellFill: { ...StyleSheet.absoluteFill, borderRadius: 0 },
  dark: { backgroundColor: '#262A28' },
  viewport: { height, width: '100%', maxWidth, alignSelf: 'center', overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  viewportFill: { flex: 1, height: undefined, maxWidth: undefined },
  badge: { position: 'absolute', left: 16, paddingVertical: 6, paddingHorizontal: 9, borderRadius: 10, backgroundColor: colors.canvas },
  badgeInline: { top: 10, left: 10 },
  credit: { position: 'absolute', right: 4, bottom: 56, padding: 4, gap: 5, flexDirection: 'row', flexWrap: 'wrap', maxWidth: '95%', backgroundColor: colors.canvas },
  creditText: { color: colors.ink, fontSize: 10, textDecorationLine: 'underline' },
  floatControls: { position: 'absolute', right: 16, gap: 8, alignItems: 'flex-end' },
  zoomPill: { flexDirection: 'row', backgroundColor: colors.translucent, borderRadius: 20 },
  fab: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.canvas, alignItems: 'center', justifyContent: 'center' },
  fabActive: { backgroundColor: colors.ink },
  controls: { flexDirection: 'row', flexWrap: 'wrap', padding: 6, gap: 6 },
  control: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8,
    borderRadius: 8, backgroundColor: colors.canvas },
});
