import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

function limit(value: number, bound: number) {
  'worklet';
  return Math.max(-bound, Math.min(bound, value));
}

export function AreaMap({ map, overlay, header, footer, bottomInset }: {
  map: ReactNode; overlay: ReactNode; header: ReactNode; footer: ReactNode; bottomInset: number;
}) {
  const size = useSharedValue({ width: 0, height: 0 });
  const scale = useSharedValue(1.2);
  const offset = useSharedValue({ x: 0, y: 0 });
  const scaleAtPinch = useSharedValue(1);
  const fit = (x: number, y: number, zoom: number) => {
    'worklet';
    const { width, height } = size.get();
    return { x: limit(x, width * (zoom - 1) / 2), y: limit(y, height * (zoom - 1) / 2) };
  };
  const setZoom = (zoom: number) => {
    'worklet';
    zoom = Math.max(1, Math.min(3, zoom));
    const { x, y } = offset.get();
    offset.set(fit(x, y, zoom));
    scale.set(zoom);
  };
  const zoomBy = (factor: number) => {
    'worklet';
    setZoom(scale.get() * factor);
  };
  const pan = usePanGesture({
    minDistance: 3,
    maxPointers: 1,
    activeCursor: 'grabbing',
    onUpdate: ({ changeX, changeY }) => {
      const { x, y } = offset.get();
      offset.set(fit(x + changeX, y + changeY, scale.get()));
    },
  });
  const pinch = usePinchGesture({
    onActivate: () => scaleAtPinch.set(scale.get()),
    onUpdate: event => setZoom(scaleAtPinch.get() * event.scale),
  });
  const gestures = useSimultaneousGestures(pan, pinch);
  const transform = useAnimatedStyle(() => {
    const zoom = scale.get();
    const position = offset.get();
    const { x, y } = fit(position.x, position.y, zoom);
    return { transform: [{ translateX: x }, { translateY: y }, { scale: zoom }] };
  });

  return <View style={styles.root} onLayout={({ nativeEvent: { layout: { width, height } } }) => size.set({ width, height })}>
    <Animated.View testID="area-map-image" pointerEvents="none" style={[StyleSheet.absoluteFill, transform]}>{map}</Animated.View>
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>{overlay}</View>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingBottom: bottomInset }}
      keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      {header}
      <View style={styles.gap}>
        <GestureDetector gesture={gestures} touchAction="none">
          <View testID="area-map-pan" style={StyleSheet.absoluteFill} />
        </GestureDetector>
        <View style={styles.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel="Zoom out" onPress={() => scheduleOnUI(zoomBy, 1 / 1.25)} style={styles.zoom}>
            <Text style={styles.symbol}>−</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Zoom in" onPress={() => scheduleOnUI(zoomBy, 1.25)} style={styles.zoom}>
            <Text style={styles.symbol}>+</Text>
          </Pressable>
        </View>
      </View>
      {footer}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  gap: { flexGrow: 1, minHeight: 72 },
  controls: { position: 'absolute', right: 16, bottom: 10, flexDirection: 'row', gap: 8 },
  zoom: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#38383A',
    borderRadius: 12, backgroundColor: '#1C1C1E' },
  symbol: { color: '#F5F5F7', fontSize: 24, lineHeight: 28 },
});
