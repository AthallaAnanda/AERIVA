import '@expo/metro-runtime';
import { registerRootComponent } from 'expo';
import App from './App';
import { registerForecastWidget } from './src/design/forecastWidget';

registerRootComponent(App);
registerForecastWidget();
