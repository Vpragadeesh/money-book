import * as Haptics from 'expo-haptics';
import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';

import {
  buildDonutArcs,
  hitTestDonutArc,
  type DonutSliceArc,
  type DonutSliceInput,
} from '../lib/donutGeometry';
import { useBrutalTheme } from '../theme/ThemeContext';
import { BORDER_WIDTH, FONT_FAMILY, FONT_SIZE, SPACING } from '../theme/tokens';
import { MoneyText } from './MoneyText';

export interface BrutalDonutChartProps {
  slices: DonutSliceInput[];
  selectedId: string | null;
  onSelectSlice: (id: string | null) => void;
  centerTitle: string;
  centerCents: number;
  centerSubtitle?: string;
  size?: number;
  testID?: string;
}

function HalfWedge({
  startDeg,
  sweepDeg,
  radius,
  color,
  borderColor,
}: {
  startDeg: number;
  sweepDeg: number;
  radius: number;
  color: string;
  borderColor: string;
}) {
  const diameter = radius * 2;
  return (
    <View
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: diameter,
        height: diameter,
        transform: [{ rotate: `${startDeg}deg` }],
      }}
    >
      <View
        style={{
          position: 'absolute',
          left: radius,
          top: 0,
          width: radius,
          height: diameter,
          overflow: 'hidden',
        }}
      >
        <View
          style={{
            position: 'absolute',
            left: -radius,
            top: 0,
            width: diameter,
            height: diameter,
            transform: [{ rotate: `${sweepDeg}deg` }],
          }}
        >
          <View
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: radius,
              height: diameter,
              borderTopLeftRadius: radius,
              borderBottomLeftRadius: radius,
              backgroundColor: color,
              borderLeftWidth: BORDER_WIDTH,
              borderTopWidth: BORDER_WIDTH,
              borderBottomWidth: BORDER_WIDTH,
              borderColor,
            }}
          />
        </View>
      </View>
    </View>
  );
}

function RadialDivider({
  angleDeg,
  radius,
  innerRadius,
  color,
}: {
  angleDeg: number;
  radius: number;
  innerRadius: number;
  color: string;
}) {
  const diameter = radius * 2;
  const spokeHeight = radius - innerRadius;
  return (
    <View
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: diameter,
        height: diameter,
        transform: [{ rotate: `${angleDeg}deg` }],
      }}
    >
      <View
        style={{
          position: 'absolute',
          left: radius - BORDER_WIDTH / 2,
          top: 0,
          width: BORDER_WIDTH,
          height: spokeHeight,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

function SliceView({
  arc,
  radius,
  innerRadius,
  popOut,
  showDividers,
  borderColor,
}: {
  arc: DonutSliceArc;
  radius: number;
  innerRadius: number;
  popOut: boolean;
  showDividers: boolean;
  borderColor: string;
}) {
  const diameter = radius * 2;
  const midRad = (arc.midDeg * Math.PI) / 180;
  const shift = popOut ? 8 : 0;
  const tx = shift * Math.sin(midRad);
  const ty = -shift * Math.cos(midRad);

  const firstSweep = Math.min(180, arc.sweepDeg);
  const secondSweep = arc.sweepDeg > 180 ? arc.sweepDeg - 180 : 0;

  return (
    <View
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: diameter,
        height: diameter,
        transform: [{ translateX: tx }, { translateY: ty }],
      }}
    >
      <HalfWedge
        startDeg={arc.startDeg}
        sweepDeg={firstSweep}
        radius={radius}
        color={arc.color}
        borderColor={borderColor}
      />
      {secondSweep > 0 ? (
        <HalfWedge
          startDeg={arc.startDeg + 180}
          sweepDeg={secondSweep}
          radius={radius}
          color={arc.color}
          borderColor={borderColor}
        />
      ) : null}
      {showDividers ? (
        <RadialDivider
          angleDeg={arc.startDeg}
          radius={radius}
          innerRadius={innerRadius}
          color={borderColor}
        />
      ) : null}
      {popOut && showDividers ? (
        <RadialDivider
          angleDeg={arc.startDeg + arc.sweepDeg}
          radius={radius}
          innerRadius={innerRadius}
          color={borderColor}
        />
      ) : null}
    </View>
  );
}

/**
 * Touch-interactive Neo-Brutalist Donut Chart (Phase 4 §3):
 * solid fills, 3dp ink borders, radial slice dividers, polar hit-testing,
 * pop-out highlight + haptic tick, and centered tabular readout.
 */
export function BrutalDonutChart({
  slices,
  selectedId,
  onSelectSlice,
  centerTitle,
  centerCents,
  centerSubtitle,
  size = 240,
  testID,
}: BrutalDonutChartProps) {
  const { colors } = useBrutalTheme();
  const arcs = useMemo(() => buildDonutArcs(slices), [slices]);

  const padding = 12;
  const radius = Math.floor((size - padding * 2) / 2);
  const innerRadius = Math.round(radius * 0.56);
  const center = size / 2;

  const handlePress = (x: number, y: number) => {
    const hitIndex = hitTestDonutArc(x, y, center, innerRadius, radius + 10, arcs);
    if (hitIndex === -1) {
      if (selectedId !== null) {
        onSelectSlice(null);
      }
      return;
    }
    const tapped = arcs[hitIndex];
    Haptics.selectionAsync().catch(() => undefined);
    onSelectSlice(tapped.id === selectedId ? null : tapped.id);
  };

  return (
    <Pressable
      testID={testID}
      accessibilityRole="imagebutton"
      accessibilityLabel={`${centerTitle} donut chart`}
      onPress={(event) => handlePress(event.nativeEvent.locationX, event.nativeEvent.locationY)}
      style={{
        width: size,
        height: size,
        alignSelf: 'center',
      }}
    >
      {/* pointerEvents="none" keeps native locationX/locationY relative to outer Pressable */}
      <View pointerEvents="none" style={{ width: size, height: size }}>
        {/* Hard offset shadow ring */}
        <View
          style={{
            position: 'absolute',
            left: padding + 4,
            top: padding + 4,
            width: radius * 2,
            height: radius * 2,
            borderRadius: radius,
            backgroundColor: colors.inkPrimary,
          }}
        />

        {/* Slices */}
        <View
          style={{
            position: 'absolute',
            left: padding,
            top: padding,
            width: radius * 2,
            height: radius * 2,
          }}
        >
          {arcs.map((arc) => (
            <SliceView
              key={arc.id}
              arc={arc}
              radius={radius}
              innerRadius={innerRadius}
              popOut={arc.id === selectedId}
              showDividers={arcs.length > 1}
              borderColor={colors.inkPrimary}
            />
          ))}
        </View>

        {/* Center Donut Cutout & Readout */}
        <View
          style={{
            position: 'absolute',
            left: center - innerRadius,
            top: center - innerRadius,
            width: innerRadius * 2,
            height: innerRadius * 2,
            borderRadius: innerRadius,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            backgroundColor: colors.bgSurface,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: SPACING.xs,
          }}
        >
          <Text
            numberOfLines={1}
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: 11,
              color: colors.inkPrimary,
              textAlign: 'center',
            }}
          >
            {centerTitle.toUpperCase()}
          </Text>
          <MoneyText
            cents={centerCents}
            style={{ fontSize: FONT_SIZE.bodyLarge, textAlign: 'center' }}
          />
          {centerSubtitle ? (
            <Text
              numberOfLines={1}
              style={{
                fontFamily: FONT_FAMILY.monoBold,
                fontSize: 10,
                color: colors.inkPrimary,
                textAlign: 'center',
              }}
            >
              {centerSubtitle}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
