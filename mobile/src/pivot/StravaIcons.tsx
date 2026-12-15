import React from 'react';
import Svg, { Circle, Line, Path, Polygon } from 'react-native-svg';

type IconProps = {
  size?: number;
  color?: string;
  strokeWidth?: number;
  filled?: boolean;
};

/** Strava-style side-profile running shoe */
export function StravaShoeIcon({
  size = 18,
  color = '#111111',
  strokeWidth = 1.9,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3.5 16.5H19.5C20.6 16.5 21.5 15.7 21.5 14.6C21.5 13.7 20.9 13 20 12.7L15.4 11.2L12.6 6.8C12.2 6.2 11.4 6.1 10.9 6.6C10.1 7.4 9.1 7.9 8 7.9C6.9 7.9 6.1 7.5 5.4 6.9C4.9 6.5 4.2 6.8 4 7.4L2.7 12.2C2.3 13.8 2.5 16.5 3.5 16.5Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Line
        x1="3"
        y1="19"
        x2="21"
        y2="19"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      <Line
        x1="12.2"
        y1="9.6"
        x2="13.8"
        y2="8.8"
        stroke={color}
        strokeWidth={strokeWidth * 0.9}
        strokeLinecap="round"
      />
      <Line
        x1="13.5"
        y1="11.5"
        x2="15.1"
        y2="10.7"
        stroke={color}
        strokeWidth={strokeWidth * 0.9}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** Strava-style Saved / Bookmark ribbon */
export function StravaBookmarkIcon({
  size = 16,
  color = '#111111',
  strokeWidth = 2,
  filled = false,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6 4.5C6 3.67 6.67 3 7.5 3H16.5C17.33 3 18 3.67 18 4.5V20.5L12 16.5L6 20.5V4.5Z"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Strava-style stacked map layers icon */
export function StravaLayersIcon({
  size = 20,
  color = '#111111',
  strokeWidth = 1.9,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Polygon
        points="12 3 21 8.2 12 13.4 3 8.2 12 3"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M3 13.6L12 18.8L21 13.6"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Strava-style target crosshair locate icon */
export function StravaLocateIcon({
  size = 20,
  color = '#111111',
  strokeWidth = 1.9,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="6.5" stroke={color} strokeWidth={strokeWidth} />
      <Circle cx="12" cy="12" r="2.2" fill={color} />
      <Line x1="12" y1="2.5" x2="12" y2="5.5" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
      <Line x1="12" y1="18.5" x2="12" y2="21.5" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
      <Line x1="2.5" y1="12" x2="5.5" y2="12" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
      <Line x1="18.5" y1="12" x2="21.5" y2="12" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

/** Strava-style Home house icon (outline inactive, filled active with doorway cutout) */
export function StravaHomeIcon({
  size = 20,
  color = '#111111',
  strokeWidth = 2,
  filled = false,
}: IconProps) {
  if (filled) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12 3.2L3.5 10.2C3.18 10.46 3 10.85 3 11.26V19.5C3 20.33 3.67 21 4.5 21H9.5V15.2C9.5 14.65 9.95 14.2 10.5 14.2H13.5C14.05 14.2 14.5 14.65 14.5 15.2V21H19.5C20.33 21 21 20.33 21 19.5V11.26C21 10.85 20.82 10.46 20.5 10.2L12 3.2Z"
          fill={color}
        />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 10.8L12 4.2L20 10.8V19.2C20 19.86 19.46 20.4 18.8 20.4H14.5V14.8C14.5 14.36 14.14 14 13.7 14H10.3C9.86 14 9.5 14.36 9.5 14.8V20.4H5.2C4.54 20.4 4 19.86 4 19.2V10.8Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Strava-style Maps folded map + pin icon */
export function StravaMapsIcon({
  size = 20,
  color = '#111111',
  strokeWidth = 1.9,
  filled = false,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3.5 18.8L8.5 16.8L15.5 19.2L20.5 17.2V8.2L17.4 9.4"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M3.5 18.8V9.2L8.5 7.2L10.2 7.8"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M14.5 14C14.5 14 18.2 10.6 18.2 7.6C18.2 5.56 16.54 3.9 14.5 3.9C12.46 3.9 10.8 5.56 10.8 7.6C10.8 10.6 14.5 14 14.5 14Z"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx="14.5" cy="7.6" r="1.4" fill={filled ? '#FFFFFF' : color} />
    </Svg>
  );
}

/** Strava-style Activity / Stats clipboard-bars icon (replaces generic EKG) */
export function StravaActivityIcon({
  size = 20,
  color = '#111111',
  strokeWidth = 1.9,
  filled = false,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6.5 4.5H17.5C18.6 4.5 19.5 5.4 19.5 6.5V18.5C19.5 19.6 18.6 20.5 17.5 20.5H6.5C5.4 20.5 4.5 19.6 4.5 18.5V6.5C4.5 5.4 5.4 4.5 6.5 4.5Z"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Line
        x1="8.8"
        y1="16.5"
        x2="8.8"
        y2="13"
        stroke={filled ? '#FFFFFF' : color}
        strokeWidth={strokeWidth + 0.2}
        strokeLinecap="round"
      />
      <Line
        x1="12"
        y1="16.5"
        x2="12"
        y2="9.2"
        stroke={filled ? '#FFFFFF' : color}
        strokeWidth={strokeWidth + 0.2}
        strokeLinecap="round"
      />
      <Line
        x1="15.2"
        y1="16.5"
        x2="15.2"
        y2="11.4"
        stroke={filled ? '#FFFFFF' : color}
        strokeWidth={strokeWidth + 0.2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** Strava-style Athlete Profile icon */
export function StravaProfileIcon({
  size = 20,
  color = '#111111',
  strokeWidth = 1.9,
  filled = false,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx="12"
        cy="8"
        r="3.8"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Path
        d="M5 19.8C5.6 16.4 8.5 14.2 12 14.2C15.5 14.2 18.4 16.4 19 19.8"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Strava-style Record concentric circle-dot icon */
export function StravaRecordIcon({
  size = 24,
  color = '#111111',
  strokeWidth = 2.3,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="9.2" stroke={color} strokeWidth={strokeWidth} />
      <Circle cx="12" cy="12" r="4.8" fill={color} />
    </Svg>
  );
}
