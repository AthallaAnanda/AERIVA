import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Image, PanResponder, Platform, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePinchGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Layers, LocateFixed } from 'lucide-react-native';
import { useIsFocused } from '@react-navigation/native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { colors, Label, LoadingLabel } from './PivotUI';
import { fitMap, project, scaledTiles, shiftMap, zoomMap } from './routeGeometry';
import type { Camera, Coordinate, RoutePoint } from './routeGeometry';
import { configuredMap, tileKey, tileUrl } from './routeTiles';
import type { OfflineMap } from './routeTiles';
import { UserLocationMarker } from './UserLocationMarker';

const LazyVectorBasemap = lazy(async () => {
  const { VectorBasemap } = await import('./VectorBasemap');
  return { default: VectorBasemap };
});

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

export function RouteMap({ points = [], planned = [], centre, position, dark, offline, fill, controlsBottom = 12,
  publicArea, locate, onMapOnly, interactivePreview, onlineMap, autoLoadOnlineMap, showUserLocation, movementHeading }: {
  points?: readonly RoutePoint[]; planned?: readonly RoutePoint[]; centre?: Coordinate; position?: Coordinate;
  dark?: boolean; offline?: OfflineMap; fill?: boolean; controlsBottom?: number; autoLoadOnlineMap?: boolean;
  publicArea?: boolean; locate?: () => void; onMapOnly?: boolean; interactivePreview?: boolean;
  showUserLocation?: boolean; movementHeading?: number;
  onlineMap?: { enabled: boolean; setEnabled: (enabled: boolean) => void };
}) {
  const [size, setSize] = useState({ width: 320, height });
  const visible = useIsFocused();
  const { width, height: mapHeight } = size;
  const [moved, move] = useState<Camera>();
  const [localOnline, setLocalOnline] = useState(Boolean(autoLoadOnlineMap || publicArea && !provider));
  const online = onlineMap?.enabled ?? localOnline;
  const setOnline = onlineMap?.setEnabled ?? setLocalOnline;
  const [fail, setFail] = useState(false);
  const [vectorState, setVectorState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const fitted = fitMap(position ? [position] : [...planned, ...points, ...(!points.length && !planned.length && centre ? [centre] : [])], width, mapHeight);
  const focus = fill && fitted && (position || !points.length && !planned.length) ? { ...fitted, zoom: 16 } : fitted;
  const camera = moved ?? focus;
  const canZoom = Boolean(camera && (!onMapOnly || interactivePreview));
  const current = useRef(camera);
  current.current = camera;
  const viewport = useRef<React.ComponentRef<typeof View>>(null);
  const fullPan = useRef(false);
  fullPan.current = Boolean(fill && !onMapOnly);
  const gesture = useRef<Camera | null>(null);
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, { dx, dy, numberActiveTouches }) => Boolean(current.current && numberActiveTouches <= 1 &&
      (fullPan.current ? Math.hypot(dx, dy) > 7 : Math.abs(dx) > 7 && Math.abs(dx) >= Math.abs(dy))),
    onPanResponderGrant: () => { gesture.current = current.current; },
    onPanResponderMove: (_, { dx, dy, numberActiveTouches }) => {
      if (numberActiveTouches > 1) gesture.current = null;
      if (gesture.current) move(shiftMap(gesture.current, dx, dy));
    },
    onPanResponderRelease: () => { gesture.current = null; },
    onPanResponderTerminate: () => { gesture.current = null; },
  })).current;
  const origin = useSharedValue({ x: 0, y: 0, zoom: 14 });
  const transform = useSharedValue({ x: 0, y: 0, scale: 1 });
  const scene = useAnimatedStyle(() => {
    const { x, y, scale } = transform.get();
    return { transform: [{ translateX: x }, { translateY: y }, { scale }] };
  });
  useLayoutEffect(() => { transform.set({ x: 0, y: 0, scale: 1 }); }, [moved, transform]);
  const finishPinch = (delta: number, x: number, y: number, toX: number, toY: number) => {
    if (current.current) move(zoomMap(current.current, delta, x, y, toX, toY));
    else transform.set({ x: 0, y: 0, scale: 1 });
  };
  const pinch = usePinchGesture({
    enabled: canZoom,
    onActivate: event => {
      'worklet';
      origin.set({ x: event.focalX - width / 2, y: event.focalY - mapHeight / 2, zoom: camera?.zoom ?? 14 });
    },
    onUpdate: event => {
      'worklet';
      const { x, y, zoom } = origin.get();
      const scale = Math.min(2 ** (17 - zoom), Math.max(2 ** (1 - zoom), event.scale));
      transform.set({ x: event.focalX - width / 2 - x * scale, y: event.focalY - mapHeight / 2 - y * scale, scale });
    },
    onDeactivate: () => {
      'worklet';
      const start = origin.get();
      const { x, y, scale } = transform.get();
      scheduleOnRN(finishPinch, Math.log2(scale), start.x, start.y, x + start.x * scale, y + start.y * scale);
    },
  });
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = viewport.current as unknown as HTMLElement | null;
    if (!node) return;
    const fullMap = fill && !onMapOnly;
    node.style.touchAction = fullMap ? 'none' : 'pan-y';
    if (!canZoom) return;
    let last = -Infinity;
    const wheel = (event: WheelEvent) => {
      if (!current.current || !event.deltaY) return;
      event.preventDefault();
      if (event.timeStamp - last < 100) return;
      last = event.timeStamp;
      const box = node.getBoundingClientRect();
      move(zoomMap(current.current, event.deltaY < 0 ? 1 : -1, event.clientX - box.left - box.width / 2,
        event.clientY - box.top - box.height / 2));
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || !current.current) return;
      if (event.key !== '+' && event.key !== '=' && event.key !== '-') return;
      event.preventDefault();
      move(zoomMap(current.current, event.key === '-' ? -1 : 1));
    };
    node.addEventListener('keydown', keydown);
    if (fullMap) node.addEventListener('wheel', wheel, { passive: false });
    return () => {
      node.removeEventListener('keydown', keydown);
      node.removeEventListener('wheel', wheel);
    };
  }, [canZoom, fill, onMapOnly]);
  const liveTiles = Boolean(provider && visible && online && camera && !fail);
  const vector = !provider && visible && online && camera;
  const showOffline = Boolean(offline && (!vector || vectorState === 'failed') && !liveTiles);
  const tiles = camera && (liveTiles || showOffline) ? scaledTiles(camera, width, mapHeight) : [];
  const offlineVisible = offline && !liveTiles ? tiles.filter(tile => offline.tiles[tileKey(tile)]).length : 0;
  const marker = position ?? points.at(-1);
  const pin = camera && marker ? project(marker, camera, width, mapHeight) : null;
  const mapFailed = fail || (!!vector && vectorState === 'failed');
  const hasMap = liveTiles || !!vector && vectorState === 'ready' || offlineVisible > 0;
  const toggleTiles = () => { setVectorState('loading'); setOnline(!online || mapFailed); setFail(false); };
  const mapAction = online && !mapFailed ? 'Hide online map' : autoLoadOnlineMap && mapFailed ? 'Retry online map' : 'Load online map';
  const showMapActionLabel = autoLoadOnlineMap && (!online || mapFailed);
  const showTileNotice = fill && camera && !online && (!autoLoadOnlineMap || locate);
  const mapStatus = offlineVisible ? offlineVisible < tiles.length ? 'Partial offline area' : 'Offline basemap'
    : mapFailed ? 'Basemap could not be loaded' : vector ? 'Loading map…'
    : autoLoadOnlineMap ? (position && !online ? 'Current location' : undefined)
    : offline ? 'Outside downloaded map' : 'Basemap unavailable';
  const mapLoading = Boolean(vector && vectorState === 'loading' && !offlineVisible);
  const showMapStatus = onMapOnly ? mapLoading : offlineVisible > 0 || (!hasMap && (mapStatus || showTileNotice));
  return <View style={[s.shell, dark && s.dark, fill && s.shellFill]}>
    <View ref={viewport} style={[s.viewport, fill && s.viewportFill]} onLayout={event => {
      const layout = event.nativeEvent.layout;
      const next = { width: Math.max(1, Math.min(fill ? 1600 : maxWidth, layout.width)), height: Math.max(1, layout.height) };
      if (next.width !== width || next.height !== mapHeight) setSize(next);
    }}
       {...pan.panHandlers}
       tabIndex={Platform.OS === 'web' && canZoom ? 0 : undefined}
       accessible={Platform.OS !== 'web' && canZoom}
       accessibilityActions={Platform.OS !== 'web' && canZoom ? [
         { name: 'zoomIn', label: 'Zoom in' }, { name: 'zoomOut', label: 'Zoom out' },
       ] : undefined}
       onAccessibilityAction={event => {
         const action = event.nativeEvent.actionName;
         if (camera && (action === 'zoomIn' || action === 'zoomOut')) move(zoomMap(camera, action === 'zoomIn' ? 1 : -1));
       }}
       accessibilityLabel={points.length ? 'Map of recorded GPS sections' : planned.length ? 'Map of saved route sections' : 'Area map'}>
      <GestureDetector gesture={pinch} touchAction={fill && !onMapOnly ? 'none' : 'pan-y'}>
        <View style={StyleSheet.absoluteFill} collapsable={false}>
          <Animated.View style={[StyleSheet.absoluteFill, scene]} pointerEvents="none">
            {tiles.map(tile => {
              const uri = liveTiles && provider ? tileUrl(provider, tile) : offline?.tiles[tileKey(tile)];
              return uri && <Image accessible={false} key={tile.key} source={{ uri }}
                onError={liveTiles ? () => setFail(true) : undefined} fadeDuration={0}
                style={{ position: 'absolute', width: tile.size, height: tile.size, left: tile.left, top: tile.top }} />;
            })}
            {vector && vectorState !== 'failed' && <Suspense fallback={null}>
              <LazyVectorBasemap camera={vector} width={width} height={mapHeight} onStatus={setVectorState} />
            </Suspense>}
            {camera && <Svg width={width} height={mapHeight} style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
              {lines(planned, camera, width, mapHeight).map((path, i) => <Polyline key={`route:${i}`} points={path.join(' ')} fill="none" stroke="#2367AF"
                strokeDasharray="5 4" strokeWidth={4} strokeLinejoin="round" />)}
              {lines(points, camera, width, mapHeight).map((path, i) => <Polyline key={`trace:${i}`} points={path.join(' ')} fill="none"
                stroke={dark ? colors.yellow : '#A64819'} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />)}
              {pin && (visible && showUserLocation && position ? <UserLocationMarker {...pin} movementHeading={movementHeading} />
                : <Circle cx={pin.x} cy={pin.y} r={5} fill={dark ? colors.yellow : '#A64819'} stroke={colors.canvas} strokeWidth={2} />)}
            </Svg>}
          </Animated.View>
        </View>
      </GestureDetector>
      {showMapStatus && <View pointerEvents="none" style={[s.badge,
        fill ? { bottom: controlsBottom + (showMapActionLabel ? 100 : 58), maxWidth: '65%' } : s.badgeInline, dark && s.dark]}>
        {mapLoading ? <LoadingLabel light={dark}>Loading map…</LoadingLabel>
          : mapStatus && <Label light={dark} muted={!dark} small>{mapStatus}</Label>}
        {showTileNotice && <Label muted small>Online tiles share the viewed area.</Label>}
      </View>}
    </View>
    {camera && fill && !onMapOnly && <View style={[s.floatControls, { bottom: controlsBottom }]} pointerEvents="box-none">
      <Pressable accessibilityRole="button" accessibilityLabel={mapAction}
        accessibilityHint={showMapActionLabel ? 'Shares the viewed area with the map provider' : undefined}
        onPress={toggleTiles}
        style={[s.fab, online && !mapFailed && s.fabActive, showMapActionLabel && s.mapAction]}>
        <Layers size={19} color={online && !mapFailed ? colors.canvas : colors.ink} />
        {showMapActionLabel && <Label small>{mapAction}</Label>}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={locate ? 'Use current location for forecast' : position ? 'Recenter on current location' : 'Fit map'}
        onPress={() => { move(undefined); locate?.(); }} style={s.fab}><LocateFixed size={19} color={colors.ink} /></Pressable>
    </View>}
    {camera && !fill && <View style={s.controls}>
      <Control label="Fit map" text="Fit" pressed={() => move(undefined)} />
      <Control label={mapAction} text={mapAction} pressed={toggleTiles} />
    </View>}
    {camera && !online && !fill && <Label light={dark} muted={!dark} small>Online tiles share the area being viewed with the map provider.</Label>}
    {!!planned.length && !fill && <Label light={dark} muted={!dark} small>Blue dashed line: saved route, not verified road access. Breaks are not connected.</Label>}
  </View>;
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
  floatControls: { position: 'absolute', right: 16, gap: 8, alignItems: 'flex-end' },
  fab: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.canvas, alignItems: 'center', justifyContent: 'center' },
  fabActive: { backgroundColor: colors.ink },
  mapAction: { width: 'auto', paddingHorizontal: 12, flexDirection: 'row', gap: 8 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', padding: 6, gap: 6 },
  control: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8,
    borderRadius: 8, backgroundColor: colors.canvas },
});
