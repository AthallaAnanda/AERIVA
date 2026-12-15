import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { alertSchedule } from './alertSchedule';

export const supportsDeviceAlerts = Platform.OS === 'android' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
const channelId = 'aeriva-updates';
const historyKey = 'aeriva:alert-dates:v1';
let queue = Promise.resolve();

export async function deviceAlertPermission(request = false) {
  if (!supportsDeviceAlerts) return false;
  if (request) await Notifications.setNotificationChannelAsync(channelId, {
    name: 'AERIVA updates', importance: Notifications.AndroidImportance.DEFAULT,
  });
  const current = await Notifications.getPermissionsAsync();
  return current.granted || Boolean(request && current.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
}

export function syncDeviceAlerts(alerts: ReturnType<typeof alertSchedule>) {
  if (!supportsDeviceAlerts) return Promise.resolve();
  queue = queue.catch(() => undefined).then(async () => {
    const scheduled = (await Notifications.getAllScheduledNotificationsAsync()).filter(item => item.identifier.startsWith('aeriva:'));
    const allowed = alerts.length > 0 && await deviceAlertPermission();
    const now = Date.now();
    const raw = await AsyncStorage.getItem(historyKey);
    const history = Object.fromEntries((Object.entries(raw ? JSON.parse(raw) as Record<string, number> : {}))
      .filter(([, time]) => time > now - 86400000 && time <= now));
    const desired = allowed ? alerts.filter(item => item.at > now && !Object.hasOwn(history, item.id)) : [];
    const desiredAt = new Map(desired.map(item => [item.id, item.at]));
    const unchanged = new Set<string>();
    for (const existing of scheduled) {
      if (desiredAt.has(existing.identifier) && desiredAt.get(existing.identifier) === existing.content.data?.at) unchanged.add(existing.identifier);
      else await Notifications.cancelScheduledNotificationAsync(existing.identifier);
    }
    for (const alert of desired) {
      if (!unchanged.has(alert.id)) await Notifications.scheduleNotificationAsync({
        identifier: alert.id,
        content: { title: alert.title, body: alert.body, data: { at: alert.at } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, channelId, date: new Date(alert.at) },
      });
      history[alert.id] = alert.at;
    }
    await AsyncStorage.setItem(historyKey, JSON.stringify(history));
  });
  return queue;
}
