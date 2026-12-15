import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from './PivotUI';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';
const EASE_OUT_EXPO = Easing.bezier(0.22, 1, 0.36, 1);
const EASE_OUT_CUBIC = Easing.out(Easing.cubic);

const MARK_WIDTH = 38;
const MARK_HEIGHT = 39;
const LOCKUP_GAP = 4;
const DEFAULT_WORD_WIDTH = 156;

/**
 * Concept 15 ("Editorial Split A") monogram rendered as crisp vector SVG
 * in exact AERIVA palette (#111111 + #F8DE57).
 */
export function AerivaMark({ width = MARK_WIDTH, height = MARK_HEIGHT }: { width?: number; height?: number }) {
  return (
    <Svg width={width} height={height} viewBox="234 220 556 568" fill="none" accessible={false}>
      <Path
        d="M512 224C478 224 447 244 433 275L244 708C228 744 255 784 294 784H372C401 784 427 766 438 739L572 414C588 375 581 312 554 258C544 237 529 224 512 224Z"
        fill={colors.ink}
      />
      <Path
        d="M598 466C610 439 648 439 660 466L780 708C796 743 770 784 731 784H646C618 784 592 767 581 741L534 624L598 466Z"
        fill={colors.yellow}
      />
      <Circle cx="718" cy="306" r="54" fill={colors.yellow} />
    </Svg>
  );
}

type AnimatedSplashProps = {
  /** True once fonts, local profile, and device state are ready to show the app UI. */
  ready: boolean;
  /** True once custom Inter fonts have finished loading. */
  fontLoaded: boolean;
  /** Called right after the exit transition finishes so the overlay can unmount. */
  onFinish: () => void;
};

export function AnimatedSplash({ ready, fontLoaded, onFinish }: AnimatedSplashProps) {
  const [wordWidth, setWordWidth] = useState(DEFAULT_WORD_WIDTH);
  const [sequenceDone, setSequenceDone] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);

  const markOpacity = useRef(new Animated.Value(1)).current;
  const markScale = useRef(new Animated.Value(1.28)).current;
  const reveal = useRef(new Animated.Value(0)).current;
  const wordReveal = useRef(new Animated.Value(0)).current;
  const overlayOpacity = useRef(new Animated.Value(1)).current;
  const overlayScale = useRef(new Animated.Value(1)).current;

  const startedRef = useRef(false);
  const exitedRef = useRef(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => { if (active) setReduceMotion(Boolean(enabled)); })
      .catch(() => { if (active) setReduceMotion(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (reduceMotion === null || startedRef.current) return;
    startedRef.current = true;

    if (reduceMotion) {
      markScale.setValue(1);
      reveal.setValue(1);
      Animated.sequence([
        Animated.parallel([
          Animated.timing(markOpacity, { toValue: 1, duration: 220, easing: EASE_OUT_CUBIC, useNativeDriver: USE_NATIVE_DRIVER }),
          Animated.timing(wordReveal, { toValue: 1, duration: 220, easing: EASE_OUT_CUBIC, useNativeDriver: USE_NATIVE_DRIVER }),
        ]),
        Animated.delay(320),
      ]).start(() => setSequenceDone(true));
      return;
    }

    Animated.sequence([
      // 1. Hero Concept 15 "A" mark is immediately visible (zero white flash) and settles cleanly at center
      Animated.timing(markScale, {
        toValue: 1.38,
        duration: 240,
        easing: EASE_OUT_EXPO,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      // Clear hold so the standalone Concept 15 mark registers unmistakably
      Animated.delay(320),
      // 2. Mark glides left to clear space; "ERIVA" smoothly reveals right beside it (zero overlap)
      Animated.parallel([
        Animated.timing(reveal, {
          toValue: 1,
          duration: 480,
          easing: EASE_OUT_EXPO,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(markScale, {
          toValue: 1,
          duration: 480,
          easing: EASE_OUT_EXPO,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.sequence([
          Animated.delay(170),
          Animated.timing(wordReveal, {
            toValue: 1,
            duration: 400,
            easing: EASE_OUT_EXPO,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
      ]),
      // 3. Confident hold on complete "AERIVA" wordmark before entering UI
      Animated.delay(850),
    ]).start(() => setSequenceDone(true));
  }, [reduceMotion, markOpacity, markScale, reveal, wordReveal]);

  useEffect(() => {
    if (!sequenceDone || !ready || exitedRef.current) return;
    exitedRef.current = true;
    setExiting(true);

    if (reduceMotion) {
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 200,
        easing: EASE_OUT_CUBIC,
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start(() => onFinish());
      return;
    }

    // 4. Shorter, subtle exit straight into the live app UI
    Animated.parallel([
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 260,
        easing: EASE_OUT_CUBIC,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(overlayScale, {
        toValue: 1.02,
        duration: 260,
        easing: EASE_OUT_CUBIC,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]).start(() => onFinish());
  }, [sequenceDone, ready, reduceMotion, overlayOpacity, overlayScale, onFinish]);

  useEffect(() => {
    if (!ready) return;
    // The splash must release the ready app even if a platform drops an animation callback.
    const timeout = setTimeout(onFinish, 3000);
    return () => clearTimeout(timeout);
  }, [ready, onFinish]);

  const centerOffset = (wordWidth + LOCKUP_GAP) / 2;
  const markTranslateX = reveal.interpolate({
    inputRange: [0, 1],
    outputRange: [centerOffset, 0],
  });
  const wordTranslateX = wordReveal.interpolate({
    inputRange: [0, 1],
    outputRange: [12, 0],
  });
  const wordOpacity = wordReveal.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
  });

  return (
    <Animated.View
      accessibilityLabel="AERIVA"
      accessibilityRole="none"
      pointerEvents={exiting ? 'none' : 'auto'}
      style={[
        styles.overlay,
        {
          opacity: overlayOpacity,
          transform: [{ scale: overlayScale }],
        },
      ]}
    >
      <View style={styles.lockup}>
        <Animated.View
          style={[
            styles.markWrap,
            {
              opacity: markOpacity,
              transform: [{ translateX: markTranslateX }, { translateY: 0 }, { scale: markScale }],
            },
          ]}
        >
          <AerivaMark width={MARK_WIDTH} height={MARK_HEIGHT} />
        </Animated.View>

        <View
          style={styles.wordClip}
          onLayout={event => {
            const w = event.nativeEvent.layout.width;
            if (w > 0) setWordWidth(w);
          }}
        >
          <Animated.View
            style={{
              opacity: wordOpacity,
              transform: [{ translateX: wordTranslateX }],
            }}
          >
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[
                styles.wordmark,
                fontLoaded ? styles.wordmarkFont : null,
              ]}
            >
              ERIVA
            </Text>
          </Animated.View>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 999,
    elevation: 999,
    backgroundColor: colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockup: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markWrap: {
    width: MARK_WIDTH,
    height: MARK_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: LOCKUP_GAP,
  },
  wordClip: {
    overflow: 'hidden',
    paddingVertical: 4,
    paddingRight: 2,
  },
  wordmark: {
    fontSize: 46,
    lineHeight: 48,
    letterSpacing: 1.4,
    fontWeight: '800',
    color: colors.ink,
    includeFontPadding: false,
  },
  wordmarkFont: {
    fontFamily: 'Inter_800ExtraBold',
  },
});
