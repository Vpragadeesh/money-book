import { NativeModules, Share } from 'react-native';

import type { BackupService } from '../db';

interface MoneyBookFileNativeModule {
  pickFileAsBase64?: () => Promise<{ name: string; base64: string } | null>;
  shareFileBase64?: (filename: string, mimeType: string, base64Data: string) => Promise<boolean>;
}

export function getMoneyBookFileModule(): MoneyBookFileNativeModule | null {
  const mod = (NativeModules as Record<string, unknown> | undefined)?.MoneyBookFile as
    | MoneyBookFileNativeModule
    | undefined;
  return mod?.pickFileAsBase64 || mod?.shareFileBase64 ? mod : null;
}

export function encodeBytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
}

export function encodeUtf8Bytes(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  return new Uint8Array(Buffer.from(text, 'utf8'));
}

export function decodeBase64ToBytes(base64: string): Uint8Array {
  const cleaned = base64.trim().replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(cleaned);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }
  return new Uint8Array(Buffer.from(cleaned, 'base64'));
}

export async function shareXlsxRangeExport(
  backupService: BackupService,
  startDate: string,
  endDate: string,
): Promise<{ status: 'empty' | 'shared' | 'generated_only'; rowCount: number; byteLength: number }> {
  const { rows, xlsxBytes } = await backupService.exportTransactionsForDateRange(startDate, endDate);
  if (rows.length === 0) {
    return { status: 'empty', rowCount: 0, byteLength: 0 };
  }

  const filename = `moneybook-${startDate}-to-${endDate}.xlsx`;
  const nativeFile = getMoneyBookFileModule();
  if (nativeFile?.shareFileBase64) {
    await nativeFile.shareFileBase64(
      filename,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      encodeBytesToBase64(xlsxBytes),
    );
    return { status: 'shared', rowCount: rows.length, byteLength: xlsxBytes.byteLength };
  }

  const uri = await backupService.writeExportFileIfSupported(filename, xlsxBytes);
  if (uri) {
    await Share.share({
      title: `MoneyBook Excel Export (${startDate} to ${endDate})`,
      url: uri,
      message: `MoneyBook Excel export (${rows.length} entries)`,
    });
    return { status: 'shared', rowCount: rows.length, byteLength: xlsxBytes.byteLength };
  }

  return {
    status: 'generated_only',
    rowCount: rows.length,
    byteLength: xlsxBytes.byteLength,
  };
}
