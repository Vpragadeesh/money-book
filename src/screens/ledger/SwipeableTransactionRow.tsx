import { useCallback, useMemo, useState } from 'react';
import { Animated, PanResponder, Pressable, Text, View } from 'react-native';

import { BrutalBadge, BrutalCard, MoneyText } from '../../components';
import type { TransactionWithDetails } from '../../db';
import { categoryGlyph } from '../../lib/categoryIcons';
import { useBrutalTheme } from '../../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../../theme/tokens';

export interface SwipeableTransactionRowProps {
  transaction: TransactionWithDetails;
  onPress: (tx: TransactionWithDetails) => void;
  onDuplicate: (tx: TransactionWithDetails) => void;
  onDelete: (tx: TransactionWithDetails) => void;
}

const ACTION_WIDTH = 132;

function rowTitle(tx: TransactionWithDetails): string {
  if (tx.note?.trim()) return tx.note.trim();
  if (tx.type === 'transfer') {
    return `${tx.accountName} → ${tx.toAccountName ?? 'Account'}`;
  }
  return tx.categoryName ?? (tx.type === 'income' ? 'Income' : 'Expense');
}

function rowSubtitle(tx: TransactionWithDetails): string {
  if (tx.type === 'transfer') {
    return `${tx.accountName} → ${tx.toAccountName ?? 'Account'}`;
  }
  const cat = tx.categoryName ?? 'Uncategorized';
  return `${cat} · ${tx.accountName}`;
}

export function SwipeableTransactionRow({
  transaction,
  onPress,
  onDuplicate,
  onDelete,
}: SwipeableTransactionRowProps) {
  const { colors } = useBrutalTheme();
  const [translateX] = useState(() => new Animated.Value(0));
  const [open, setOpen] = useState(false);

  const snapTo = useCallback(
    (target: number) => {
      setOpen(target !== 0);
      Animated.spring(translateX, {
        toValue: target,
        useNativeDriver: true,
        bounciness: 0,
        speed: 24,
      }).start();
    },
    [translateX],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.4,
        onPanResponderMove: (_, gesture) => {
          const base = open ? -ACTION_WIDTH : 0;
          const clamped = Math.max(-ACTION_WIDTH, Math.min(0, base + gesture.dx));
          translateX.setValue(clamped);
        },
        onPanResponderRelease: (_, gesture) => {
          const base = open ? -ACTION_WIDTH : 0;
          const next = base + gesture.dx;
          if (next < -ACTION_WIDTH / 2 || gesture.vx < -0.4) {
            snapTo(-ACTION_WIDTH);
          } else {
            snapTo(0);
          }
        },
        onPanResponderTerminate: () => snapTo(0),
      }),
    [open, snapTo, translateX],
  );

  const signedCents =
    transaction.type === 'expense'
      ? -transaction.amountCents
      : transaction.type === 'transfer'
        ? -(transaction.amountCents + transaction.feeCents)
        : transaction.amountCents;

  return (
    <View style={{ position: 'relative', overflow: 'hidden' }}>
      {/* Revealed Swipe Actions */}
      <View
        style={{
          position: 'absolute',
          top: 0,
          right: 4,
          bottom: 4,
          width: ACTION_WIDTH - 4,
          flexDirection: 'row',
          gap: 4,
        }}
      >
        <Pressable
          onPress={() => {
            snapTo(0);
            onDuplicate(transaction);
          }}
          accessibilityRole="button"
          accessibilityLabel="Duplicate transaction"
          style={{
            flex: 1,
            minHeight: MIN_TOUCH_TARGET,
            backgroundColor: colors.accentTransfer,
            borderColor: colors.inkPrimary,
            borderWidth: BORDER_WIDTH,
            borderRadius: RADIUS.md,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkOnAccent,
            }}
          >
            DUP
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            snapTo(0);
            onDelete(transaction);
          }}
          accessibilityRole="button"
          accessibilityLabel="Delete transaction"
          style={{
            flex: 1,
            minHeight: MIN_TOUCH_TARGET,
            backgroundColor: colors.accentExpense,
            borderColor: colors.inkPrimary,
            borderWidth: BORDER_WIDTH,
            borderRadius: RADIUS.md,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkOnAccent,
            }}
          >
            DEL
          </Text>
        </Pressable>
      </View>

      {/* Foreground Card */}
      <Animated.View style={{ transform: [{ translateX }] }} {...panResponder.panHandlers}>
        <BrutalCard
          onPress={() => {
            if (open) {
              snapTo(0);
              return;
            }
            onPress(transaction);
          }}
          accessibilityLabel={`Edit ${rowTitle(transaction)}`}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: SPACING.sm,
            }}
          >
            <View
              style={{
                width: 36,
                height: 36,
                borderWidth: 2,
                borderColor: colors.inkPrimary,
                borderRadius: RADIUS.sm,
                backgroundColor:
                  transaction.type === 'transfer'
                    ? colors.accentTransfer
                    : (transaction.categoryColor ?? colors.bgCanvas),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.body,
                  color:
                    transaction.type === 'transfer' || transaction.categoryColor
                      ? colors.inkOnAccent
                      : colors.inkPrimary,
                }}
              >
                {transaction.type === 'transfer'
                  ? '⇄'
                  : categoryGlyph(transaction.categoryIcon)}
              </Text>
            </View>

            <View style={{ flex: 1, gap: 2 }}>
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.body,
                  color: colors.inkPrimary,
                }}
              >
                {rowTitle(transaction)}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
                <BrutalBadge label={transaction.type.toUpperCase()} variant={transaction.type} />
                <Text
                  numberOfLines={1}
                  style={{
                    flex: 1,
                    fontFamily: FONT_FAMILY.uiMedium,
                    fontSize: FONT_SIZE.caption,
                    color: colors.inkPrimary,
                  }}
                >
                  {rowSubtitle(transaction)}
                </Text>
              </View>
              {transaction.tags && transaction.tags.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 }}>
                  {transaction.tags.slice(0, 3).map((tag) => (
                    <Text
                      key={tag.id}
                      style={{
                        fontFamily: FONT_FAMILY.monoBold,
                        fontSize: 10,
                        color: colors.inkOnAccent,
                        backgroundColor: colors.accentSecondary,
                        paddingHorizontal: 5,
                        paddingVertical: 1,
                        borderWidth: 1,
                        borderColor: colors.inkPrimary,
                        borderRadius: RADIUS.sm,
                      }}
                    >
                      #{tag.name}
                    </Text>
                  ))}
                </View>
              ) : null}
            </View>

            <MoneyText
              cents={transaction.type === 'transfer' ? transaction.amountCents : signedCents}
              style={{
                fontSize: FONT_SIZE.body,
                color:
                  transaction.type === 'income'
                    ? colors.accentIncome === '#C6F135'
                      ? colors.inkPrimary
                      : colors.accentIncome
                    : transaction.type === 'expense'
                      ? colors.accentExpense
                      : colors.inkPrimary,
              }}
            />
          </View>
        </BrutalCard>
      </Animated.View>
    </View>
  );
}
