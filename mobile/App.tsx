import { Platform, Text, View } from 'react-native';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { BookOpen, CircleUserRound, HeartPulse, NotebookPen, Sun } from 'lucide-react-native';
import { Action, Brand, color, Page, Title, ui } from './src/ui';
import { Account, Setup } from './src/Setup';
import { useLocalProfile } from './src/local';
import { Plan, Today, useOutlook } from './src/Outlook';
import { ForecastDetails } from './src/ForecastDetails';
import type { ForecastView } from './src/ForecastDetails';
import { Explore } from './src/Explore';
import { Journal } from './src/Journal';
import { Settings } from './src/Settings';

type MainRoutes = { Tabs: undefined; Plan: undefined; Preference: undefined; Detail: { view: ForecastView; at?: number } };
type TabRoutes = { Today: undefined; Journal: undefined; Facilities: undefined; Education: undefined; Profile: undefined };
const Stack = createNativeStackNavigator<MainRoutes>();
const Tabs = createBottomTabNavigator<TabRoutes>();
const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: color.white, card: color.white, text: color.ink, border: color.line, primary: color.accent },
};

export default function App() {
  const state = useLocalProfile();
  const { email, profile } = state;
  const prefs = profile?.preferences;
  const outlook = useOutlook(prefs?.city);

  return <SafeAreaProvider>
    <StatusBar style="dark" />
    {state.ready && state.error ? <View accessibilityLiveRegion="polite" style={{ paddingHorizontal: 20, paddingBottom: 8 }}><Text style={ui.small}>{state.error}</Text></View> : null}
    {!state.ready ? <Page standalone backgroundColor={color.white}>
      <Brand />
      <Title title={state.error || 'Membuka Aeriva…'} />
      {state.error ? <Action label="Coba lagi" onPress={() => void state.load()} /> : null}
    </Page> : !email || !profile ? <Account exists={state.exists} signIn={state.signIn} />
      : !prefs ? <Setup first onSave={preferences => state.update({ preferences })} />
      : <NavigationContainer theme={theme}>
        <Stack.Navigator screenOptions={{ headerShadowVisible: false, headerTintColor: color.ink, headerBackTitle: 'Kembali' }}>
          <Stack.Screen name="Tabs" options={{ headerShown: false, title: 'Beranda' }}>
            {({ navigation }) => <Tabs.Navigator screenOptions={{
              headerShown: false, tabBarActiveTintColor: color.accent, tabBarInactiveTintColor: color.muted,
              tabBarLabelStyle: { fontSize: 11, lineHeight: 14, fontWeight: '600' },
              tabBarStyle: { backgroundColor: color.bg, borderTopColor: color.line, ...(Platform.OS === 'web' && { height: 56, paddingBottom: 3 }) },
            }}>
              <Tabs.Screen name="Today" options={{ title: 'Beranda', tabBarIcon: ({ size, color }) => <Sun size={size} color={color} /> }}>
                {() => <Today result={outlook} profile={profile} openPlan={() => navigation.navigate('Plan')} editLocation={() => navigation.navigate('Preference')} explore={(view, at) => navigation.navigate('Detail', { view, at })} />}
              </Tabs.Screen>
              <Tabs.Screen name="Journal" options={{ title: 'Jurnal', tabBarIcon: ({ size, color }) => <NotebookPen size={size} color={color} /> }}>
                {() => <Journal profile={profile} update={state.update} />}
              </Tabs.Screen>
              <Tabs.Screen name="Facilities" options={{ title: 'Faskes', tabBarIcon: ({ size, color }) => <HeartPulse size={size} color={color} /> }}>
                {() => <Explore city={prefs.city} />}
              </Tabs.Screen>
              <Tabs.Screen name="Education" options={{ title: 'Edukasi', tabBarIcon: ({ size, color }) => <BookOpen size={size} color={color} /> }}>
                {() => <Explore city={prefs.city} education />}
              </Tabs.Screen>
              <Tabs.Screen name="Profile" options={{ title: 'Profil', tabBarIcon: ({ size, color }) => <CircleUserRound size={size} color={color} /> }}>
                {() => <Settings email={email} profile={profile} update={state.update} editPreferences={() => navigation.navigate('Preference')} signOut={state.signOut} outlook={outlook.data} />}
              </Tabs.Screen>
            </Tabs.Navigator>}
          </Stack.Screen>
          <Stack.Screen name="Plan" options={{ title: 'Rencana aktivitas' }}>
            {({ navigation }) => <Plan result={outlook} profile={profile} openGear={at => navigation.navigate('Detail', { view: 'gear', at })} />}
          </Stack.Screen>
          <Stack.Screen name="Detail" options={{ title: 'Kondisi lingkungan' }}>
            {({ route, navigation }) => <ForecastDetails initial={route.params.view} at={route.params.at} outlook={outlook.data} stale={outlook.stale} profile={profile} update={state.update} editPreferences={() => navigation.navigate('Preference')} />}
          </Stack.Screen>
          <Stack.Screen name="Preference" options={{ title: 'Preferensi' }}>
            {({ navigation }) => <Setup initial={prefs} onSave={preferences => { state.update({ preferences }); navigation.goBack(); }} />}
          </Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>}
  </SafeAreaProvider>;
}
