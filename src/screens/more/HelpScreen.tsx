import { useEffect } from 'react';
import { BackHandler, ScrollView, Text, View } from 'react-native';

import { BrutalBadge, BrutalCard, BrutalSurface } from '../../components';
import { useBrutalTheme } from '../../theme/ThemeContext';
import { BORDER_WIDTH, FONT_FAMILY, FONT_SIZE, MIN_TOUCH_TARGET, SPACING } from '../../theme/tokens';

export interface HelpScreenProps {
  onBack: () => void;
}

const HELP_SECTIONS: { title: string; badge: string; bullets: string[] }[] = [
  {
    title: 'Ledger Views (Daily · Cal · Month · Total · Note)',
    badge: 'LEDGER',
    bullets: [
      'Daily groups entries by day and optionally shows your Carry-over balance when enabled in Configuration.',
      'Calendar highlights daily income/expense activity on a grid aligned to your Weekly Start Day.',
      'Monthly gives a 12-month bar breakdown for the year.',
      'Total compares monthly expenses against last month, breaks down spending by account group, and exports Excel (.xlsx).',
      'Note stores pinned checklists and monthly memos.',
    ],
  },
  {
    title: 'Accounts & Credit Cards',
    badge: 'ACCTS',
    bullets: [
      'Group balances by Cash, Bank Accounts, Credit Cards, Investments, or Liabilities.',
      'Credit cards track statement/payment dates, limits, and Pay Bill transfer links.',
      'Reconcile an account balance anytime from Account Detail.',
    ],
  },
  {
    title: 'Configuration & Productivity',
    badge: 'TOOLS',
    bullets: [
      'Use Configuration to manage Categories, Subcategories, Tag Settings, Start Screen, Month Start Day, Week Start Day, and Carry-over.',
      'Save frequent entries as ★ Bookmarks for 1-tap logging from Ledger or More.',
      'CalcBox lets you compute split amounts or shopping math and turn the result directly into a Ledger entry.',
    ],
  },
  {
    title: 'Backup, Excel (.xlsx) & PC Edit',
    badge: 'DATA',
    bullets: [
      'Export and import Money Manager compatible .xlsx spreadsheets or full checksummed JSON backups.',
      'Start the LAN PC Edit server from More to bulk-review transactions in a desktop browser on the same Wi-Fi.',
      'Protect your data with PIN/Biometric lock, Privacy Shield, and Hide Balances in Security & Privacy.',
    ],
  },
];

export function HelpScreen({ onBack }: HelpScreenProps) {
  const { colors } = useBrutalTheme();

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: SPACING.lg,
          paddingVertical: SPACING.md,
          backgroundColor: colors.bgSurface,
          borderBottomColor: colors.inkPrimary,
          borderBottomWidth: BORDER_WIDTH,
          gap: SPACING.sm,
        }}
      >
        <BrutalSurface onPress={onBack} accessibilityLabel="Back">
          <Text
            style={{
              minHeight: MIN_TOUCH_TARGET,
              paddingHorizontal: SPACING.md,
              lineHeight: MIN_TOUCH_TARGET,
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.body,
              color: colors.inkPrimary,
            }}
          >
            ← BACK
          </Text>
        </BrutalSurface>

        <Text
          style={{
            flex: 1,
            textAlign: 'center',
            fontFamily: FONT_FAMILY.uiBold,
            fontSize: FONT_SIZE.heading,
            color: colors.inkPrimary,
          }}
        >
          Help & Guide
        </Text>

        <View style={{ width: MIN_TOUCH_TARGET }} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl }}
      >
        {HELP_SECTIONS.map((section) => (
          <BrutalCard key={section.title} testID={`help-section-${section.badge.toLowerCase()}`}>
            <View style={{ gap: SPACING.sm }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: SPACING.sm,
                }}
              >
                <Text
                  style={{
                    flex: 1,
                    fontFamily: FONT_FAMILY.uiBold,
                    fontSize: FONT_SIZE.bodyLarge,
                    color: colors.inkPrimary,
                  }}
                >
                  {section.title}
                </Text>
                <BrutalBadge label={section.badge} variant="cta" />
              </View>
              {section.bullets.map((bullet, idx) => (
                <Text
                  key={idx}
                  style={{
                    fontFamily: FONT_FAMILY.uiMedium,
                    fontSize: FONT_SIZE.caption,
                    color: colors.inkPrimary,
                  }}
                >
                  • {bullet}
                </Text>
              ))}
            </View>
          </BrutalCard>
        ))}
      </ScrollView>
    </View>
  );
}
