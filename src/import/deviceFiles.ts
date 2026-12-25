/** Load on demand so older native clients can still open the ledger. */
export const fileSystem = () => import('expo-file-system');
export const documentPicker = () => import('expo-document-picker');
export const shareSheet = () => import('expo-sharing');

/** Deletes a picked or shared copy from the app cache once it has been read. Files elsewhere are never touched. */
export function discardCached(uri: string): void {
  fileSystem()
    .then(({ File, Paths }) => {
      if (uri.startsWith(Paths.cache.uri.replace(/\/$/, '') + '/')) new File(uri).delete();
    })
    .catch(() => undefined); // Already gone.
}
