import type { ReactNode } from 'react';
import { createContext, useContext, useEffect, useState } from 'react';
import { AccessibilityInfo, Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputProps, TextStyle, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import tokens from './tokens.json';
import screenData from './screens.json';
import { penAssets } from './assets';
import iconData from './icons.json';

export type PenNode = {
  id: string; name?: string; type: string; children?: PenNode[]; enabled?: boolean;
  width?: number | string; height?: number | string; x?: number; y?: number;
  layout?: string; layoutPosition?: string; gap?: number; padding?: number | number[];
  justifyContent?: string; alignItems?: string; fill?: string | PenFill;
  cornerRadius?: number | string | number[]; clip?: boolean; opacity?: number;
  stroke?: string; strokeWidth?: number | { top?: number; right?: number; bottom?: number; left?: number }; content?: string; fontSize?: number;
  fontFamily?: string; fontWeight?: string; letterSpacing?: number; lineHeight?: number;
  textAlign?: TextStyle['textAlign']; textGrowth?: string; icon?: string;
  effect?: { type: string; radius: number }; sourceRef?: string;
};
type PenFill = { type: string; url?: string; mode?: string; rotation?: number; colors?: { color: string; position: number }[] };
export type NodeBinding = {
  onPress?: () => void; content?: string; hidden?: boolean; style?: ViewStyle & TextStyle;
  input?: TextInputProps; label?: string; selected?: boolean; children?: ReactNode; pointerEvents?: 'auto' | 'none' | 'box-none' | 'box-only';
};
export type BindNode = (node: PenNode, ancestors: PenNode[]) => NodeBinding | undefined;
const Bindings = createContext<BindNode>(() => undefined);
const ActionOwner = createContext(false);
const ReducedMotion = createContext(false);
function MotionPressable({ children, style, onPress, ...props }: React.ComponentProps<typeof Pressable>) {
  const reduced = useContext(ReducedMotion);
  return <Pressable {...props} onPress={onPress} style={state => [typeof style === 'function' ? style(state) : style, !reduced && { transform: [{ scale: state.pressed ? 0.96 : 1 }] }, Platform.OS === 'web' && !reduced ? { transition: 'transform 150ms ease-out, opacity 150ms ease-out' } as ViewStyle : undefined]}>{children}</Pressable>;
}
export const screens = screenData as unknown as Record<string, PenNode>;
export function token(value: string | number | undefined): any {
  return typeof value === 'string' && value.startsWith('$') ? (tokens as Record<string, unknown>)[value.slice(1)] : value;
}
export function descendants(node: PenNode): PenNode[] {
  return [node, ...(node.children ?? []).flatMap(descendants)];
}
export const nodeText = (node: PenNode) => descendants(node).filter(child => child.type === 'text').map(child => child.content).join(' ');
const axis = (value?: string) => value === 'space_between' ? 'space-between' : value === 'end' ? 'flex-end' : value === 'start' ? 'flex-start' : value;
// Measured from the supplied export using its embedded SF Pro font, including
// its normal line boxes. Multiplying every size by 1.2 causes cumulative drift.
const normalLineHeights: Record<number, number> = { 10: 12, 11: 13, 12: 14, 13: 15, 14: 16, 15: 18, 16: 19, 17: 20, 18: 21, 19: 23, 20: 24, 21: 25, 22: 26, 24: 29, 25: 30, 26: 31, 28: 34, 44: 53 };

function dimensions(node: PenNode, parent?: PenNode): ViewStyle {
  const style: { -readonly [K in keyof ViewStyle]: ViewStyle[K] } = { flexShrink: 0 };
  const horizontal = parent?.layout !== 'vertical';
  if (typeof node.width === 'number') style.width = node.width >= 350 ? '100%' : node.width;
  if (node.width === 'fill_container') {
    if (horizontal && parent?.layout !== 'none' && node.layoutPosition !== 'absolute') { style.flexGrow = 1; style.flexBasis = 0; style.minWidth = 0; }
    else style.width = '100%';
  }
  if (typeof node.height === 'number') style.height = node.height;
  if (node.height === 'fill_container') {
    if (!horizontal && parent?.layout !== 'none' && node.layoutPosition !== 'absolute') { style.flexGrow = 1; style.flexBasis = 0; style.minHeight = 0; }
    else if (node.layoutPosition === 'absolute' || parent?.layout === 'none') style.height = '100%';
    else style.alignSelf = 'stretch';
  }
  if (node.layoutPosition === 'absolute' || parent?.layout === 'none') {
    style.position = 'absolute'; style.left = node.x ?? 0; style.top = node.y ?? 0;
  }
  return style;
}
function radiusStyle(value: PenNode['cornerRadius']): ViewStyle {
  const radius = token(value as string | number);
  if (Array.isArray(radius)) return { borderTopLeftRadius: radius[0], borderTopRightRadius: radius[1], borderBottomRightRadius: radius[2], borderBottomLeftRadius: radius[3] };
  return typeof radius === 'number' ? { borderRadius: radius } : {};
}
export function nodeStyle(node: PenNode, parent?: PenNode): ViewStyle {
  const padding = node.padding;
  const pad: ViewStyle = Array.isArray(padding) ? {
    paddingTop: padding[0], paddingRight: padding[1], paddingBottom: padding[2] ?? padding[0], paddingLeft: padding[3] ?? padding[1],
  } : typeof padding === 'number' ? { padding } : {};
  return {
    ...dimensions(node, parent), ...radiusStyle(node.cornerRadius), ...pad,
    flexDirection: node.layout === 'vertical' ? 'column' : 'row',
    alignItems: (axis(node.alignItems) ?? 'flex-start') as ViewStyle['alignItems'],
    justifyContent: (axis(node.justifyContent) ?? 'flex-start') as ViewStyle['justifyContent'],
    ...(node.gap !== undefined ? { gap: token(node.gap) } : {}),
    ...(typeof node.fill === 'string' ? { backgroundColor: token(node.fill) } : {}),
    ...(node.stroke && node.strokeWidth ? {
      borderColor: token(node.stroke),
      ...(typeof node.strokeWidth === 'number' ? { borderWidth: node.strokeWidth } : {
        borderTopWidth: node.strokeWidth.top ?? 0, borderRightWidth: node.strokeWidth.right ?? 0,
        borderBottomWidth: node.strokeWidth.bottom ?? 0, borderLeftWidth: node.strokeWidth.left ?? 0,
      }),
    } : {}),
    ...(node.clip ? { overflow: 'hidden' } : {}),
    ...(node.opacity !== undefined ? { opacity: node.opacity } : {}),
    ...(node.type === 'ellipse' ? { borderRadius: 999 } : {}),
  };
}
function textStyle(node: PenNode, parent?: PenNode): TextStyle {
  const size = node.fontSize ?? 15;
  const numeric = node.fontWeight === 'bold' ? 700 : node.fontWeight === 'normal' ? 400 : Number(node.fontWeight ?? 400);
  const weight = numeric >= 650 ? 700 : numeric >= 550 ? 600 : numeric >= 450 ? 500 : 400;
  return {
    ...dimensions(node, parent), color: token(typeof node.fill === 'string' ? node.fill : '$av-text'),
    fontFamily: `SFPro${size >= 28 ? 'Display' : 'Text'}${weight}`,
    fontSize: size, lineHeight: node.lineHeight ? Math.round(size * node.lineHeight) : normalLineHeights[size] ?? Math.round(size * 1.2),
    letterSpacing: node.letterSpacing ?? 0, textAlign: node.textAlign ?? 'left',
    includeFontPadding: false, ...(Platform.OS === 'web' ? { whiteSpace: 'pre-wrap' } as TextStyle : {}),
  };
}
function Background({ node }: { node: PenNode }) {
  const fill = node.fill;
  if (!fill || typeof fill === 'string') return null;
  if (fill.type === 'image' && fill.url && penAssets[fill.url]) return <Image source={penAssets[fill.url]} resizeMode={fill.mode === 'contain' ? 'contain' : 'cover'} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} />;
  if (fill.type === 'gradient' && fill.colors?.length) {
    const colors = fill.colors.map(stop => token(stop.color)) as [string, string, ...string[]];
    return <LinearGradient colors={colors} locations={fill.colors.map(stop => stop.position) as [number, number, ...number[]]} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />;
  }
  return null;
}
export function NativeNode({ node, ancestors = [], style: override }: { node: PenNode; ancestors?: PenNode[]; style?: ViewStyle }) {
  const bind = useContext(Bindings);
  const insideAction = useContext(ActionOwner);
  const binding = bind(node, ancestors);
  if (node.enabled === false || binding?.hidden) return null;
  const parent = ancestors.at(-1);
  const action = insideAction ? undefined : binding?.onPress;
  const accessibility = { accessibilityRole: action ? 'button' as const : undefined, accessibilityLabel: binding?.label ?? (action ? nodeText(node) || node.name : undefined), accessibilityState: binding?.selected === undefined ? undefined : { selected: binding.selected } };
  if (node.type === 'text') {
    const style = [textStyle(node, parent), override, binding?.style];
    if (binding?.input) return <TextInput testID={`pen-${node.id}`} {...binding.input} accessibilityLabel={binding.label ?? binding.input.accessibilityLabel ?? node.name} placeholderTextColor={token('$av-text-2')} style={[style, { padding: 0, minWidth: 0, flexGrow: 1, outlineWidth: 0 }]} />;
    return <Text testID={`pen-${node.id}`} {...accessibility} onPress={action} style={style}>{binding?.content ?? node.content}</Text>;
  }
  const style = [nodeStyle(node, parent), override, binding?.style];
  let content: ReactNode;
  if (node.type === 'icon') {
    const original = (iconData as Record<string, { viewBox: string; paths: { d: string; 'fill-rule'?: string }[] }>)[node.icon ?? ''];
    const tint = token(typeof node.fill === 'string' ? node.fill : '$av-text');
    content = original ? <Svg width={Number(node.width) || 18} height={Number(node.height) || 18} viewBox={original.viewBox}>{original.paths.map((path, i) => <Path key={i} d={path.d} fill={tint} fillRule={path['fill-rule'] as 'nonzero' | 'evenodd' | undefined} />)}</Svg> : <Svg width={Number(node.width) || 18} height={Number(node.height) || 18} viewBox="0 0 18 18"><Circle cx={9} cy={9} r={7} stroke={tint} fill="none" /></Svg>;
    return action ? <Pressable {...accessibility} onPress={action} style={[dimensions(node, parent), override, binding?.style]} hitSlop={8}>{content}</Pressable> : <View pointerEvents="none" style={[dimensions(node, parent), override, binding?.style]}>{content}</View>;
  }
  content = <ActionOwner.Provider value={insideAction || Boolean(action)}>
    {node.effect?.type === 'background_blur' ? Platform.OS === 'web'
      ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, radiusStyle(node.cornerRadius), { backdropFilter: `blur(${node.effect.radius / 2}px)` } as ViewStyle]} />
      : <BlurView pointerEvents="none" tint="dark" intensity={node.effect.radius * 2.5} style={[StyleSheet.absoluteFill, radiusStyle(node.cornerRadius)]} /> : null}
    <Background node={node} />
    {binding && 'children' in binding ? binding.children : node.children?.map((child, i) => <NativeNode key={`${child.id}-${i}`} node={child} ancestors={[...ancestors, node]} />)}
  </ActionOwner.Provider>;
  return action ? <MotionPressable testID={`pen-${node.id}`} {...accessibility} onPress={action} style={({ pressed }) => [style, pressed && { opacity: 0.75 }]}>{content}</MotionPressable> : <View testID={`pen-${node.id}`} pointerEvents={binding?.pointerEvents} style={style}>{content}</View>;
}

export function PenScreen({ screenId, bind, bottomInset = 0, extra }: { screenId: string; bind: BindNode; bottomInset?: number; extra?: ReactNode }) {
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReducedMotion).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => subscription.remove();
  }, []);
  const screen = screens[screenId];
  const children = screen.children ?? [];
  const hasTabs = children.some(child => child.name === 'Tab Bar Wrapper');
  return <ReducedMotion.Provider value={reducedMotion}><Bindings.Provider value={bind}>
    <View testID="pen-screen" style={{ flex: 1, backgroundColor: '#000000', width: '100%', ...(['eLIx7', 'AjkkL'].includes(screenId) ? { justifyContent: 'space-between' as const } : {}) }}>
      {children.map(child => {
        if (child.name === 'Status Bar') return Platform.OS === 'web' ? <NativeNode key={child.id} node={child} ancestors={[screen]} /> : null;
        if (child.name === 'Bottom safe-area reservation') return <View key={child.id} style={{ height: hasTabs ? 100 + Math.max(0, bottomInset - 16) : 0 }} />;
        if (child.name === 'Tab Bar Wrapper') return <NativeNode key={child.id} node={child} ancestors={[screen]} style={{ top: undefined, bottom: -3, width: Platform.OS === 'web' ? 390 : '100%', paddingBottom: Math.max(16, bottomInset) }} />;
        if (child.name === 'Body') {
          const bodyStyle = nodeStyle(child, screen);
          return <ScrollView key={child.id} style={{ flex: 1 }} contentContainerStyle={[bodyStyle, { flexBasis: 'auto', minHeight: '100%', height: undefined }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {child.children?.map(n => <NativeNode key={n.id} node={n} ancestors={[screen, child]} />)}
            {extra}
          </ScrollView>;
        }
        return <NativeNode key={child.id} node={child} ancestors={[screen]} />;
      })}
    </View>
  </Bindings.Provider></ReducedMotion.Provider>;
}
