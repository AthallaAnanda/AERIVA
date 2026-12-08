import { useEffect, useRef, useState } from 'react';
import type { ComponentRef, ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { ViewStyle } from 'react-native';

type Props = {
  label: string;
  testID?: string;
  backdropID?: string;
  scrim?: string;
  centered?: boolean;
  bottomInset?: number;
  active?: boolean;
  surface?: ViewStyle;
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  gap?: number;
  onDismiss: () => void;
};

const stops = 'button, a[href], input:not([type="hidden"]), textarea, select, [tabindex="0"]';

export function PanelLayer({
  label, testID, backdropID, scrim = '#00000099', centered = false, bottomInset = 0,
  active = true, surface, header, footer, children, gap = 12, onDismiss,
}: Props) {
  const frame = useRef<ComponentRef<typeof View>>(null);
  const dialog = useRef<ComponentRef<typeof View>>(null);
  const dismiss = useRef(onDismiss);
  const [keyboardInset, setKeyboardInset] = useState(0);
  useEffect(() => { dismiss.current = onDismiss; }, [onDismiss]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !active) return;
    const element = dialog.current as unknown as HTMLElement;
    const container = frame.current as unknown as HTMLElement;
    const previous = document.activeElement;
    element.focus({ preventScroll: true });

    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        dismiss.current();
      }
      if (event.key !== 'Tab') return;
      const items = Array.from(element.querySelectorAll<HTMLElement>(stops))
        .filter(item => item.tabIndex >= 0 && !item.matches(':disabled, [aria-disabled="true"]') && item.getClientRects().length);
      const first = items[0], last = items.at(-1);
      const focused = document.activeElement;
      if (!first || !element.contains(focused) || focused === element || (event.shiftKey ? focused === first : focused === last)) {
        event.preventDefault();
        (event.shiftKey ? last ?? element : first ?? element).focus();
      }
    };
    const viewport = window.visualViewport;
    const resize = () => {
      const bounds = container.getBoundingClientRect();
      const hidden = bounds.bottom - ((viewport?.height ?? window.innerHeight) + (viewport?.offsetTop ?? 0));
      setKeyboardInset((viewport?.scale ?? 1) === 1 ? Math.max(0, Math.round(hidden)) : 0);
    };
    document.addEventListener('keydown', keydown, true);
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', resize);
    resize();
    return () => {
      document.removeEventListener('keydown', keydown, true);
      viewport?.removeEventListener('resize', resize);
      viewport?.removeEventListener('scroll', resize);
      requestAnimationFrame(() => {
        if (document.activeElement === document.body && previous instanceof HTMLElement && previous.getClientRects().length) {
          previous.focus({ preventScroll: true });
        }
      });
    };
  }, [active]);

  return <View ref={frame} style={StyleSheet.absoluteFill}>
    <Pressable testID={backdropID} accessibilityElementsHidden importantForAccessibility="no"
      aria-hidden focusable={false} onPress={onDismiss} style={[StyleSheet.absoluteFill, { backgroundColor: scrim }]} />
    <View pointerEvents="box-none" style={[
      StyleSheet.absoluteFill, { bottom: keyboardInset, paddingTop: centered ? 16 : 12, paddingBottom: centered ? 16 : 0,
        paddingHorizontal: centered ? 20 : 0, alignItems: 'center', justifyContent: centered ? 'center' : 'flex-end' },
    ]}>
      <View ref={dialog} testID={testID} role="dialog" aria-modal accessibilityLabel={label} accessibilityViewIsModal tabIndex={-1}
        style={[styles.surface, centered ? styles.centered : styles.sheet, surface, {
          width: '100%', maxWidth: centered ? 326 : 520, maxHeight: '100%',
          ...(bottomInset && !centered ? { paddingBottom: Math.max(Number(surface?.paddingBottom ?? 0), bottomInset + 12) } : {}),
        }]}>
        {header}
        <ScrollView style={styles.scroll} contentContainerStyle={{ gap }} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
          {children}
        </ScrollView>
        {footer}
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  surface: { flexDirection: 'column', justifyContent: 'flex-start', alignItems: 'stretch', flexShrink: 1,
    overflow: 'hidden', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24, gap: 12, backgroundColor: '#24262B' },
  centered: { borderRadius: 20, paddingTop: 20 },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  scroll: { flexGrow: 0, flexShrink: 1, minHeight: 0, alignSelf: 'stretch' },
});
