import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  BackHandler,
  Pressable,
  ScrollView,
  Share,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  BrutalBadge,
  BrutalBottomSheet,
  BrutalButton,
  BrutalCard,
  BrutalSurface,
  useBrutalToast,
} from '../../components';
import {
  BackupService,
  LedgerRepository,
  type BackupReminderStatus,
  type SqlDatabase,
} from '../../db';
import {
  decodeBase64ToBytes,
  encodeBytesToBase64,
  encodeUtf8Bytes,
  getMoneyBookFileModule,
  shareXlsxRangeExport,
} from '../../lib/exportShare';
import { getOptionalExpoModule } from '../../lib/optionalNative';
import { shiftDateKey, todayDateKey } from '../../lib/periods';
import { useBrutalTheme } from '../../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
} from '../../theme/tokens';
import { CustomDateRangeSheet } from '../analytics/CustomDateRangeSheet';

export interface BackupExportScreenProps {
  db: SqlDatabase;
  onBack: () => void;
}

export function BackupExportScreen({ db, onBack }: BackupExportScreenProps) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();
  const backupService = useMemo(() => new BackupService(db), [db]);

  const [startDate, setStartDate] = useState(() => shiftDateKey(todayDateKey(), -29));
  const [endDate, setEndDate] = useState(() => todayDateKey());
  const [rangeSheetVisible, setRangeSheetVisible] = useState(false);
  const [reminder, setReminder] = useState<BackupReminderStatus>({
    enabled: true,
    lastBackupAt: null,
    daysSinceLastBackup: null,
    isDue: true,
  });
  const [restoreSheetVisible, setRestoreSheetVisible] = useState(false);
  const [restoreJsonText, setRestoreJsonText] = useState('');
  const [restoreStatus, setRestoreStatus] = useState<string | null>(null);
  const [xlsxImportVisible, setXlsxImportVisible] = useState(false);
  const [xlsxBase64Text, setXlsxBase64Text] = useState('');
  const [xlsxStatus, setXlsxStatus] = useState<string | null>(null);
  const [importingXlsx, setImportingXlsx] = useState(false);

  const refreshReminder = useCallback(async () => {
    const status = await backupService.getBackupReminderStatus();
    setReminder(status);
  }, [backupService]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const status = await backupService.getBackupReminderStatus();
      if (!cancelled) setReminder(status);
    })();
    return () => {
      cancelled = true;
    };
  }, [backupService]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const handleExportCsv = async () => {
    const { rows, csv } = await backupService.exportTransactionsForDateRange(startDate, endDate);
    if (rows.length === 0) {
      showToast('No transactions in selected date range', { variant: 'neutral' });
      return;
    }
    const nativeFile = getMoneyBookFileModule();
    if (nativeFile?.shareFileBase64) {
      await nativeFile.shareFileBase64(
        `moneybook-${startDate}-to-${endDate}.csv`,
        'text/csv',
        encodeBytesToBase64(encodeUtf8Bytes(csv)),
      );
      return;
    }
    const uri = await backupService.writeExportFileIfSupported(
      `moneybook-${startDate}-to-${endDate}.csv`,
      csv,
    );
    await Share.share({
      title: `MoneyBook Export (${startDate} to ${endDate})`,
      message: csv,
      url: uri ?? undefined,
    });
  };

  const handleExportXlsx = async () => {
    const res = await shareXlsxRangeExport(backupService, startDate, endDate);
    if (res.status === 'empty') {
      showToast('No transactions in selected date range', { variant: 'neutral' });
    } else if (res.status === 'generated_only') {
      showToast(
        `Generated ${res.byteLength}-byte .xlsx (${res.rowCount} rows). Rebuild Android app (npm run android) to share .xlsx files.`,
        { variant: 'cta', durationMs: 3600 },
      );
    }
  };

  const handlePickXlsxFile = async () => {
    setXlsxStatus(null);
    const nativeFile = getMoneyBookFileModule();
    if (nativeFile?.pickFileAsBase64) {
      setImportingXlsx(true);
      try {
        const picked = await nativeFile.pickFileAsBase64();
        if (!picked) {
          setXlsxStatus('File selection cancelled.');
          return;
        }
        const res = await backupService.importTransactionsFromXlsx(
          decodeBase64ToBytes(picked.base64),
        );
        setXlsxImportVisible(false);
        showToast(
          `Imported ${res.importedCount} entries from ${picked.name} (${res.accountsCreated} accts, ${res.categoriesCreated + res.subcategoriesCreated} cats)`,
          { variant: 'income', durationMs: 3600 },
        );
      } catch (err) {
        setXlsxStatus(err instanceof Error ? err.message : 'Failed to import selected .xlsx file');
      } finally {
        setImportingXlsx(false);
      }
      return;
    }

    const picker = getOptionalExpoModule<{
      getDocumentAsync?: (opts: Record<string, unknown>) => Promise<{
        canceled?: boolean;
        assets?: { uri: string; name?: string }[];
      }>;
    }>('ExpoDocumentPicker');
    const fs = getOptionalExpoModule<{
      readAsStringAsync?: (uri: string, opts?: { encoding?: string }) => Promise<string>;
    }>('ExpoFileSystem');

    if (!picker?.getDocumentAsync || !fs?.readAsStringAsync) {
      setXlsxStatus(
        'Native file picker is not compiled into your current APK yet. Run "npm run android" to install the updated build, or paste base64 below.',
      );
      return;
    }

    try {
      const picked = await picker.getDocumentAsync({
        type: [
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          '*/*',
        ],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;

      setImportingXlsx(true);
      const b64 = await fs.readAsStringAsync(picked.assets[0].uri, { encoding: 'base64' });
      const res = await backupService.importTransactionsFromXlsx(decodeBase64ToBytes(b64));
      setXlsxImportVisible(false);
      showToast(
        `Imported ${res.importedCount} entries (${res.accountsCreated} accts, ${res.categoriesCreated + res.subcategoriesCreated} cats)`,
        { variant: 'income', durationMs: 3600 },
      );
    } catch (err) {
      setXlsxStatus(err instanceof Error ? err.message : 'Failed to import .xlsx file');
    } finally {
      setImportingXlsx(false);
    }
  };

  const handleImportXlsxBase64 = async () => {
    setXlsxStatus(null);
    if (!xlsxBase64Text.trim()) {
      setXlsxStatus('Paste base64 .xlsx content first.');
      return;
    }
    setImportingXlsx(true);
    try {
      const bytes = decodeBase64ToBytes(xlsxBase64Text);
      const res = await backupService.importTransactionsFromXlsx(bytes);
      setXlsxBase64Text('');
      setXlsxImportVisible(false);
      showToast(
        `Imported ${res.importedCount} entries (${res.accountsCreated} accts, ${res.categoriesCreated + res.subcategoriesCreated} cats)`,
        { variant: 'income', durationMs: 3600 },
      );
    } catch (err) {
      setXlsxStatus(err instanceof Error ? err.message : 'Invalid .xlsx data');
    } finally {
      setImportingXlsx(false);
    }
  };

  const handleFullBackup = async () => {
    const json = await backupService.exportFullBackupJson();
    const filename = `moneybook-backup-${todayDateKey()}.json`;
    await refreshReminder();
    const nativeFile = getMoneyBookFileModule();
    if (nativeFile?.shareFileBase64) {
      await nativeFile.shareFileBase64(
        filename,
        'application/json',
        encodeBytesToBase64(encodeUtf8Bytes(json)),
      );
      return;
    }
    const uri = await backupService.writeExportFileIfSupported(filename, json);
    await Share.share({
      title: 'MoneyBook Full Backup (JSON)',
      message: json,
      url: uri ?? undefined,
    });
  };

  const handleRestore = async () => {
    setRestoreStatus(null);
    try {
      const result = await backupService.restoreFullBackupJson(restoreJsonText);
      await new LedgerRepository(db).recalculateAllBalances();
      setRestoreSheetVisible(false);
      setRestoreJsonText('');
      showToast(
        `Restored ${result.accountsRestored} accounts & ${result.transactionsRestored} entries`,
        { variant: 'income' },
      );
      await refreshReminder();
    } catch (err) {
      setRestoreStatus(err instanceof Error ? err.message : 'Restore failed');
    }
  };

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
          Backup & Export
        </Text>
        <View style={{ width: MIN_TOUCH_TARGET }} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl }}
      >
        {/* Weekly Backup Reminder */}
        <Pressable
          onPress={async () => {
            await backupService.setWeeklyReminderEnabled(!reminder.enabled);
            await refreshReminder();
          }}
          style={{
            minHeight: MIN_TOUCH_TARGET,
            padding: SPACING.lg,
            borderWidth: BORDER_WIDTH,
            borderColor: colors.inkPrimary,
            borderRadius: RADIUS.md,
            backgroundColor: reminder.isDue ? colors.accentCta : colors.bgSurface,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View style={{ flex: 1, paddingRight: SPACING.sm }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.body,
                color: reminder.isDue ? colors.inkOnAccent : colors.inkPrimary,
              }}
            >
              Weekly Backup Reminder
            </Text>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.caption,
                color: reminder.isDue ? colors.inkOnAccent : colors.inkPrimary,
              }}
            >
              {reminder.lastBackupAt
                ? `Last backup: ${reminder.lastBackupAt.slice(0, 10)} (${reminder.daysSinceLastBackup}d ago)`
                : 'No backup created yet'}
            </Text>
          </View>
          <BrutalBadge
            label={reminder.enabled ? (reminder.isDue ? 'DUE NOW' : 'ON') : 'OFF'}
            variant={reminder.isDue ? 'expense' : reminder.enabled ? 'income' : 'neutral'}
          />
        </Pressable>

        {/* CSV & Excel Export / Import */}
        <BrutalCard>
          <View style={{ gap: SPACING.sm }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.bodyLarge,
                color: colors.inkPrimary,
              }}
            >
              Excel (.xlsx) & CSV Export / Import
            </Text>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              Compatible with Realbyte Money Manager `.xlsx` spreadsheets (auto-creates accounts, categories, subcategories, and tags).
            </Text>
            <BrutalButton
              label={`RANGE: ${startDate} → ${endDate}`}
              variant="neutral"
              onPress={() => setRangeSheetVisible(true)}
            />
            <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
              <View style={{ flex: 1 }}>
                <BrutalButton label="SHARE CSV" variant="primary" onPress={handleExportCsv} />
              </View>
              <View style={{ flex: 1 }}>
                <BrutalButton label="EXPORT .XLSX" variant="secondary" onPress={handleExportXlsx} />
              </View>
            </View>
            <BrutalButton
              label="IMPORT MONEY MANAGER .XLSX"
              variant="transfer"
              onPress={() => {
                setXlsxStatus(null);
                setXlsxImportVisible(true);
              }}
              testID="open-xlsx-import-button"
            />
          </View>
        </BrutalCard>

        {/* Full JSON Backup & Restore */}
        <BrutalCard>
          <View style={{ gap: SPACING.sm }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.bodyLarge,
                color: colors.inkPrimary,
              }}
            >
              Full Database Backup & Restore
            </Text>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              Exports all 10 tables with a SHA-256 integrity checksum. Restores atomically with schema validation.
            </Text>
            <BrutalButton
              label="EXPORT FULL JSON BACKUP"
              variant="income"
              onPress={handleFullBackup}
            />
            <BrutalButton
              label="RESTORE FROM JSON"
              variant="transfer"
              onPress={() => {
                setRestoreStatus(null);
                setRestoreSheetVisible(true);
              }}
            />
          </View>
        </BrutalCard>
      </ScrollView>

      <CustomDateRangeSheet
        visible={rangeSheetVisible}
        onClose={() => setRangeSheetVisible(false)}
        initialStartDate={startDate}
        initialEndDate={endDate}
        onConfirm={(s, e) => {
          setStartDate(s);
          setEndDate(e);
        }}
      />

      <BrutalBottomSheet
        visible={xlsxImportVisible}
        onClose={() => setXlsxImportVisible(false)}
        title="Import .xlsx Spreadsheet"
      >
        <View style={{ gap: SPACING.md }}>
          {xlsxStatus ? (
            <View
              style={{
                padding: SPACING.sm,
                borderWidth: BORDER_WIDTH,
                borderColor: colors.inkPrimary,
                borderRadius: RADIUS.sm,
                backgroundColor: colors.accentCta,
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.caption,
                  color: colors.inkOnAccent,
                }}
              >
                {xlsxStatus}
              </Text>
            </View>
          ) : null}

          <BrutalButton
            label={importingXlsx ? 'IMPORTING…' : 'PICK .XLSX FILE'}
            variant="primary"
            onPress={handlePickXlsxFile}
            disabled={importingXlsx}
            testID="pick-xlsx-file-button"
          />
          <Text
            style={{
              fontFamily: FONT_FAMILY.uiMedium,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
            }}
          >
            Or paste base64-encoded `.xlsx` bytes directly:
          </Text>
          <TextInput
            value={xlsxBase64Text}
            onChangeText={setXlsxBase64Text}
            multiline
            numberOfLines={4}
            placeholder="UEsDBBQAAAAIA..."
            placeholderTextColor={colors.inkPrimary}
            style={{
              minHeight: 100,
              maxHeight: 160,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: colors.bgCanvas,
              padding: SPACING.sm,
              fontFamily: FONT_FAMILY.monoMedium,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
              textAlignVertical: 'top',
            }}
          />
          <BrutalButton
            label="IMPORT BASE64 .XLSX"
            variant="income"
            onPress={handleImportXlsxBase64}
            disabled={importingXlsx}
          />
        </View>
      </BrutalBottomSheet>

      <BrutalBottomSheet
        visible={restoreSheetVisible}
        onClose={() => setRestoreSheetVisible(false)}
        title="Restore Full Backup"
      >
        <View style={{ gap: SPACING.md }}>
          {restoreStatus ? (
            <View
              style={{
                padding: SPACING.sm,
                borderWidth: BORDER_WIDTH,
                borderColor: colors.inkPrimary,
                borderRadius: RADIUS.sm,
                backgroundColor: colors.accentExpense,
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.caption,
                  color: colors.inkOnAccent,
                }}
              >
                {restoreStatus}
              </Text>
            </View>
          ) : null}

          <Text
            style={{
              fontFamily: FONT_FAMILY.uiMedium,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
            }}
          >
            Paste a MoneyBook JSON backup below. Invalid checksums or schemas roll back safely.
          </Text>
          <TextInput
            value={restoreJsonText}
            onChangeText={setRestoreJsonText}
            multiline
            numberOfLines={6}
            placeholder='{"format": "moneybook-backup-v1", ...}'
            placeholderTextColor={colors.inkPrimary}
            style={{
              minHeight: 140,
              maxHeight: 220,
              borderWidth: BORDER_WIDTH,
              borderColor: colors.inkPrimary,
              borderRadius: RADIUS.md,
              backgroundColor: colors.bgCanvas,
              padding: SPACING.sm,
              fontFamily: FONT_FAMILY.monoMedium,
              fontSize: FONT_SIZE.caption,
              color: colors.inkPrimary,
              textAlignVertical: 'top',
            }}
          />
          <BrutalButton label="RESTORE DATABASE" variant="expense" onPress={handleRestore} />
        </View>
      </BrutalBottomSheet>
    </View>
  );
}
