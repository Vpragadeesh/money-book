import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import {
  BrutalBadge,
  BrutalBottomSheet,
  BrutalButton,
  BrutalCard,
  BrutalInput,
  MoneyText,
  useBrutalToast,
} from '../components';
import { formatCents, parseCents } from '../lib/money';
import { useBrutalTheme } from '../theme/ThemeContext';
import { FONT_FAMILY, FONT_SIZE, SPACING } from '../theme/tokens';

export interface DbStatus {
  state: 'loading' | 'ready' | 'error';
  initMs?: number;
  schemaVersion?: number;
  groupCount?: number;
  categoryCount?: number;
  errorMessage?: string;
}

function SectionTitle({ children }: { children: string }) {
  const { colors } = useBrutalTheme();
  return (
    <Text
      style={{
        fontFamily: FONT_FAMILY.uiBold,
        fontSize: FONT_SIZE.heading,
        color: colors.inkPrimary,
        marginTop: SPACING.xl,
        marginBottom: SPACING.md,
      }}
    >
      {children}
    </Text>
  );
}

function BodyText({ children }: { children: string }) {
  const { colors } = useBrutalTheme();
  return (
    <Text
      style={{
        fontFamily: FONT_FAMILY.uiMedium,
        fontSize: FONT_SIZE.body,
        color: colors.inkPrimary,
      }}
    >
      {children}
    </Text>
  );
}

/**
 * Dev "Component Kitchen Sink" (Phase 1 §4): verifies borders, hard shadows,
 * press physics + haptics, safe areas, both themes, fonts, and DB status.
 */
export function KitchenSinkScreen({ dbStatus }: { dbStatus: DbStatus }) {
  const { colors, mode, toggleMode } = useBrutalTheme();
  const { showToast } = useBrutalToast();
  const [sheetVisible, setSheetVisible] = useState(false);
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('12.50');
  const [cardTaps, setCardTaps] = useState(0);

  let parsedCents: number | null = null;
  let amountError: string | undefined;
  try {
    parsedCents = parseCents(amount || '0');
  } catch {
    amountError = 'Enter an amount like 123.45';
  }

  const swatches: [string, string][] = [
    ['bgCanvas', colors.bgCanvas],
    ['bgSurface', colors.bgSurface],
    ['inkPrimary', colors.inkPrimary],
    ['accentIncome', colors.accentIncome],
    ['accentExpense', colors.accentExpense],
    ['accentTransfer', colors.accentTransfer],
    ['accentCta', colors.accentCta],
    ['accentSecondary', colors.accentSecondary],
  ];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bgCanvas }}
      contentContainerStyle={{ paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxl }}
    >
      <Text
        style={{
          fontFamily: FONT_FAMILY.uiBold,
          fontSize: FONT_SIZE.title,
          color: colors.inkPrimary,
          marginTop: SPACING.lg,
        }}
      >
        MONEYBOOK
      </Text>
      <BodyText>Phase 1 · Neo-Brutalist UI Kit · Component Kitchen Sink</BodyText>

      <SectionTitle>Database</SectionTitle>
      <BrutalCard>
        {dbStatus.state === 'loading' ? (
          <BodyText>Opening SQLite…</BodyText>
        ) : dbStatus.state === 'error' ? (
          <BodyText>{`SQLite unavailable here: ${dbStatus.errorMessage ?? 'unknown error'}`}</BodyText>
        ) : (
          <View style={{ gap: SPACING.xs }}>
            <BodyText>{`Schema v${dbStatus.schemaVersion ?? '?'} · opened + migrated + seeded in ${dbStatus.initMs ?? '?'}ms (budget <150ms)`}</BodyText>
            <BodyText>{`Seeded: ${dbStatus.groupCount ?? 0} account groups · ${dbStatus.categoryCount ?? 0} categories`}</BodyText>
            <MoneyText cents={123456} />
            <BodyText>
              Amounts above are stored as integer cents and shown with tabular figures.
            </BodyText>
          </View>
        )}
      </BrutalCard>

      <SectionTitle>Theme</SectionTitle>
      <BrutalButton
        label={`MODE: ${mode.toUpperCase()} — TAP TO TOGGLE`}
        onPress={toggleMode}
        testID="theme-toggle"
      />

      <SectionTitle>Palette</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
        {swatches.map(([name, hex]) => (
          <View key={name} style={{ alignItems: 'center', width: 86 }}>
            <View
              style={{
                width: 64,
                height: 48,
                backgroundColor: hex,
                borderColor: colors.inkPrimary,
                borderWidth: 3,
              }}
            />
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: 10,
                color: colors.inkPrimary,
                textAlign: 'center',
              }}
            >
              {`${name}\n${hex}`}
            </Text>
          </View>
        ))}
      </View>

      <SectionTitle>Buttons & Badges</SectionTitle>
      <View style={{ gap: SPACING.md }}>
        <BrutalButton label="PRIMARY (CTA)" onPress={() => showToast('Primary pressed')} />
        <BrutalButton
          label="INCOME"
          variant="income"
          onPress={() => showToast('Income pressed', { variant: 'income' })}
        />
        <BrutalButton
          label="EXPENSE"
          variant="expense"
          onPress={() => showToast('Expense pressed', { variant: 'expense' })}
        />
        <BrutalButton
          label="TRANSFER"
          variant="transfer"
          onPress={() => showToast('Transfer pressed', { variant: 'transfer' })}
        />
        <BrutalButton
          label="NEUTRAL"
          variant="neutral"
          onPress={() => showToast('Neutral pressed', { variant: 'neutral' })}
        />
        <BrutalButton label="DISABLED" disabled />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
          <BrutalBadge label="INCOME" variant="income" />
          <BrutalBadge label="EXPENSE" variant="expense" />
          <BrutalBadge label="TRANSFER" variant="transfer" />
          <BrutalBadge label="CTA" variant="cta" />
          <BrutalBadge label="TAG" variant="secondary" />
          <BrutalBadge label="NEUTRAL" />
        </View>
      </View>

      <SectionTitle>Inputs & Money</SectionTitle>
      <View style={{ gap: SPACING.lg }}>
        <BrutalInput
          label="Note"
          value={note}
          onChangeText={setNote}
          placeholder="Lunch with the team"
          testID="note-input"
        />
        <BrutalInput
          label="Amount"
          mono
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          error={amountError}
          hint={
            parsedCents !== null
              ? `= ${formatCents(parsedCents)} (${parsedCents} cents)`
              : undefined
          }
          testID="amount-input"
        />
      </View>

      <SectionTitle>Card, Sheet & Toast</SectionTitle>
      <View style={{ gap: SPACING.md }}>
        <BrutalCard
          onPress={() => setCardTaps((n) => n + 1)}
          accessibilityLabel="Pressable demo card"
        >
          <BodyText>{`Pressable card — tapped ${cardTaps}×. Feel the 3dp collapse + haptic.`}</BodyText>
        </BrutalCard>
        <BrutalButton
          label="OPEN BOTTOM SHEET"
          variant="secondary"
          onPress={() => setSheetVisible(true)}
        />
        <BrutalButton
          label="SHOW TOAST"
          variant="income"
          onPress={() => showToast('Saved ✓ integer cents only')}
        />
      </View>

      <SectionTitle>Typography</SectionTitle>
      <BrutalCard>
        <View style={{ gap: SPACING.xs }}>
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.title,
              color: colors.inkPrimary,
            }}
          >
            Space Grotesk Bold
          </Text>
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiMedium,
              fontSize: FONT_SIZE.body,
              color: colors.inkPrimary,
            }}
          >
            Space Grotesk Medium — UI copy, labels and buttons.
          </Text>
          <MoneyText>JetBrains Mono · 1,234.56 · tabular</MoneyText>
        </View>
      </BrutalCard>

      <BrutalBottomSheet
        visible={sheetVisible}
        onClose={() => setSheetVisible(false)}
        title="Bottom Sheet"
      >
        <BodyText>
          3dp top border on bgSurface, safe-area bottom padding, backdrop tap or ✕ to close.
        </BodyText>
        <View style={{ marginTop: SPACING.lg }}>
          <BrutalButton label="CLOSE" onPress={() => setSheetVisible(false)} />
        </View>
      </BrutalBottomSheet>
    </ScrollView>
  );
}
