import { useEffect, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { MapPin, Search, X } from 'lucide-react-native';
import { colors } from './PivotUI';
import { localPlaces, searchMapPlaces } from './placeSearch';
import type { MapPlace } from './placeSearch';

export function MapSearch({ area, top, select, close }: {
  area: string; top: number; select: (place: MapPlace) => void; close: () => void;
}) {
  const [text, setText] = useState('');
  const [remote, setRemote] = useState<{ query: string; places?: MapPlace[] }>();
  const { height } = useWindowDimensions();
  const query = text.trim().replace(/\s+/g, ' ');
  const lookup = query.length >= 3 && /[\p{L}\p{N}]/u.test(query);
  const result = remote?.query === query ? remote : undefined;
  useEffect(() => {
    if (!lookup) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      setRemote({ query });
      controller.abort();
    }, 8_000);
    const debounce = setTimeout(() => {
      void searchMapPlaces(query, controller.signal).then(places => {
        if (!controller.signal.aborted) setRemote({ query, places });
      }).catch(() => {
        if (!controller.signal.aborted) setRemote({ query });
      }).finally(() => clearTimeout(timeout));
    }, 350);
    return () => { clearTimeout(timeout); clearTimeout(debounce); controller.abort(); };
  }, [query, lookup]);
  const places = [...new Map([...(result?.places ?? []), ...localPlaces(query)].map(place => [place.area, place])).values()];
  if (query.toLowerCase() === 'sub') places.sort((a, b) => Number(b.area.startsWith('Surabaya,')) - Number(a.area.startsWith('Surabaya,')));
  const dismiss = () => { Keyboard.dismiss(); close(); };
  return <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
    <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={dismiss} />
    <View style={[s.panel, { top }]}>
      <View style={s.field}><Search size={18} color={colors.muted} />
        <TextInput accessibilityLabel="Search cities or districts" placeholder="Search cities or districts" placeholderTextColor={colors.muted}
          autoFocus autoCorrect={false} value={text} maxLength={100} onChangeText={setText} style={s.input}
          onKeyPress={event => { if (event.nativeEvent.key === 'Escape') dismiss(); }} />
        <Pressable accessibilityRole="button" accessibilityLabel="Close location search" onPress={dismiss} style={s.close}>
          <X size={18} color={colors.ink} />
        </Pressable>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: Math.min(320, height * 0.35) }}>
        {places.map(place => <Pressable key={place.area} accessibilityRole="button" accessibilityLabel={place.area}
          accessibilityState={{ selected: place.area === area }} style={s.option}
          onPress={() => { Keyboard.dismiss(); select(place); close(); }}>
          <MapPin size={16} color={colors.muted} /><Text style={s.name}>{place.area}</Text>
        </Pressable>)}
        <Text accessibilityLiveRegion="polite" style={s.meta}>
          {lookup ? !result ? 'Searching places…' : !result.places ? 'Online search unavailable. Try again or choose a listed area.'
            : !places.length ? 'No matching places. Try a city, district or landmark.' : 'Search results from Photon.'
            : 'Type at least 3 characters to search more places.'}
        </Text>
      </ScrollView>
    </View>
  </View>;
}

const s = StyleSheet.create({
  panel: { position: 'absolute', left: 16, right: 16, backgroundColor: colors.canvas, borderRadius: 24, overflow: 'hidden',
    borderWidth: 1, borderColor: colors.line, elevation: 6, shadowColor: colors.ink, shadowOpacity: 0.12, shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 } },
  field: { flexDirection: 'row', alignItems: 'center', paddingLeft: 14, gap: 8, borderBottomWidth: 1, borderColor: colors.line },
  input: { flex: 1, minWidth: 0, minHeight: 48, color: colors.ink, fontSize: 16, fontFamily: 'Inter_600SemiBold' },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 14, paddingVertical: 8, gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  name: { flex: 1, fontFamily: 'Inter_600SemiBold', color: colors.ink, fontSize: 14 },
  meta: { color: colors.muted, paddingHorizontal: 14, paddingVertical: 8, fontSize: 12, fontFamily: 'Inter_400Regular' },
});
