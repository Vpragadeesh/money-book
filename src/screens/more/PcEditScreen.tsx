import { useEffect, useRef, useState } from 'react';
import { BackHandler, ScrollView, Share, Text, View } from 'react-native';

import {
  BrutalBadge,
  BrutalButton,
  BrutalCard,
  BrutalSurface,
  useBrutalToast,
} from '../../components';
import type { SqlDatabase } from '../../db';
import {
  PC_EDIT_DEFAULT_PORT,
  renderPcEditHtml,
  startPcEditLanServer,
  type PcEditServerHandle,
} from '../../lib/pcEditServer';
import { useBrutalTheme } from '../../theme/ThemeContext';
import {
  BORDER_WIDTH,
  FONT_FAMILY,
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  SPACING,
} from '../../theme/tokens';

export interface PcEditScreenProps {
  db: SqlDatabase;
  onBack: () => void;
}

export function PcEditScreen({ db, onBack }: PcEditScreenProps) {
  const { colors } = useBrutalTheme();
  const { showToast } = useBrutalToast();

  const [running, setRunning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>(
    `Port ${PC_EDIT_DEFAULT_PORT} stopped`,
  );
  const handleRef = useRef<PcEditServerHandle | null>(null);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleRef.current?.stop();
      onBack();
      return true;
    });
    return () => {
      handleRef.current?.stop();
      sub.remove();
    };
  }, [onBack]);

  const toggleServer = () => {
    if (running) {
      handleRef.current?.stop();
      handleRef.current = null;
      setRunning(false);
      setStatusMessage(`Port ${PC_EDIT_DEFAULT_PORT} stopped`);
      return;
    }

    const res = startPcEditLanServer(db, PC_EDIT_DEFAULT_PORT);
    handleRef.current = res;
    if (res.running) {
      setRunning(true);
      setStatusMessage(`Serving at ${res.url}`);
      showToast('PC Edit LAN server started', { variant: 'income' });
    } else {
      setRunning(false);
      setStatusMessage(res.reason ?? 'Unavailable');
      showToast(res.reason ?? 'LAN server module not linked', { variant: 'cta' });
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
          PC Edit (LAN)
        </Text>
        <View style={{ width: MIN_TOUCH_TARGET }} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl }}
      >
        <BrutalCard>
          <View style={{ gap: SPACING.sm }}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <Text
                style={{
                  fontFamily: FONT_FAMILY.uiBold,
                  fontSize: FONT_SIZE.bodyLarge,
                  color: colors.inkPrimary,
                }}
              >
                Embedded Wi-Fi Server
              </Text>
              <BrutalBadge
                label={running ? 'ONLINE' : 'STOPPED'}
                variant={running ? 'income' : 'neutral'}
              />
            </View>
            <Text
              style={{
                fontFamily: FONT_FAMILY.monoMedium,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              {statusMessage}
            </Text>
            <BrutalButton
              label={running ? 'STOP LAN SERVER' : 'START LAN SERVER (PORT 8888)'}
              variant={running ? 'expense' : 'primary'}
              onPress={toggleServer}
            />
          </View>
        </BrutalCard>

        <BrutalCard>
          <View style={{ gap: SPACING.sm }}>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiBold,
                fontSize: FONT_SIZE.body,
                color: colors.inkPrimary,
              }}
            >
              Desktop Web Editor Bundle
            </Text>
            <Text
              style={{
                fontFamily: FONT_FAMILY.uiMedium,
                fontSize: FONT_SIZE.caption,
                color: colors.inkPrimary,
              }}
            >
              Includes keyboard-first entry, inline bulk editing, and sortable ledger columns.
            </Text>
            <BrutalButton
              label="SHARE PC EDIT HTML"
              variant="secondary"
              onPress={() =>
                Share.share({
                  title: 'MoneyBook PC Edit HTML',
                  message: renderPcEditHtml(),
                })
              }
            />
          </View>
        </BrutalCard>
      </ScrollView>
    </View>
  );
}
