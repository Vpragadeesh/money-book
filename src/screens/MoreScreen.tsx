import { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { BrutalBadge, BrutalCard } from '../components';
import { BackupService, type SqlDatabase } from '../db';
import { useBrutalTheme } from '../theme/ThemeContext';
import { FONT_FAMILY, FONT_SIZE, SPACING } from '../theme/tokens';
import { CategoryManagerScreen } from './CategoryManagerScreen';
import { KitchenSinkScreen, type DbStatus } from './KitchenSinkScreen';
import { BackupExportScreen } from './more/BackupExportScreen';
import { BookmarksScreen } from './more/BookmarksScreen';
import { CalcBoxScreen } from './more/CalcBoxScreen';
import { ConfigurationScreen } from './more/ConfigurationScreen';
import { CurrencySettingsScreen } from './more/CurrencySettingsScreen';
import { HelpScreen } from './more/HelpScreen';
import { PcEditScreen } from './more/PcEditScreen';
import { RecurringManagerScreen } from './more/RecurringManagerScreen';
import { SecuritySettingsScreen } from './more/SecuritySettingsScreen';
import { TagSettingsScreen } from './more/TagSettingsScreen';

export interface MoreScreenProps {
  db: SqlDatabase;
  dbStatus: DbStatus;
  onSecurityChanged?: () => void;
  onOpenBudgets?: () => void;
  onSettingsChanged?: () => void;
}

type MoreSubScreen =
  | 'menu'
  | 'configuration'
  | 'calcbox'
  | 'tags'
  | 'help'
  | 'security'
  | 'backup'
  | 'pcedit'
  | 'recurring'
  | 'bookmarks'
  | 'currency'
  | 'categories'
  | 'kit';

export function MoreScreen({
  db,
  dbStatus,
  onSecurityChanged,
  onOpenBudgets,
  onSettingsChanged,
}: MoreScreenProps) {
  const { colors } = useBrutalTheme();
  const backupService = useMemo(() => new BackupService(db), [db]);
  const [subScreen, setSubScreen] = useState<MoreSubScreen>('menu');
  const [backupDue, setBackupDue] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const status = await backupService.getBackupReminderStatus();
      if (!cancelled) setBackupDue(status.isDue);
    })();
    return () => {
      cancelled = true;
    };
  }, [backupService, subScreen]);

  if (subScreen === 'configuration') {
    return (
      <ConfigurationScreen
        db={db}
        onBack={() => setSubScreen('menu')}
        onOpenBudgets={onOpenBudgets}
        onSettingsChanged={onSettingsChanged}
      />
    );
  }
  if (subScreen === 'calcbox') {
    return (
      <CalcBoxScreen
        db={db}
        onBack={() => setSubScreen('menu')}
        onTransactionSaved={onSettingsChanged}
      />
    );
  }
  if (subScreen === 'tags') {
    return (
      <TagSettingsScreen
        db={db}
        onBack={() => setSubScreen('menu')}
        onChanged={onSettingsChanged}
      />
    );
  }
  if (subScreen === 'help') {
    return <HelpScreen onBack={() => setSubScreen('menu')} />;
  }
  if (subScreen === 'security') {
    return (
      <SecuritySettingsScreen
        db={db}
        onBack={() => setSubScreen('menu')}
        onSecurityChanged={onSecurityChanged}
      />
    );
  }
  if (subScreen === 'backup') {
    return <BackupExportScreen db={db} onBack={() => setSubScreen('menu')} />;
  }
  if (subScreen === 'pcedit') {
    return <PcEditScreen db={db} onBack={() => setSubScreen('menu')} />;
  }
  if (subScreen === 'recurring') {
    return <RecurringManagerScreen db={db} onBack={() => setSubScreen('menu')} />;
  }
  if (subScreen === 'bookmarks') {
    return <BookmarksScreen db={db} onBack={() => setSubScreen('menu')} />;
  }
  if (subScreen === 'currency') {
    return <CurrencySettingsScreen db={db} onBack={() => setSubScreen('menu')} />;
  }
  if (subScreen === 'categories') {
    return <CategoryManagerScreen db={db} onBack={() => setSubScreen('menu')} />;
  }
  if (subScreen === 'kit') {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
        <View style={{ padding: SPACING.md }}>
          <BrutalCard onPress={() => setSubScreen('menu')}>
            <Text style={{ fontFamily: FONT_FAMILY.uiBold, color: colors.inkPrimary }}>
              ← BACK TO MORE
            </Text>
          </BrutalCard>
        </View>
        <KitchenSinkScreen dbStatus={dbStatus} />
      </View>
    );
  }

  const items: {
    id: MoreSubScreen;
    title: string;
    subtitle: string;
    badge: string;
    variant: 'cta' | 'secondary' | 'transfer' | 'income' | 'expense' | 'neutral';
  }[] = [
    {
      id: 'configuration',
      title: 'Configuration',
      subtitle: 'Categories, Subcategory, Budget, Tags, Repeat, Start Screen, Carry-over',
      badge: 'CONFIG',
      variant: 'cta',
    },
    {
      id: 'calcbox',
      title: 'CalcBox',
      subtitle: 'Quick math calculator with direct Ledger entry transfer',
      badge: 'CALC',
      variant: 'secondary',
    },
    {
      id: 'tags',
      title: 'Tag Settings',
      subtitle: 'Create, color-code, rename, and clean up #tags',
      badge: 'TAGS',
      variant: 'transfer',
    },
    {
      id: 'help',
      title: 'Help & Guide',
      subtitle: 'Walkthrough of Ledger views, Excel import/export, PC Edit & Security',
      badge: 'HELP',
      variant: 'neutral',
    },
    {
      id: 'security',
      title: 'Security & Privacy',
      subtitle: 'App Lock PIN, Biometric Unlock, Privacy Cover, Hide Balances',
      badge: 'LOCK',
      variant: 'expense',
    },
    {
      id: 'backup',
      title: 'Backup, Restore & Export',
      subtitle: 'CSV / .xlsx export, full checksummed JSON backup & restore',
      badge: backupDue ? 'DUE' : 'DATA',
      variant: backupDue ? 'cta' : 'income',
    },
    {
      id: 'pcedit',
      title: 'PC Edit (LAN Web Server)',
      subtitle: 'Bulk edit from desktop browser over local Wi-Fi',
      badge: 'LAN',
      variant: 'transfer',
    },
    {
      id: 'recurring',
      title: 'Recurring & Installments (EMI)',
      subtitle: 'Automate fixed entries and split purchases across months',
      badge: 'AUTO',
      variant: 'transfer',
    },
    {
      id: 'bookmarks',
      title: '1-Tap Bookmarks',
      subtitle: 'Log frequent transaction templates in one tap',
      badge: 'QUICK',
      variant: 'secondary',
    },
    {
      id: 'currency',
      title: 'Multi-Currency & Rates',
      subtitle: 'Base display currency and editable conversion rates',
      badge: 'FX',
      variant: 'cta',
    },
    {
      id: 'categories',
      title: 'Category Manager',
      subtitle: 'Reorder, customize icons/colors, and toggle sub-categories',
      badge: 'CATS',
      variant: 'income',
    },
    {
      id: 'kit',
      title: 'UI Kit & Diagnostics',
      subtitle: 'Theme toggle, Neo-Brutalist primitives, and SQLite status',
      badge: 'DEV',
      variant: 'neutral',
    },
  ];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bgCanvas }}
      contentContainerStyle={{ padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl }}
    >
      <Text
        style={{
          fontFamily: FONT_FAMILY.uiBold,
          fontSize: FONT_SIZE.title,
          color: colors.inkPrimary,
        }}
      >
        More
      </Text>

      {items.map((item) => (
        <BrutalCard
          key={item.id}
          onPress={() => setSubScreen(item.id)}
          accessibilityLabel={item.title}
          testID={`more-item-${item.id}`}
        >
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
                {item.title}
              </Text>
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiMedium,
                  fontSize: FONT_SIZE.caption,
                  color: colors.inkPrimary,
                }}
              >
                {item.subtitle}
              </Text>
            </View>
            <BrutalBadge label={item.badge} variant={item.variant} />
          </View>
        </BrutalCard>
      ))}
    </ScrollView>
  );
}
