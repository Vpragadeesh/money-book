import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';

import { BrutalBadge, BrutalButton, BrutalCard, MoneyText, useBrutalToast } from '../../components';
import { BackupService, type MonthlyBudgetsOverview, type SqlDatabase, type TotalTabSummary } from '../../db';
import { shareXlsxRangeExport } from '../../lib/exportShare';
import type { PeriodRange } from '../../lib/periods';
import { useBrutalTheme } from '../../theme/ThemeContext';
import { BORDER_WIDTH, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '../../theme/tokens';

export interface TotalViewProps {
  db: SqlDatabase;
  periodRange: PeriodRange;
  totalSummary: TotalTabSummary;
  budgetOverview: MonthlyBudgetsOverview | null;
  refreshing: boolean;
  onRefresh: () => void;
  onOpenBudgets?: () => void;
}

export function TotalView({
  db,
  periodRange,
  totalSummary,
  budgetOverview,
  refreshing,
  onRefresh,
  onOpenBudgets,
}: TotalViewProps) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();
  const backupService = useMemo(() => new BackupService(db), [db]);
  const [exporting, setExporting] = useState(false);

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const res = await shareXlsxRangeExport(
        backupService,
        periodRange.startDate,
        periodRange.endDate,
      );
      if (res.status === 'empty') {
        showToast(`No entries in ${periodRange.label} to export`, { variant: 'neutral' });
      } else if (res.status === 'generated_only') {
        showToast(
          `Generated ${res.byteLength}-byte .xlsx (${res.rowCount} rows). Rebuild Android app to share directly.`,
          { variant: 'cta', durationMs: 3600 },
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Excel export failed', { variant: 'expense' });
    } finally {
      setExporting(false);
    }
  };

  const overallBudget = budgetOverview?.overall ?? null;

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: SPACING.lg, paddingBottom: 110, gap: SPACING.md }}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.inkPrimary} />
      }
    >
      {/* Budget Row Card */}
      <BrutalCard onPress={onOpenBudgets} accessibilityLabel="Budget Setting" testID="total-budget-card">
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: SPACING.sm,
          }}
        >
          <View style={{ flex: 1, gap: 4 }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.bodyLarge,
                color: colors.inkPrimary,
              }}
            >
              Budget
            </Text>
            {overallBudget ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.xs }}>
                <MoneyText cents={overallBudget.spentCents} style={{ fontSize: FONT_SIZE.caption }} />
                <Text
                  style={{
                    fontFamily: FONT_FAMILY.monoMedium,
                    fontSize: FONT_SIZE.caption,
                    color: colors.inkPrimary,
                  }}
                >
                  /
                </Text>
                <MoneyText cents={overallBudget.limitCents} style={{ fontSize: FONT_SIZE.caption }} />
                <BrutalBadge
                  label={`${Math.round(overallBudget.percentUsed)}%`}
                  variant={overallBudget.threshold === 'over' ? 'expense' : overallBudget.threshold === 'warning' ? 'cta' : 'income'}
                />
              </View>
            ) : (
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiMedium,
                  fontSize: FONT_SIZE.caption,
                  color: colors.inkPrimary,
                }}
              >
                Tap to configure monthly spending targets
              </Text>
            )}
          </View>

          <BrutalBadge label="BUDGET SETTING ›" variant="cta" />
        </View>
      </BrutalCard>

      {/* Accounts Period Summary */}
      <BrutalCard testID="total-accounts-summary-card">
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: SPACING.sm,
            paddingBottom: SPACING.xs,
            borderBottomWidth: 2,
            borderBottomColor: colors.inkPrimary,
          }}
        >
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiBold,
              fontSize: FONT_SIZE.bodyLarge,
              color: colors.inkPrimary,
            }}
          >
            Accounts
          </Text>
          <Text
            style={{
              fontFamily: FONT_FAMILY.monoBold,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
            }}
          >
            {periodRange.startDate} ~ {periodRange.endDate}
          </Text>
        </View>

        <View style={{ gap: SPACING.sm }}>
          {/* Compared Expenses (Last Month) */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: SPACING.sm,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.sm,
              backgroundColor: colors.bgCanvas,
            }}
          >
            <Text
              style={{
                flex: 1,
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
              }}
            >
              Compared Expenses (Last month)
            </Text>
            <BrutalBadge
              label={
                totalSummary.comparedExpensePct !== null
                  ? `${totalSummary.comparedExpensePct}%`
                  : 'N/A'
              }
              variant={
                totalSummary.comparedExpensePct !== null && totalSummary.comparedExpensePct > 100
                  ? 'expense'
                  : 'secondary'
              }
            />
          </View>

          {/* Expenses Grouped by Account Group */}
          {totalSummary.byGroup.map((grp) => (
            <View
              key={grp.groupId}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 4,
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiMedium,
                  fontSize: FONT_SIZE.body,
                  color: colors.inkPrimary,
                }}
              >
                Expenses ({grp.groupName})
              </Text>
              <MoneyText
                cents={grp.expenseCents}
                style={{ fontSize: FONT_SIZE.body, color: colors.accentExpense }}
              />
            </View>
          ))}

          {/* Transfers in Period */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: SPACING.xs,
              borderTopWidth: 2,
              borderTopColor: colors.inkPrimary,
            }}
          >
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
              }}
            >
              Transfer
            </Text>
            <MoneyText
              cents={totalSummary.transferCents}
              style={{ fontSize: FONT_SIZE.body, color: colors.accentTransfer }}
            />
          </View>
        </View>
      </BrutalCard>

      {/* Export data to Excel */}
      <BrutalButton
        label={exporting ? 'EXPORTING .XLSX…' : 'EXPORT DATA TO EXCEL (.XLSX)'}
        variant="income"
        onPress={handleExportExcel}
        disabled={exporting}
        testID="total-export-xlsx-button"
      />
    </ScrollView>
  );
}
