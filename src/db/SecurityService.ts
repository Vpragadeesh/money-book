import { getOptionalExpoModule } from '../lib/optionalNative';
import { sha256Hex } from '../lib/sha256';
import { SettingsRepository } from './SettingsRepository';
import type { SqlDatabase } from './types';

export const SECURITY_SETTING_KEYS = {
  pinHash: 'security_pin_hash',
  pinSalt: 'security_pin_salt',
  pinLength: 'security_pin_length',
  biometricEnabled: 'security_biometric_enabled',
  privacyBlurEnabled: 'security_privacy_blur_enabled',
  hideBalances: 'security_hide_balances',
} as const;

export interface SecurityState {
  hasPin: boolean;
  pinLength: number;
  biometricEnabled: boolean;
  privacyBlurEnabled: boolean;
  hideBalances: boolean;
}

interface LocalAuthModule {
  hasHardwareAsync?: () => Promise<boolean>;
  isEnrolledAsync?: () => Promise<boolean>;
  authenticateAsync?: (opts: {
    promptMessage?: string;
    fallbackLabel?: string;
    cancelLabel?: string;
  }) => Promise<{ success: boolean; error?: string }>;
}

function generateSalt(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export class SecurityService {
  private readonly settings: SettingsRepository;

  constructor(private readonly db: SqlDatabase) {
    this.settings = new SettingsRepository(db);
  }

  async getState(): Promise<SecurityState> {
    const [pinHash, pinLengthRaw, bioRaw, blurRaw, hideRaw] = await Promise.all([
      this.settings.get(SECURITY_SETTING_KEYS.pinHash),
      this.settings.get(SECURITY_SETTING_KEYS.pinLength),
      this.settings.get(SECURITY_SETTING_KEYS.biometricEnabled),
      this.settings.get(SECURITY_SETTING_KEYS.privacyBlurEnabled),
      this.settings.get(SECURITY_SETTING_KEYS.hideBalances),
    ]);

    const parsedLen = Number(pinLengthRaw);
    return {
      hasPin: Boolean(pinHash),
      pinLength: Number.isInteger(parsedLen) && parsedLen >= 4 && parsedLen <= 6 ? parsedLen : 4,
      biometricEnabled: bioRaw === '1' || bioRaw === 'true',
      privacyBlurEnabled: blurRaw === null ? true : blurRaw === '1' || blurRaw === 'true',
      hideBalances: hideRaw === '1' || hideRaw === 'true',
    };
  }

  async setPin(pin: string): Promise<void> {
    if (!/^\d{4,6}$/.test(pin)) {
      throw new Error('PIN must be 4 to 6 digits');
    }
    const salt = generateSalt();
    const hash = sha256Hex(`${salt}:${pin}`);
    await Promise.all([
      this.settings.set(SECURITY_SETTING_KEYS.pinSalt, salt),
      this.settings.set(SECURITY_SETTING_KEYS.pinHash, hash),
      this.settings.set(SECURITY_SETTING_KEYS.pinLength, String(pin.length)),
    ]);
  }

  async clearPin(): Promise<void> {
    await this.db.runAsync(
      `DELETE FROM settings WHERE key IN (?, ?, ?);`,
      [
        SECURITY_SETTING_KEYS.pinHash,
        SECURITY_SETTING_KEYS.pinSalt,
        SECURITY_SETTING_KEYS.pinLength,
      ],
    );
  }

  async verifyPin(pin: string): Promise<boolean> {
    const [salt, storedHash] = await Promise.all([
      this.settings.get(SECURITY_SETTING_KEYS.pinSalt),
      this.settings.get(SECURITY_SETTING_KEYS.pinHash),
    ]);
    if (!salt || !storedHash) return false;
    return sha256Hex(`${salt}:${pin}`) === storedHash;
  }

  async setBiometricEnabled(enabled: boolean): Promise<boolean> {
    await this.settings.set(SECURITY_SETTING_KEYS.biometricEnabled, enabled ? '1' : '0');
    return enabled;
  }

  async setPrivacyBlurEnabled(enabled: boolean): Promise<boolean> {
    await this.settings.set(SECURITY_SETTING_KEYS.privacyBlurEnabled, enabled ? '1' : '0');
    return enabled;
  }

  async setHideBalances(hidden: boolean): Promise<boolean> {
    await this.settings.set(SECURITY_SETTING_KEYS.hideBalances, hidden ? '1' : '0');
    return hidden;
  }

  async isBiometricAvailable(): Promise<boolean> {
    const auth = getOptionalExpoModule<LocalAuthModule>('ExpoLocalAuthentication');
    if (!auth?.hasHardwareAsync || !auth?.isEnrolledAsync) return false;
    try {
      const [hasHw, enrolled] = await Promise.all([
        auth.hasHardwareAsync(),
        auth.isEnrolledAsync(),
      ]);
      return hasHw && enrolled;
    } catch {
      return false;
    }
  }

  async promptBiometric(promptMessage = 'Unlock MoneyBook'): Promise<{
    success: boolean;
    error?: string;
  }> {
    const auth = getOptionalExpoModule<LocalAuthModule>('ExpoLocalAuthentication');
    if (!auth?.authenticateAsync) {
      return {
        success: false,
        error: 'Biometric module (expo-local-authentication) is not linked in this build',
      };
    }
    try {
      return await auth.authenticateAsync({
        promptMessage,
        cancelLabel: 'Use PIN',
        fallbackLabel: 'Use PIN',
      });
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Biometric authentication failed',
      };
    }
  }
}
