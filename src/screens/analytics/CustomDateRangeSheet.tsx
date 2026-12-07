import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { BrutalBottomSheet, BrutalButton } from '../../components';
import {
  daysInMonth,
  formatDateKey,
  formatMonthKey,
  parseDateKey,
  shiftDateKey,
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

export interface CustomDateRangeSheetProps {
  visible: boolean;
  onClose: () => void;
  initialStartDate: string;
  initialEndDate: string;
  onConfirm: (startDate: string, endDate: string) => void;
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function buildMonthGrid(monthKey: string): (string | null)[] {
  const [year, month] = monthKey.split('-').map(Number);
  const firstWeekday = new Date(year, month - 1, 1).getDay();
  const totalDays = daysInMonth(year, month);
  const cells: (string | null)[] = Array.from({ length: firstWeekday }, () => null);
  for (let d = 1; d <= totalDays; d += 1) {
    cells.push(formatDateKey(year, month, d));
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

function CustomDateRangeBody({
  onClose,
  initialStartDate,
  initialEndDate,
  onConfirm,
}: Omit<CustomDateRangeSheetProps, 'visible'>) {
  const { colors } = useBrutalTheme();
  const parsedEnd = parseDateKey(initialEndDate);
  const [viewMonthKey, setViewMonthKey] = useState(
    formatMonthKey(parsedEnd.year, parsedEnd.month),
  );
  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
  const [activeField, setActiveField] = useState<'start' | 'end'>('start');

  const cells = buildMonthGrid(viewMonthKey);
  const rows: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    rows.push(cells.slice(i, i + 7));
  }

  const handleDayPress = (dateKey: string) => {
    if (activeField === 'start') {
      setStartDate(dateKey);
      if (dateKey > endDate) {
        setEndDate(dateKey);
      }
      setActiveField('end');
    } else {
      if (dateKey < startDate) {
        setEndDate(startDate);
        setStartDate(dateKey);
      } else {
        setEndDate(dateKey);
      }
      setActiveField('start');
    }
  };

  const applyPreset = (daysBack: number) => {
    const today = todayDateKey();
    const start = shiftDateKey(today, -daysBack);
    setStartDate(start);
    setEndDate(today);
    const p = parseDateKey(today);
    setViewMonthKey(formatMonthKey(p.year, p.month));
  };

  return (
    <ScrollView
      style={{ maxHeight: 540 }}
      contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.sm }}
    >
      {/* Presets */}
      <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
        <View style={{ flex: 1 }}>
          <BrutalButton label="7 DAYS" variant="neutral" onPress={() => applyPreset(6)} />
        </View>
        <View style={{ flex: 1 }}>
          <BrutalButton label="30 DAYS" variant="neutral" onPress={() => applyPreset(29)} />
        </View>
        <View style={{ flex: 1 }}>
          <BrutalButton label="90 DAYS" variant="neutral" onPress={() => applyPreset(89)} />
        </View>
      </View>

      {/* Start / End Tabs */}
      <View style={{ flexDirection: 'row', gap: SPACING.xs }}>
        {(['start', 'end'] as const).map((field) => {
          const active = activeField === field;
          return (
            <Pressable
              key={field}
              onPress={() => setActiveField(field)}
              style={{
                flex: 1,
                minHeight: MIN_TOUCH_TARGET,
                padding: SPACING.xs,
                borderWidth: BORDER_WIDTH,
                borderColor: colors.inkPrimary,
                borderRadius: RADIUS.md,
                backgroundColor: active ? colors.accentCta : colors.bgCanvas,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: 10,
                  color: active ? colors.inkOnAccent : colors.inkPrimary,
                }}
              >
                {field === 'start' ? 'FROM DATE' : 'TO DATE'}
              </Text>
              <Text
                style={{
                  fontFamily: FONT_FAMILY.monoBold,
                  fontSize: FONT_SIZE.caption,
                  color: active ? colors.inkOnAccent : colors.inkPrimary,
                }}
              >
                {field === 'start' ? startDate : endDate}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Month Switcher */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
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
            backgroundColor: colors.bgCanvas,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontFamily: FONT_FAMILY.uiBold, color: colors.inkPrimary }}>‹</Text>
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
            backgroundColor: colors.bgCanvas,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontFamily: FONT_FAMILY.uiBold, color: colors.inkPrimary }}>›</Text>
        </Pressable>
      </View>

      {/* Calendar Grid */}
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row' }}>
          {WEEKDAYS.map((d, idx) => (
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
              {d}
            </Text>
          ))}
        </View>
        {rows.map((week, rIdx) => (
          <View key={rIdx} style={{ flexDirection: 'row', gap: 4 }}>
            {week.map((dateKey, cIdx) => {
              if (!dateKey) {
                return <View key={cIdx} style={{ flex: 1, minHeight: MIN_TOUCH_TARGET }} />;
              }
              const isEndpoint = dateKey === startDate || dateKey === endDate;
              const inRange = dateKey >= startDate && dateKey <= endDate;
              return (
                <Pressable
                  key={dateKey}
                  onPress={() => handleDayPress(dateKey)}
                  style={{
                    flex: 1,
                    minHeight: MIN_TOUCH_TARGET,
                    borderWidth: isEndpoint ? BORDER_WIDTH : 1,
                    borderColor: colors.inkPrimary,
                    borderRadius: RADIUS.sm,
                    backgroundColor: isEndpoint
                      ? colors.accentCta
                      : inRange
                        ? colors.accentTransfer
                        : colors.bgCanvas,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_FAMILY.monoBold,
                      fontSize: FONT_SIZE.caption,
                      color: inRange || isEndpoint ? colors.inkOnAccent : colors.inkPrimary,
                    }}
                  >
                    {Number(dateKey.slice(8, 10))}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <BrutalButton
        label={`APPLY ${startDate} → ${endDate}`}
        variant="primary"
        onPress={() => {
          onConfirm(startDate, endDate);
          onClose();
        }}
      />
    </ScrollView>
  );
}

export function CustomDateRangeSheet({
  visible,
  onClose,
  initialStartDate,
  initialEndDate,
  onConfirm,
}: CustomDateRangeSheetProps) {
  return (
    <BrutalBottomSheet
      visible={visible}
      onClose={onClose}
      title="Custom Date Range"
      testID="custom-date-range-sheet"
    >
      {visible ? (
        <CustomDateRangeBody
          key={`${initialStartDate}-${initialEndDate}`}
          onClose={onClose}
          initialStartDate={initialStartDate}
          initialEndDate={initialEndDate}
          onConfirm={onConfirm}
        />
      ) : null}
    </BrutalBottomSheet>
  );
}
