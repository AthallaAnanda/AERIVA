import { createElement, useEffect, useRef, useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

export type MapPoint = { latitude: number; longitude: number };
export const validPoint = (point: MapPoint) => Number.isFinite(point.latitude) && Number.isFinite(point.longitude) && Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180;

function mapHtml(point: MapPoint) {
  const center = JSON.stringify([point.longitude, point.latitude]);
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"/><link href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css" rel="stylesheet"/><style>html,body,#map{margin:0;width:100%;height:100%;background:#1c1c1e}.maplibregl-ctrl-bottom-right{bottom:190px}.maplibregl-ctrl-attrib{font-size:9px}</style><script>window.reportMap=function(v){const m=JSON.stringify(v);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(m);else parent.postMessage(m,'*')};window.mapReady=false;setTimeout(()=>{if(!window.mapReady)window.reportMap({error:'map_unavailable'})},20000)</script></head><body><div id="map"></div><script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script><script>
  try {const center=${center};const map=new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/dark',center,zoom:13});
  map.on('load',()=>{window.mapReady=true;window.reportMap({ready:true})});
  const marker=new maplibregl.Marker({color:'#52B4F9'}).setLngLat(center).addTo(map);
  map.on('click',e=>{marker.setLngLat(e.lngLat);window.reportMap({latitude:e.lngLat.lat,longitude:e.lngLat.lng})});} catch(e) {window.reportMap({error:'map_unavailable'})}
  </script></body></html>`;
}

export default function MapPicker({ point, onPick }: { point: MapPoint; onPick: (point: MapPoint) => void }) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [failed, setFailed] = useState(false);
  const initial = useRef(validPoint(point) ? point : { latitude: -6.2449, longitude: 106.7985 });
  const html = useRef(mapHtml(initial.current));
  function receive(raw: string) {
    try { const value = JSON.parse(raw); if (value.error === 'map_unavailable') setFailed(true); else if (value.ready) setFailed(false); else if (validPoint(value)) onPick({ latitude: value.latitude, longitude: value.longitude }); } catch { /* Ignore non-map messages. */ }
  }
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const listener = (event: MessageEvent) => { if (event.source === frame.current?.contentWindow && typeof event.data === 'string') receive(event.data); };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  });
  if (failed) return <View pointerEvents="none" style={{ flex: 1, width: '100%', height: '100%', justifyContent: 'center', paddingHorizontal: 24 }}><Text style={{ color: '#FFFFFF', textAlign: 'center', backgroundColor: '#1C1C1E', padding: 12, borderRadius: 12 }}>Peta interaktif belum tersedia. Gambar di belakang hanya contoh. Periksa koneksi atau cari alamat.</Text></View>;
  return <View style={{ flex: 1, width: '100%', height: '100%' }}>
    {Platform.OS === 'web' ? createElement('iframe', { ref: frame, title: 'Choose location on map', srcDoc: html.current, style: { width: '100%', height: '100%', border: 0 }, sandbox: 'allow-scripts' }) :
      <WebView originWhitelist={['*']} source={{ html: html.current, baseUrl: 'https://openfreemap.org/' }} onMessage={event => receive(event.nativeEvent.data)} onError={() => setFailed(true)} onShouldStartLoadWithRequest={request => { if (['about:blank', 'about:srcdoc', 'https://openfreemap.org', 'https://openfreemap.org/'].includes(request.url)) return true; if (request.url.startsWith('https://')) void Linking.openURL(request.url).catch(() => undefined); return false; }} style={{ flex: 1, backgroundColor: '#1C1C1E' }} />}
  </View>;
}
