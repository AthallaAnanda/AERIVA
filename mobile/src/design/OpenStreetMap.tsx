import { createElement, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { osmMapUrl, osmPlaceUrl } from '../openStreetMap';

export default function OpenStreetMap({ lat, lon }: { lat: unknown; lon: unknown }) {
  const [failed, setFailed] = useState(false);
  const mapUrl = osmMapUrl(lat, lon), placeUrl = osmPlaceUrl(lat, lon);
  if (!mapUrl || !placeUrl) return <Text style={{ color: '#A1A1A6' }}>Koordinat lokasi belum tersedia.</Text>;
  return <View style={{ gap: 8 }}>
    {failed ? <Text style={{ color: '#A1A1A6' }}>Peta belum dapat dimuat. Buka OpenStreetMap untuk mencoba lagi.</Text> :
      Platform.OS === 'web' ? createElement('iframe', { title: 'Peta OpenStreetMap', src: mapUrl, style: { width: '100%', height: 220, border: 0, borderRadius: 12 } }) :
        <View style={{ height: 220, borderRadius: 12, overflow: 'hidden' }}><WebView source={{ uri: mapUrl }} originWhitelist={['https://www.openstreetmap.org']} onError={() => setFailed(true)} onHttpError={() => setFailed(true)} /></View>}
    <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(placeUrl).catch(() => setFailed(true)); }}><Text style={{ color: '#50B6FF' }}>Buka di OpenStreetMap ↗</Text></Pressable>
    <Text style={{ color: '#A1A1A6', fontSize: 11 }}>© OpenStreetMap contributors</Text>
  </View>;
}
