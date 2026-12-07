import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Text, useColorScheme, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { BrutalBottomNav, BrutalCard, BrutalToastProvider } from './src/components';
import {
  initDatabase,
  RecurrenceService,
  SecurityService,
  SettingsRepository,
  type SecurityState,
  type SqlDatabase,
  type StartScreenOption,
  type TransactionType,
} from './src/db';
import { registerRecurrenceBackgroundTask } from './src/lib/backgroundRecurrence';
import { AccountsScreen } from './src/screens/AccountsScreen';
import { AnalyticsScreen } from './src/screens/AnalyticsScreen';
import { AppLockScreen } from './src/screens/AppLockScreen';
import { BudgetsScreen } from './src/screens/BudgetsScreen';
import { type DbStatus } from './src/screens/KitchenSinkScreen';
import { LedgerScreen, type LedgerSubView } from './src/screens/LedgerScreen';
import { MoreScreen } from './src/screens/MoreScreen';
import { TransactionComposerScreen } from './src/screens/TransactionComposerScreen';
import { PrivacyProvider } from './src/theme/PrivacyContext';
import { ThemeProvider, useBrutalTheme } from './src/theme/ThemeContext';
import { FONT_ASSETS, FONT_FAMILY, FONT_SIZE, SPACING } from './src/theme/tokens';

const NAV_ITEMS = [
  { id: 'accounts', label: 'Accounts', icon: '▤' },
  { id: 'ledger', label: 'Ledger', icon: '≡' },
  { id: 'stats', label: 'Stats', icon: '◔' },
  { id: 'budgets', label: 'Budgets', icon: '◫' },
  { id: 'more', label: 'More', icon: '☰' },
] as const;

function parseDeepLink(url: string | null | undefined): {
  tab?: string;
  composerType?: TransactionType;
} | null {
  if (!url || !url.startsWith('moneybook://')) return null;
  const withoutScheme = url.replace('moneybook://', '');
  const [route, query = ''] = withoutScheme.split('?');
  if (route === 'budgets') {
    return { tab: 'budgets' };
  }
  if (route === 'add') {
    const match = /type=(expense|income|transfer)/.exec(query);
    const composerType = (match?.[1] as TransactionType | undefined) ?? 'expense';
    return { tab: 'ledger', composerType };
  }
  if (route === 'accounts') return { tab: 'accounts' };
  if (route === 'stats') return { tab: 'stats' };
  return null;
}

function LoadingOrErrorCard({ dbStatus }: { dbStatus: DbStatus }) {
  const { colors } = useBrutalTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas, padding: SPACING.lg }}>
      <BrutalCard>
        <Text
          style={{
            fontFamily: FONT_FAMILY.uiMedium,
            fontSize: FONT_SIZE.body,
            color: colors.inkPrimary,
          }}
        >
          {dbStatus.state === 'error'
            ? `SQLite unavailable: ${dbStatus.errorMessage ?? 'unknown error'}`
            : 'Opening SQLite database…'}
        </Text>
      </BrutalCard>
    </View>
  );
}

function PrivacyCover() {
  const { colors } = useBrutalTheme();
  return (
    <View
      testID="app-switcher-privacy-cover"
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        backgroundColor: colors.bgCanvas,
        alignItems: 'center',
        justifyContent: 'center',
        padding: SPACING.xl,
      }}
    >
      <BrutalCard backgroundColor={colors.accentCta}>
        <Text
          style={{
            fontFamily: FONT_FAMILY.uiBold,
            fontSize: FONT_SIZE.title,
            color: colors.inkOnAccent,
          }}
        >
          MONEYBOOK
        </Text>
        <Text
          style={{
            fontFamily: FONT_FAMILY.monoBold,
            fontSize: FONT_SIZE.caption,
            color: colors.inkOnAccent,
            marginTop: SPACING.xs,
          }}
        >
          PRIVACY SHIELD ACTIVE
        </Text>
      </BrutalCard>
    </View>
  );
}

function resolveStartDestination(startScreen: StartScreenOption): {
  tab: string;
  ledgerSubView?: LedgerSubView;
} {
  if (
    startScreen === 'daily' ||
    startScreen === 'calendar' ||
    startScreen === 'monthly' ||
    startScreen === 'total' ||
    startScreen === 'note'
  ) {
    return { tab: 'ledger', ledgerSubView: startScreen };
  }
  return { tab: startScreen };
}

function Shell() {
  const { colors, mode } = useBrutalTheme();
  const [activeTab, setActiveTab] = useState<string>('accounts');
  const [ledgerInitialSubView, setLedgerInitialSubView] = useState<LedgerSubView>('daily');
  const deepLinkedRef = useRef(false);
  const [db, setDb] = useState<SqlDatabase | null>(null);
  const [dbStatus, setDbStatus] = useState<DbStatus>({ state: 'loading' });
  const [securityState, setSecurityState] = useState<SecurityState>({
    hasPin: false,
    pinLength: 4,
    biometricEnabled: false,
    privacyBlurEnabled: true,
    hideBalances: false,
  });
  const [locked, setLocked] = useState(false);
  const [appState, setAppState] = useState(AppState.currentState);
  const [deepLinkType, setDeepLinkType] = useState<TransactionType | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const prevAppState = useRef(AppState.currentState);

  const reloadSecurity = useCallback(async (targetDb: SqlDatabase) => {
    const sec = await new SecurityService(targetDb).getState();
    setSecurityState(sec);
    return sec;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { db: openedDb, schemaVersion, initMs } = await initDatabase();
        await new RecurrenceService(openedDb).processDueRecurrences();
        await registerRecurrenceBackgroundTask(async () => openedDb);

        const [groups, categories, sec, startScreen] = await Promise.all([
          openedDb.getFirstAsync<{ count: number }>(
            'SELECT COUNT(*) AS count FROM account_groups;',
          ),
          openedDb.getFirstAsync<{ count: number }>(
            'SELECT COUNT(*) AS count FROM categories;',
          ),
          new SecurityService(openedDb).getState(),
          new SettingsRepository(openedDb).getStartScreen(),
        ]);
        if (!cancelled) {
          setDb(openedDb);
          setSecurityState(sec);
          if (sec.hasPin) setLocked(true);
          if (!deepLinkedRef.current) {
            const dest = resolveStartDestination(startScreen);
            setActiveTab(dest.tab);
            if (dest.ledgerSubView) {
              setLedgerInitialSubView(dest.ledgerSubView);
            }
          }
          setDbStatus({
            state: 'ready',
            initMs,
            schemaVersion,
            groupCount: groups?.count ?? 0,
            categoryCount: categories?.count ?? 0,
          });
        }
      } catch (error) {
        if (!cancelled) {
          setDbStatus({
            state: 'error',
            errorMessage: error instanceof Error ? error.message : String(error),
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      const prev = prevAppState.current;
      prevAppState.current = nextState;
      setAppState(nextState);

      if (nextState === 'active') {
        if (prev === 'background' && securityState.hasPin) {
          setLocked(true);
        }
        if (db) {
          new RecurrenceService(db).processDueRecurrences().catch(() => undefined);
        }
      }
    });
    return () => subscription.remove();
  }, [db, securityState.hasPin]);

  useEffect(() => {
    const handleUrl = (url: string | null | undefined) => {
      const parsed = parseDeepLink(url);
      if (!parsed) return;
      deepLinkedRef.current = true;
      if (parsed.tab) setActiveTab(parsed.tab);
      if (parsed.composerType) setDeepLinkType(parsed.composerType);
    };

    Linking.getInitialURL().then(handleUrl).catch(() => undefined);
    const sub = Linking.addEventListener('url', (event) => handleUrl(event.url));
    return () => sub.remove();
  }, []);

  if (db && locked && securityState.hasPin) {
    return (
      <AppLockScreen
        securityService={new SecurityService(db)}
        pinLength={securityState.pinLength}
        biometricEnabled={securityState.biometricEnabled}
        onUnlocked={() => setLocked(false)}
      />
    );
  }

  const renderTab = () => {
    if (!db) {
      return <LoadingOrErrorCard dbStatus={dbStatus} />;
    }
    if (activeTab === 'accounts') {
      return <AccountsScreen key={`acc-${refreshNonce}`} db={db} />;
    }
    if (activeTab === 'stats') {
      return <AnalyticsScreen key={`stat-${refreshNonce}`} db={db} />;
    }
    if (activeTab === 'budgets') {
      return <BudgetsScreen key={`bud-${refreshNonce}`} db={db} />;
    }
    if (activeTab === 'more') {
      return (
        <MoreScreen
          db={db}
          dbStatus={dbStatus}
          onSecurityChanged={() => {
            reloadSecurity(db).catch(() => undefined);
          }}
          onOpenBudgets={() => setActiveTab('budgets')}
          onSettingsChanged={() => setRefreshNonce((n) => n + 1)}
        />
      );
    }
    return (
      <LedgerScreen
        key={`led-${refreshNonce}`}
        db={db}
        initialSubView={ledgerInitialSubView}
        onOpenBudgets={() => setActiveTab('budgets')}
      />
    );
  };

  const showPrivacyCover =
    appState !== 'active' && (securityState.privacyBlurEnabled || securityState.hasPin);

  return (
    <PrivacyProvider
      key={`priv-${securityState.hideBalances ? '1' : '0'}`}
      initialHidden={securityState.hideBalances}
      onPersistHidden={(hidden) => {
        if (db) {
          new SecurityService(db).setHideBalances(hidden).catch(() => undefined);
        }
      }}
    >
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
        <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
        <View style={{ flex: 1 }}>{renderTab()}</View>
        <BrutalBottomNav
          items={[...NAV_ITEMS]}
          activeId={activeTab}
          onChange={setActiveTab}
          testID="bottom-nav"
        />

        {db && deepLinkType ? (
          <TransactionComposerScreen
            visible
            onClose={() => setDeepLinkType(null)}
            db={db}
            initialTemplate={{ type: deepLinkType }}
            onSaved={() => setRefreshNonce((n) => n + 1)}
          />
        ) : null}

        {showPrivacyCover ? <PrivacyCover /> : null}
      </SafeAreaView>
    </PrivacyProvider>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  // Font failure must not blank the app: fall back to system fonts.
  useEffect(() => {
    if (fontError) {
      console.warn('MoneyBook: bundled fonts failed to load, using system fonts.', fontError);
    }
  }, [fontError]);

  if (!fontsLoaded && !fontError) {
    return (
      <SafeAreaProvider>
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: isDark ? '#000000' : '#F4F1EA',
          }}
        >
          <Text style={{ color: isDark ? '#F4F1EA' : '#121212' }}>Loading MoneyBook…</Text>
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <BrutalToastProvider>
          <Shell />
        </BrutalToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
