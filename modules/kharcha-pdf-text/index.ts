import { requireOptionalNativeModule } from 'expo';

interface KharchaPdfTextModule {
  /** Text of the PDF at `uri`. Rejects with code ERR_PDF_PASSWORD when a password is needed or wrong. */
  extractText(uri: string, password: string | null): Promise<{ text: string; pages: number }>;
}

/** Null where the native module is not built in (tests, other platforms). */
export default requireOptionalNativeModule<KharchaPdfTextModule>('KharchaPdfText');
