import '@expo/metro-runtime';
import { registerRootComponent } from 'expo';
import App from './App';
import { registerForecastWidget } from './src/design/forecastWidget';
import './src/pivot/recorder';

registerRootComponent(App);
registerForecastWidget();
