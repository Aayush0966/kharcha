import { NativeModule, requireOptionalNativeModule } from 'expo';

/** A receipt shared into Kharcha: cache copies of the shared files, and/or shared text. */
export interface SharedReceiptPayload {
  uris: string[];
  text: string | null;
  mimeType: string | null;
}

type KharchaPdfTextEvents = {
  onSharedReceipt: () => void;
};

declare class KharchaPdfTextModule extends NativeModule<KharchaPdfTextEvents> {
  /** Text of the PDF at `uri`. Rejects with code ERR_PDF_PASSWORD when a password is needed or wrong. */
  extractText(uri: string, password: string | null): Promise<{ text: string; pages: number }>;
  /** Pending shared receipt, cleared once read. Absent in older builds. */
  getSharedReceipt?(): Promise<SharedReceiptPayload | null>;
}

/** Null where the native module is not built in (tests, other platforms). */
export default requireOptionalNativeModule<KharchaPdfTextModule>('KharchaPdfText');
