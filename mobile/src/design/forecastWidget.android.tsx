import AsyncStorage from '@react-native-async-storage/async-storage';
import { TurboModuleRegistry } from 'react-native';
import type { WidgetSnapshot } from './forecastWidget';

const cacheKey = 'aeriva:widget:v1';
const names = ['AerivaSmall', 'AerivaMedium'];
let writes = Promise.resolve();
const widgets = () => TurboModuleRegistry.get('AndroidWidget')
  ? require('react-native-android-widget') as typeof import('react-native-android-widget') : null;

function WeatherWidget({ data, medium }: { data: WidgetSnapshot | null; medium: boolean }) {
  const { FlexWidget, TextWidget } = widgets()!;
  const at = data ? Date.parse(data.updatedAt) : NaN;
  const age = Date.now() - at;
  const available = Number.isFinite(at) && age < 86400000;
  const line = (text: string, fontSize = 12) => <TextWidget text={text} maxLines={1} style={{ color: '#F5F5F7', fontSize }} />;
  return <FlexWidget clickAction="OPEN_APP" style={{ width: 'match_parent', height: 'match_parent',
    flexDirection: 'column', padding: 10, justifyContent: 'space-between', backgroundColor: '#1C1C1E', borderRadius: 16 }}>
    {line(data?.area && available && medium ? `AERIVA · ${data.area}` : 'AERIVA', 12)}
    {available && data ? line(data.air == null ? 'AQI unavailable' : `AQI ${Math.round(data.air)}`, 16) : line('Open AERIVA to refresh')}
    {available && data && (medium ? line(`${data.activity} · ${data.rain == null ? 'Rain unavailable' : `Rain ${Math.round(data.rain)}%`}`)
      : line(data.next ?? 'No scored times'))}
    {available && data && line(`${age >= 3600000 ? 'Old · ' : ''}${new Date(at + 25200000).toISOString().slice(11, 16)} WIB`, 10)}
  </FlexWidget>;
}

export function registerForecastWidget() {
  widgets()?.registerWidgetTaskHandler(async ({ widgetAction, widgetInfo, renderWidget }) => {
    if (!['WIDGET_ADDED', 'WIDGET_UPDATE', 'WIDGET_RESIZED'].includes(widgetAction)) return;
    const data = await AsyncStorage.getItem(cacheKey).then(raw => raw ? JSON.parse(raw) : null).catch(() => null);
    renderWidget(<WeatherWidget data={data} medium={widgetInfo.widgetName === names[1]} />);
  });
}

export async function publishForecastWidget(data: WidgetSnapshot | null) {
  const widgetApi = widgets();
  if (!widgetApi) return;
  writes = writes.catch(() => undefined).then(async () => {
    if (data) await AsyncStorage.setItem(cacheKey, JSON.stringify(data));
    else await AsyncStorage.removeItem(cacheKey);
    await Promise.all(names.map(widgetName => widgetApi.requestWidgetUpdate({ widgetName,
      renderWidget: () => <WeatherWidget data={data} medium={widgetName === names[1]} />,
    })));
  });
  return writes;
}
