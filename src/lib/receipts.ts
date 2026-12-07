import { getOptionalExpoModule } from './optionalNative';

export type ReceiptSource = 'camera' | 'library';

export interface ReceiptAcquireResult {
  ok: boolean;
  uri?: string;
  reason?: string;
}

export const RECEIPT_COMPRESSION_CONFIG = {
  maxWidth: 1200,
  compressQuality: 0.72,
  directoryName: 'receipts',
} as const;

interface ImagePickerModule {
  requestCameraPermissionsAsync?: () => Promise<{ granted: boolean }>;
  requestMediaLibraryPermissionsAsync?: () => Promise<{ granted: boolean }>;
  launchCameraAsync?: (opts: Record<string, unknown>) => Promise<{
    canceled?: boolean;
    assets?: { uri: string }[];
  }>;
  launchImageLibraryAsync?: (opts: Record<string, unknown>) => Promise<{
    canceled?: boolean;
    assets?: { uri: string }[];
  }>;
}

interface ImageManipulatorModule {
  manipulateAsync?: (
    uri: string,
    actions: Record<string, unknown>[],
    saveOptions: Record<string, unknown>,
  ) => Promise<{ uri: string }>;
}

interface FileSystemModule {
  documentDirectory?: string | null;
  makeDirectoryAsync?: (uri: string, opts?: { intermediates?: boolean }) => Promise<void>;
  copyAsync?: (opts: { from: string; to: string }) => Promise<void>;
}

export function buildReceiptFileName(timestamp = Date.now()): string {
  return `receipt-${timestamp}.jpg`;
}

export function isReceiptNativeSupported(): boolean {
  return getOptionalExpoModule<ImagePickerModule>('ExponentImagePicker') !== null;
}

/**
 * Capture a receipt photo or pick one from the device library, compress to JPEG,
 * and persist inside local app storage when native modules are linked.
 */
export async function acquireAndCompressReceipt(
  source: ReceiptSource,
): Promise<ReceiptAcquireResult> {
  const picker = getOptionalExpoModule<ImagePickerModule>('ExponentImagePicker');
  if (!picker) {
    return {
      ok: false,
      reason:
        'Camera/Gallery picker (expo-image-picker) is not linked in this native build.',
    };
  }

  try {
    const perm =
      source === 'camera'
        ? await picker.requestCameraPermissionsAsync?.()
        : await picker.requestMediaLibraryPermissionsAsync?.();
    if (perm && !perm.granted) {
      return { ok: false, reason: 'Permission denied for receipt capture.' };
    }

    const picked =
      source === 'camera'
        ? await picker.launchCameraAsync?.({ quality: RECEIPT_COMPRESSION_CONFIG.compressQuality })
        : await picker.launchImageLibraryAsync?.({
            quality: RECEIPT_COMPRESSION_CONFIG.compressQuality,
          });

    if (!picked || picked.canceled || !picked.assets?.[0]?.uri) {
      return { ok: false, reason: 'Cancelled' };
    }

    let finalUri = picked.assets[0].uri;

    const manipulator = getOptionalExpoModule<ImageManipulatorModule>('ExpoImageManipulator');
    if (manipulator?.manipulateAsync) {
      const compressed = await manipulator.manipulateAsync(
        finalUri,
        [{ resize: { width: RECEIPT_COMPRESSION_CONFIG.maxWidth } }],
        { compress: RECEIPT_COMPRESSION_CONFIG.compressQuality, format: 'jpeg' },
      );
      finalUri = compressed.uri;
    }

    const fs = getOptionalExpoModule<FileSystemModule>('ExpoFileSystem');
    if (fs?.documentDirectory && fs.makeDirectoryAsync && fs.copyAsync) {
      const dir = `${fs.documentDirectory}${RECEIPT_COMPRESSION_CONFIG.directoryName}/`;
      await fs.makeDirectoryAsync(dir, { intermediates: true }).catch(() => undefined);
      const dest = `${dir}${buildReceiptFileName()}`;
      await fs.copyAsync({ from: finalUri, to: dest });
      finalUri = dest;
    }

    return { ok: true, uri: finalUri };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Failed to capture receipt',
    };
  }
}
