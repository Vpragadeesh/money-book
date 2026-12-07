import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { BrutalBottomSheet, BrutalButton } from '../../components';
import {
  daysInMonth,
  formatDateKey,
  formatMonthKey,
  parseDateKey,
  shiftMonthKey,
  todayDateKey,
} from '../../lib/periods';
import { useBrutalTheme } from '../../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../../theme/tokens';

export interface DateTimePickerSheetProps {
  visible: boolean;
  onClose: () => void;
  initialDateKey: string;
  initialTimeHM: string;
  onConfirm: (dateKey: string, timeHM: string) => void;
}

const WEEKDAY_HEADERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function buildMonthGrid(monthKey: string): (string | null)[] {
  const [year, month] = monthKey.split('-').map(Number);
  const firstWeekday = new Date(year, month - 1, 1).getDay();
  const totalDays = daysInMonth(year, month);
  const cells: (string | null)[] = [];
  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push(null);
  }
  for (let d = 1; d <= totalDays; d += 1) {
    cells.push(formatDateKey(year, month, d));
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

function DateTimePickerBody({
  onClose,
  initialDateKey,
  initialTimeHM,
  onConfirm,
}: Omit<DateTimePickerSheetProps, 'visible'>) {
  const { colors } = useBrutalTheme();
  const parsed = parseDateKey(initialDateKey);
  const [viewMonthKey, setViewMonthKey] = useState(formatMonthKey(parsed.year, parsed.month));
  const [selectedDateKey, setSelectedDateKey] = useState(initialDateKey);

  const [initH, initM] = initialTimeHM.split(':').map(Number);
  const [hours, setHours] = useState(Number.isFinite(initH) ? initH : 12);
  const [minutes, setMinutes] = useState(Number.isFinite(initM) ? initM : 0);

  const cells = buildMonthGrid(viewMonthKey);
  const rows: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    rows.push(cells.slice(i, i + 7));
  }

  const selectToday = () => {
    const t = todayDateKey();
    const p = parseDateKey(t);
    setSelectedDateKey(t);
    setViewMonthKey(formatMonthKey(p.year, p.month));
  };

  const selectYesterday = () => {
    const dt = new Date();
    dt.setDate(dt.getDate() - 1);
    const y = formatDateKey(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
    setSelectedDateKey(y);
    setViewMonthKey(formatMonthKey(dt.getFullYear(), dt.getMonth() + 1));
  };

  const timeString = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;

  return (
    <ScrollView
      style={{ maxHeight: 540 }}
      contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.sm }}
    >
      {/* Quick Date Chips */}
      <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
        <View style={{ flex: 1 }}>
          <BrutalButton label="TODAY" variant="neutral" onPress={selectToday} />
        </View>
        <View style={{ flex: 1 }}>
          <BrutalButton label="YESTERDAY" variant="neutral" onPress={selectYesterday} />
        </View>
      </View>

      {/* Month Switcher */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Pressable
          onPress={() => setViewMonthKey((m) => shiftMonthKey(m, -1))}
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          style={{
            minWidth: MIN_TOUCH_TARGET,
            minHeight: MIN_TOUCH_TARGET,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.md,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.bgCanvas,
          }}
        >
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.body,
              color: colors.inkPrimary,
            }}
          >
            ‹
          </Text>
        </Pressable>

        <Text
          style={{
            fontFamily: FONT_FAMILY.monoBold,
            fontSize: FONT_SIZE.bodyLarge,
            color: colors.inkPrimary,
          }}
        >
          {viewMonthKey}
        </Text>

        <Pressable
          onPress={() => setViewMonthKey((m) => shiftMonthKey(m, 1))}
          accessibilityRole="button"
          accessibilityLabel="Next month"
          style={{
            minWidth: MIN_TOUCH_TARGET,
            minHeight: MIN_TOUCH_TARGET,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.md,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.bgCanvas,
          }}
        >
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.body,
              color: colors.inkPrimary,
            }}
          >
            ›
          </Text>
        </Pressable>
      </View>

      {/* 7-column day grid */}
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row' }}>
          {WEEKDAY_HEADERS.map((label, idx) => (
            <Text
              key={idx}
              style={{
                flex: 1,
                textAlign: 'center',
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              {label}
            </Text>
          ))}
        </View>
        {rows.map((week, rowIdx) => (
          <View key={rowIdx} style={{ flexDirection: 'row', gap: 4 }}>
            {week.map((dateKey, colIdx) => {
              if (!dateKey) {
                return <View key={colIdx} style={{ flex: 1, minHeight: MIN_TOUCH_TARGET }} />;
              }
              const selected = dateKey === selectedDateKey;
              const dayNum = Number(dateKey.slice(8, 10));
              return (
                <Pressable
                  key={dateKey}
                  onPress={() => setSelectedDateKey(dateKey)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={{
                    flex: 1,
                    minHeight: MIN_TOUCH_TARGET,
                    borderWidth: selected ? BORDER_WIDTH : 1,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.sm,
                    backgroundColor: selected ? colors.accentCta : colors.bgCanvas,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.monoBold,
                      fontSize: FONT_SIZE.caption,
                      color: selected ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    {dayNum}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      {/* Time Stepper */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: SPACING.sm,
          borderWidth: BORDER_WIDTH,
          borderColor: colors.inkPrimary,
          borderRadius: RADIUS.md,
          backgroundColor: colors.bgCanvas,
          gap: SPACING.xs,
        }}
      >
        <Pressable
          onPress={() => setHours((h) => (h + 23) % 24)}
          accessibilityRole="button"
          accessibilityLabel="Previous hour"
          style={{
            minWidth: MIN_TOUCH_TARGET,
            minHeight: MIN_TOUCH_TARGET,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.sm,
            backgroundColor: colors.bgSurface,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontFamily: FONT_FAMILY.uiBold, color: colors.inkPrimary }}>−H</Text>
        </Pressable>

        <Pressable
          onPress={() => setHours((h) => (h + 1) % 24)}
          accessibilityRole="button"
          accessibilityLabel="Next hour"
          style={{
            minWidth: MIN_TOUCH_TARGET,
            minHeight: MIN_TOUCH_TARGET,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.sm,
            backgroundColor: colors.bgSurface,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontFamily: FONT_FAMILY.uiBold, color: colors.inkPrimary }}>+H</Text>
        </Pressable>

        <Text
          style={{
            flex: 1,
            textAlign: 'center',
            fontFamily: FONT_FAMILY.monoExtraBold,
            fontSize: FONT_SIZE.heading,
            color: colors.inkPrimary,
          }}
        >
          {timeString}
        </Text>

        <Pressable
          onPress={() => setMinutes((m) => (m + 55) % 60)}
          accessibilityRole="button"
          accessibilityLabel="Previous 5 minutes"
          style={{
            minWidth: MIN_TOUCH_TARGET,
            minHeight: MIN_TOUCH_TARGET,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.sm,
            backgroundColor: colors.bgSurface,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontFamily: FONT_FAMILY.uiBold, color: colors.inkPrimary }}>−M</Text>
        </Pressable>

        <Pressable
          onPress={() => setMinutes((m) => (m + 5) % 60)}
          accessibilityRole="button"
          accessibilityLabel="Next 5 minutes"
          style={{
            minWidth: MIN_TOUCH_TARGET,
            minHeight: MIN_TOUCH_TARGET,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.sm,
            backgroundColor: colors.bgSurface,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontFamily: FONT_FAMILY.uiBold, color: colors.inkPrimary }}>+M</Text>
        </Pressable>
      </View>

      <BrutalButton
        label={`USE ${selectedDateKey} · ${timeString}`}
        variant="primary"
        onPress={() => {
          onConfirm(selectedDateKey, timeString);
          onClose();
        }}
      />
    </ScrollView>
  );
}

export function DateTimePickerSheet({
  visible,
  onClose,
  initialDateKey,
  initialTimeHM,
  onConfirm,
}: DateTimePickerSheetProps) {
  return (
    <BrutalBottomSheet
      visible={visible}
      onClose={onClose}
      title="Date & Time"
      testID="date-time-picker-sheet"
    >
      {visible ? (
        <DateTimePickerBody
          key={`${initialDateKey}-${initialTimeHM}`}
          onClose={onClose}
          initialDateKey={initialDateKey}
          initialTimeHM={initialTimeHM}
          onConfirm={onConfirm}
        />
      ) : null}
    </BrutalBottomSheet>
  );
}
