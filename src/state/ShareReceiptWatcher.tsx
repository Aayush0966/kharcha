import { router } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';

import PdfText from '../../modules/kharcha-pdf-text';
import { hasPendingSharedReceipt, setPendingSharedReceipt } from '../import/sharedReceiptStore';
import { useAppState } from './AppState';

/**
 * Watches for receipts shared into Kharcha from eSewa/Khalti. The native
 * module holds the payload until it is pulled here; the review screen is
 * opened only once onboarding is done, and nothing is saved until the
 * user confirms there.
 */
export function ShareReceiptWatcher() {
  const { onboarded } = useAppState();

  const check = useCallback(async () => {
    try {
      const payload = await PdfText?.getSharedReceipt?.();
      if (payload && (payload.uris.length > 0 || payload.images.length > 0 || payload.text)) {
        setPendingSharedReceipt(payload);
      }
      if (hasPendingSharedReceipt() && onboarded) {
        router.push('/share-receipt');
      }
    } catch {
      // A share that cannot be read must never block the app.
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
