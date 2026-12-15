import { GestureHandlerRootView } from 'react-native-gesture-handler';
import DesignApp from './src/design/DesignApp';

export default function App() {
  return <GestureHandlerRootView style={{ flex: 1 }}><DesignApp /></GestureHandlerRootView>;
}
