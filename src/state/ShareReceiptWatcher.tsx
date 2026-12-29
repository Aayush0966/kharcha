import { router } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import PdfText from '../../modules/kharcha-pdf-text';
import { noteAppEvent } from '../diagnostics/appLog';
import { hasPendingSharedReceipt, setPendingSharedReceipt } from '../import/sharedReceiptStore';
import { useAppState } from './AppState';

/**
 * Watches for receipts shared into Kharcha from eSewa/Khalti. The native
 * module holds the payload until it is pulled here; the review screen is
 * opened once onboarding is done. Only complete, unambiguous digital receipts auto-save.
 */
export function ShareReceiptWatcher() {
  const opening = useRef(false);
  const { onboarded } = useAppState();

  const check = useCallback(async () => {
    try {
      if (!hasPendingSharedReceipt()) opening.current = false;
      const payload = await PdfText?.getSharedReceipt?.();
      if (payload && (payload.uris.length > 0 || payload.images.length > 0 || payload.text || payload.failed)) {
        noteAppEvent('receipt_received');
        setPendingSharedReceipt(payload);
      }
      if (hasPendingSharedReceipt() && onboarded && !opening.current) {
        opening.current = true;
        router.push('/share-receipt');
      }
    } catch {
      noteAppEvent('receipt_error');
      opening.current = false;
    }
  }, [onboarded]);

  useEffect(() => {
    void check();
    const sub = PdfText?.addListener?.('onSharedReceipt', () => void check());
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => {
      sub?.remove();
      appState.remove();
    };
  }, [check]);

  return null;
}
