import type { ComponentRef, ReactNode } from 'react';
import { createContext, Fragment, useContext, useEffect, useRef } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputProps, TextStyle, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import tokens from './tokens.json';
import screenData from './screens.json';
import { penAssets } from './assets';
import iconData from './icons.json';
import { PanelLayer } from './PanelLayer';
import { AreaMap } from './AreaMap';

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
  onPress?: () => void; content?: string; hidden?: boolean; disabled?: boolean; style?: ViewStyle & TextStyle;
  input?: TextInputProps; label?: string; selected?: boolean; children?: ReactNode; overlay?: ReactNode;
};
export type BindNode = (node: PenNode, ancestors: PenNode[]) => NodeBinding | undefined;
const Bindings = createContext<BindNode>(() => undefined);
const ActionOwner = createContext(false);
export const screens = screenData as unknown as Record<string, PenNode>;
const panelFrames: Record<string, { panel: string; scrim: string; group?: string; background?: string; centered?: boolean }> = {
  CMm5S: { panel: 'ZNt2N', scrim: 'P7mL55', background: 'ZIcqB' },
  xXRNA: { panel: 'HnSn9', scrim: 'PbpP4', background: 'a9an7J' },
  T7Ejq: { panel: 'SXOu0', scrim: 'XAIOV', background: 'YTN9g' },
  ua08u: { panel: 'KSMge', scrim: 'XOGqI', background: 'soQy7' },
  LFKZH: { panel: 'FumIB', scrim: 'L3SwtP', background: 'OkXlu' },
  MtzwC: { panel: 'SqdEw', scrim: 'BDvXo', background: 'bElk0' },
  g1lxA: { panel: 'gwWsb', scrim: 'OxnML', group: 'kRbnC' },
  eps0R: { panel: 'NsIjW', scrim: 'y6XDv', group: 'bT1xM' },
  u4Bn5U: { panel: 'WSOd6', scrim: 'ang9j', group: 'yIZGg', background: 'mjPpO' },
  N7AAx: { panel: 'T5O8B', scrim: 'tCN4U', group: 'HfXdX', background: 'S6CQc7' },
  G2saI: { panel: 'uvMMD', scrim: 'v928z', group: 'VABYW', centered: true },
  LcYdB: { panel: 'r17KnW', scrim: 'oKNEG', centered: true },
};
const areaFrames = new Set(['eLIx7', 'AjkkL', 'hXlRH']);
export const hasPenPanel = (id: string) => Object.hasOwn(panelFrames, id);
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
    ...(parent?.layout !== 'vertical' && parent?.layout !== 'none' && node.layoutPosition !== 'absolute'
      ? { flexShrink: 1, maxWidth: '100%' } : {}),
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
  const accessibility = { accessibilityRole: action ? 'button' as const : undefined,
    accessibilityLabel: binding?.label ?? (action ? nodeText(node) || node.name : undefined),
    accessibilityState: binding?.selected === undefined ? undefined : { selected: binding.selected },
    'aria-pressed': Platform.OS === 'web' && action ? binding?.selected : undefined };
  if (node.type === 'text') {
    const style = [textStyle(node, parent), override, binding?.style];
    if (binding?.input) return <TextInput testID={`pen-${node.id}`} {...binding.input} accessibilityLabel={binding.label ?? binding.input.accessibilityLabel ?? node.name} placeholderTextColor={token('$av-text-2')}
      style={[style, { padding: 0, minWidth: 0, flexGrow: 1 }, binding.input.textAlign && { textAlign: binding.input.textAlign }]} />;
    return <Text testID={`pen-${node.id}`} {...accessibility} onPress={action} style={style}>{binding?.content ?? node.content}</Text>;
  }
  const style = [nodeStyle(node, parent),
    node.name === 'Sheet heading and close' && { height: undefined, minHeight: 48 }, override, binding?.style];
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
    {binding?.overlay}
  </ActionOwner.Provider>;
  return action ? <Pressable testID={`pen-${node.id}`} {...accessibility} disabled={binding?.disabled} onPress={action}
    style={({ pressed }) => [style, pressed && { opacity: 0.75 }]}>{content}</Pressable> : <View testID={`pen-${node.id}`} style={style}>{content}</View>;
}

export function PenScreen({ screenId, bind, bottomInset = 0, extra, afterSubtitle, onDismiss, notice, compactCalendar = false }: {
  screenId: string; bind: BindNode; bottomInset?: number; extra?: ReactNode; onDismiss: () => void; notice?: ReactNode; compactCalendar?: boolean;
  afterSubtitle?: ReactNode;
}) {
  const focused = useIsFocused();
  const backgroundRef = useRef<ComponentRef<typeof View>>(null);
  const screen = screens[screenId];
  const children = screen.children ?? [];
  const frame = panelFrames[screenId];
  const panelParent = children.find(child => child.id === frame?.group) ?? screen;
  const panel = panelParent.children?.find(child => child.id === frame?.panel);
  const scrim = panelParent.children?.find(child => child.id === frame?.scrim);
  const embedded = panelParent.children?.find(child => child.id === frame?.background);
  const backdrop = embedded ? [
    ...(panelParent === screen ? [] : children.filter(child => child !== panelParent)),
    ...(embedded.children ?? []),
  ] : children.filter(child => child !== panelParent && child !== panel && child !== scrim);
  const renderBody = (nodes: PenNode[]) => {
    const hasTabs = nodes.some(child => child.name === 'Tab Bar Wrapper');
    return nodes.map(child => {
      const ancestors = embedded?.children?.includes(child) ? [screen, embedded] : [screen];
      if (child.name?.toLowerCase() === 'status bar') return Platform.OS === 'web' ? <NativeNode key={child.id} node={child} ancestors={ancestors} /> : null;
      if (child.name === 'Bottom safe-area reservation') return <View key={child.id} style={{ height: hasTabs ? 100 + Math.max(0, bottomInset - 16) : bottomInset }} />;
      // The Pen y-coordinate is tied to the artboard height, not the viewport.
      if (child.name === 'Tab Bar Wrapper') return <NativeNode key={child.id}
        node={{ ...child, layoutPosition: undefined }} ancestors={ancestors}
        style={{ position: 'absolute', left: 0, right: 0, bottom: -3, paddingHorizontal: 8, paddingBottom: Math.max(16, bottomInset) }} />;
      if (child.name === 'Foot' && notice) return <View key={child.id} style={{ gap: 8 }}>
        <View style={{ marginHorizontal: 16 }}>{notice}</View>
        <NativeNode node={child} ancestors={ancestors} />
      </View>;
      if (child.name === 'Body' && child.type === 'frame') {
        const bodyStyle = nodeStyle(child, embedded ?? screen);
        return <ScrollView key={child.id} style={{ flex: 1 }} contentContainerStyle={[bodyStyle, { flexBasis: 'auto', minHeight: '100%', height: undefined }]}
          keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {child.children?.map(n => <Fragment key={n.id}>
            <NativeNode node={n} ancestors={[...ancestors, child]} />
            {n.name === 'Disc Sub' && afterSubtitle}
          </Fragment>)}
          {extra}
        </ScrollView>;
      }
      return <NativeNode key={child.id} node={child} ancestors={ancestors} />;
    });
  };
  const ancestors = panelParent === screen ? [screen] : [screen, panelParent];
  const panelKids = panel?.children?.filter(child => child.enabled !== false) ?? [];
  const header = panelKids.find(child => child.name?.startsWith('Dialog header'));
  const title = header && descendants(header).find(child => child.name === 'Nav Title')?.content;
  const style = panel && nodeStyle(panel, panelParent);
  const parts = areaFrames.has(screenId) ? children.filter(child => child.layoutPosition === 'absolute') : [];
  useEffect(() => {
    if (Platform.OS !== 'web' || !panel || !backgroundRef.current) return;
    const background = backgroundRef.current as unknown as HTMLElement;
    background.inert = true;
    return () => { background.inert = false; };
  }, [panel]);

  return <Bindings.Provider value={bind}>
    <View testID="pen-screen" style={{ flex: 1, backgroundColor: '#000000', width: '100%' }}>
      {panel && style ? <>
        <View ref={backgroundRef} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          pointerEvents="none" style={StyleSheet.absoluteFill}>{renderBody(backdrop)}</View>
        <PanelLayer label={title || (panelKids[0] && nodeText(panelKids[0])) || panel.name || 'Dialog'} testID={`pen-${panel.id}`}
          backdropID={scrim && `pen-${scrim.id}`} scrim={typeof scrim?.fill === 'string' ? token(scrim.fill) : undefined}
          active={focused} centered={frame.centered} bottomInset={bottomInset} onDismiss={onDismiss}
          gap={Number(style.gap ?? 12)} surface={{
            paddingLeft: style.paddingLeft ?? style.padding, paddingRight: style.paddingRight ?? style.padding,
            paddingTop: compactCalendar ? 8 : style.paddingTop ?? style.padding,
            paddingBottom: compactCalendar ? 12 : style.paddingBottom ?? style.padding,
            gap: style.gap, backgroundColor: style.backgroundColor,
            ...(Platform.OS === 'web' && panel.effect?.type === 'background_blur'
              ? { backdropFilter: `blur(${panel.effect.radius / 2}px)` } as ViewStyle : {}),
          }}
          header={header && <NativeNode node={header} ancestors={[...ancestors, panel]} />}
          footer={notice}>
          {panelKids.filter(child => child !== header).map(child => <NativeNode key={child.id} node={child}
            ancestors={[...ancestors, panel]} style={child.height === 'fill_container' ? { flexGrow: 0, flexBasis: 'auto' } : undefined} />)}
        </PanelLayer>
      </> : parts.length ? <AreaMap bottomInset={bottomInset}
        map={parts.filter((child, index) => index === 0 || child.type === 'ellipse').map(child => <NativeNode
          key={child.id} node={child} ancestors={[screen]}
          style={child.type === 'ellipse' ? { top: '50%', left: '50%', marginLeft: -(Number(child.width) || 0) / 2, marginTop: -(Number(child.height) || 0) / 2 }
            : { width: '100%', height: '100%' }} />)}
        overlay={renderBody(parts.filter((child, index) => index > 0 && child.type !== 'ellipse'))}
        header={renderBody(children.filter(child => !parts.includes(child)).slice(0, 1))}
        footer={renderBody(children.filter(child => !parts.includes(child)).slice(1))}
      /> : renderBody(children)}
    </View>
  </Bindings.Provider>;
}
