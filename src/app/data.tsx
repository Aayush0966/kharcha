import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import PdfText from '../../modules/kharcha-pdf-text';
import type { Id } from '../domain/models';
import { formatMinor, minor, sumMinor } from '../domain/money';
import { formatLocalDate } from '../domain/time';
import { loadLookups } from '../features/loaders';
import { accountLabel } from '../features/present';
import { documentPicker, fileSystem, shareSheet } from '../import/deviceFiles';
import { parseStatementCsv, rowsFromStatementText, type ImportRow } from '../import/statement';
import { exportCsv, findAlreadyRecorded, importRows } from '../services/importExport';
import { useLedger } from '../state/LedgerProvider';
import { useLedgerAction, useLedgerQuery } from '../state/useLedgerQuery';
import { useMonth } from '../state/useMonth';
import { useTheme } from '../theme/ThemeProvider';
import { scenic, space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { Field } from '../ui/Field';
import { Icon } from '../ui/Icon';
import { MonthSwitcher } from '../ui/MonthSwitcher';
import { Rule, SectionHead } from '../ui/Rule';
import { SummaryCard } from '../ui/SummaryCard';
import { Screen, TopBar } from '../ui/Screen';
import { useSnack } from '../ui/Snackbar';
import { ErrorState, LoadingRows } from '../ui/States';
import { Tap } from '../ui/Tap';
import { Txt } from '../ui/Text';

type Step =
  | { kind: 'idle' }
  | { kind: 'reading' }
  | { kind: 'password'; uri: string; name: string; wrong: boolean }
  | { kind: 'preview'; name: string; skipped: number; rows: ImportRow[]; include: boolean[]; recorded: Set<number> };

/**
 * Picker, file and share modules load on first use, so a build made before
 * they were added still opens this screen (and says what is missing) instead
 * of failing at startup.
 */
const NEEDS_BUILD = 'Import and export need a newer build of the app.';

function errorCode(e: unknown): string | undefined {
  return typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : undefined;
}

/** The picked copy lives in the app cache; it is deleted as soon as it has been read. */
function discard(uri: string) {
  fileSystem()
    .then(({ File, Paths }) => {
      if (uri.startsWith(Paths.cache.uri.replace(/\/$/, '') + '/')) new File(uri).delete();
    })
    .catch(() => undefined); // Already gone.
}

function PreviewRow({ row, included, recorded, onToggle, onFlip }: { row: ImportRow; included: boolean; recorded: boolean; onToggle: () => void; onFlip: () => void }) {
  const { palette } = useTheme();
  const out = row.direction === 'debit';
  return (
    <View style={styles.previewRow}>
      <Tap
        accessibilityRole="checkbox"
        accessibilityState={{ checked: included }}
        accessibilityLabel={`${row.description || row.note || 'No description'}, ${formatMinor(minor(row.amountMinor))}, ${formatLocalDate(row.occurredAt)}`}
        onPress={onToggle}
        pressScale={1}
        style={styles.previewMain}
      >
        <View style={[styles.box, { borderColor: included ? palette.accent : palette.ruleStrong, backgroundColor: included ? palette.accent : 'transparent' }]}>
          {included ? <Icon name="check" size={14} color={palette.onAccent} strokeWidth={2.4} /> : null}
        </View>
        <View style={styles.flex}>
          <Txt variant="body" numberOfLines={1} tone={included ? 'ink' : 'inkMuted'}>
            {row.description || row.note || 'No description'}
          </Txt>
          <Txt variant="meta" tone={recorded ? 'review' : 'inkMuted'}>
            {formatLocalDate(row.occurredAt)}
            {recorded ? ' · looks already recorded' : ''}
          </Txt>
        </View>
        <Txt variant="amount" numberOfLines={1} adjustsFontSizeToFit style={{ maxWidth: '45%' }} color={out ? palette.ink : palette.income}>
          {`${out ? '' : '+'}${formatMinor(minor(row.amountMinor))}`}
        </Txt>
      </Tap>
      <Tap
        accessibilityRole="button"
        accessibilityLabel={`${out ? 'Money out' : 'Money in'}. Change direction`}
        haptics="selection"
        onPress={onFlip}
        style={[styles.flip, { backgroundColor: row.uncertain ? palette.reviewTint : palette.sunk }]}
      >
        <Txt variant="meta" tone={row.uncertain ? 'review' : 'inkSoft'}>
          {`${out ? 'OUT' : 'IN'}${row.uncertain ? ' ?' : ''}`}
        </Txt>
      </Tap>
    </View>
  );
}

export default function DataScreen() {
  const { palette } = useTheme();
  const { ctx } = useLedger();
  const act = useLedgerAction();
  const snack = useSnack();
  const lookups = useLedgerQuery(loadLookups, [], 'lookups');
  const accounts = useMemo(() => (lookups.data ? [...lookups.data.accounts.values()].filter((a) => !a.archived) : []), [lookups.data]);
  const [accountId, setAccountId] = useState<Id | null>(null);
  const target = accountId ? accounts.find((a) => a.id === accountId) : accounts[0];
  const account = target?.id;
  const month = useMonth();
  const [scope, setScope] = useState<Id | undefined>();
  const [byMonth, setByMonth] = useState(false);
  const [mode, setMode] = useState<'import' | 'export'>('import');
  const pendingFile = useRef<string | null>(null);
  useEffect(() => () => {
    if (pendingFile.current) discard(pendingFile.current);
  }, []);
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'save' | 'share' | 'import' | 'check' | null>(null);

  const runExport = async (action: 'save' | 'share') => {
    setBusy(action);
    try {
      const { File, Paths, Directory } = await fileSystem().catch(() => { throw new Error(NEEDS_BUILD); });
      const { csv, count } = await exportCsv(ctx, { accountId: scope, period: byMonth ? month.period : undefined });
      if (!count) return snack('No transactions match this export.');
      const stamp = byMonth ? formatLocalDate(month.period.from).slice(0, 7) : 'all';
      const name = `kharcha-${stamp}-${Date.now()}.csv`;
      if (action === 'save') {
        const dir = await Directory.pickDirectoryAsync();
        const file = dir.createFile(name, 'text/csv');
        await file.write(csv);
        snack(`Saved ${count} transactions to ${name}`);
      } else {
        const sharing = await shareSheet();
        if (!await sharing.isAvailableAsync()) return snack('Sharing is unavailable. Save the CSV instead.');
        const file = new File(Paths.cache, name);
        try {
          file.create();
          await file.write(csv);
          await sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: 'Export transactions' });
        } finally {
          discard(file.uri);
        }
      }
    } catch (e) {
      if (errorCode(e) !== 'ERR_PICKER_CANCELLED') snack(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setBusy(null);
    }
  };

  const showRows = async (name: string, rows: ImportRow[], skipped = 0) => {
    if (!rows.length || !account) {
      setStep({ kind: 'idle' });
      snack(skipped ? `No importable payments. Skipped ${skipped} rows.` : 'No payments found. Choose a CSV or a text-based PDF with dated amounts.');
      return;
    }
    // Validate the complete total before rendering any selection.
    sumMinor(rows.map((r) => minor(r.amountMinor)));
    const recorded = await findAlreadyRecorded(ctx, account, rows);
    setStep({ kind: 'preview', name, rows, skipped, include: rows.map((r, i) => !recorded.has(i) && !r.uncertain), recorded });
  };

  const readPdf = async (uri: string, name: string, pw: string | null) => {
    if (!PdfText) {
      discard(uri);
      setStep({ kind: 'idle' });
      snack('PDF import needs a newer build of the app.');
      return;
    }
    setPassword('');
    setStep({ kind: 'reading' });
    try {
      const { text, pages } = await PdfText.extractText(uri, pw);
      if (pages > 200) throw new Error('Split the PDF into files of 200 pages or fewer.');
      discard(uri);
      setPassword('');
      await showRows(name, rowsFromStatementText(text));
    } catch (e) {
      if (errorCode(e) === 'ERR_PDF_PASSWORD') {
        setStep({ kind: 'password', uri, name, wrong: pw !== null });
        return;
      }
      discard(uri);
      setStep({ kind: 'idle' });
      snack(e instanceof Error ? e.message : 'Could not read that PDF.');
    }
  };

  const pick = async () => {
    if (!account) return snack('Choose an active account first.');
    setAccountId(account);
    setStep({ kind: 'reading' });
    let DocumentPicker: typeof import('expo-document-picker');
    let File: typeof import('expo-file-system').File;
    try {
      [DocumentPicker, { File }] = await Promise.all([documentPicker(), fileSystem()]);
    } catch {
      setStep({ kind: 'idle' });
      snack(NEEDS_BUILD);
      return;
    }
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel'],
      copyToCacheDirectory: true,
    }).catch(() => {
      snack('Could not open the file picker.');
      return null;
    });
    if (!res || res.canceled || !res.assets[0]) return setStep({ kind: 'idle' });
    const { uri, name, mimeType } = res.assets[0];
    pendingFile.current = uri;
    if (mimeType === 'application/pdf' || name.toLowerCase().endsWith('.pdf')) {
      await readPdf(uri, name, null);
      return;
    }
    setStep({ kind: 'reading' });
    try {
      const file = new File(uri);
      if (file.size > 5 * 1024 * 1024) throw new Error('Split the CSV into files under 5 MB.');
      const text = await file.text();
      discard(uri);
      const parsed = parseStatementCsv(text);
      await showRows(name, parsed.rows, parsed.skipped);
    } catch (e) {
      discard(uri);
      setStep({ kind: 'idle' });
      snack(e instanceof Error ? e.message : 'Could not read that file.');
    }
  };

  const update = (fn: (s: Extract<Step, { kind: 'preview' }>) => Extract<Step, { kind: 'preview' }>) =>
    setStep((s) => (s.kind === 'preview' ? fn(s) : s));

  const flip = async (i: number) => {
    if (!account || step.kind !== 'preview' || busy) return;
    setBusy('check');
    try {
      const rows = [...step.rows];
      const row = rows[i]!;
      rows[i] = { ...row, direction: row.direction === 'debit' ? 'credit' : 'debit', uncertain: false, category: undefined };
      const recorded = await findAlreadyRecorded(ctx, account, rows);
      update((s) => ({ ...s, rows, recorded, include: s.include.map((v, j) => j === i ? !recorded.has(j) : v && (!recorded.has(j) || s.recorded.has(j))) }));
    } catch {
      snack('Could not check for duplicates. The direction was unchanged.');
    } finally {
      setBusy(null);
    }
  };

  const runImport = async () => {
    if (step.kind !== 'preview' || !account) return;
    const chosen = step.rows.filter((_, i) => step.include[i]);
    setBusy('import');
    const r = await act(async (c) => {
      const fresh = await findAlreadyRecorded(c, account, step.rows);
      if (step.include.some((v, i) => v && fresh.has(i) && !step.recorded.has(i))) {
        update((s) => ({ ...s, recorded: fresh, include: s.include.map((v, i) => v && !fresh.has(i)) }));
        throw new Error('New matching payments arrived. Check the updated selection.');
      }
      return importRows(c, account, chosen, step.name);
    });
    setBusy(null);
    if (r.ok) {
      setStep({ kind: 'idle' });
      snack(`Imported ${r.value} transaction${r.value === 1 ? '' : 's'}`);
    } else snack(r.error);
  };

  if (step.kind === 'preview' && !target) {
    return (
      <Screen header={<TopBar title="Review statement" />}>
        <ErrorState message="That account is no longer active. Choose another account and reopen the file." onRetry={() => { setAccountId(null); setStep({ kind: 'idle' }); }} />
      </Screen>
    );
  }

  if (step.kind === 'preview' && target) {
    const chosen = step.rows.filter((_, i) => step.include[i]);
    const total = (direction: ImportRow['direction']) => formatMinor(sumMinor(chosen.filter((r) => r.direction === direction).map((r) => minor(r.amountMinor))));
    const safeRows = step.rows.map((r, i) => !step.recorded.has(i) && !r.uncertain);
    const cancel = () => setStep({ kind: 'idle' });
    return (
      <Screen scroll={false} testID="data-screen" header={<TopBar title="Review statement" onBack={busy ? () => {} : cancel} />}
        footer={
          <View style={styles.footer}>
            <Txt variant="caption" align="center">{`Out ${total('debit')}  ·  In ${total('credit')}`}</Txt>
            <Button label={chosen.length ? `Import ${chosen.length} of ${step.rows.length}` : 'Nothing selected'}
              disabled={!chosen.length || !!busy} busy={busy === 'import'} haptics="confirm" onPress={() => void runImport()} testID="import-confirm" />
            <Button kind="quiet" label="Cancel" disabled={!!busy} onPress={cancel} />
          </View>
        }>
        <FlatList
          data={step.rows} initialNumToRender={10} maxToRenderPerBatch={12} windowSize={7}
          keyExtractor={(_, i) => String(i)}
          ListHeaderComponent={
            <View style={styles.block}>
              <Txt variant="label" numberOfLines={2}>{step.name}</Txt>
              <Txt variant="bodyStrong">{step.rows[0]?.sourceAccount ? `${step.rows[0].sourceAccount} → ` : ''}{accountLabel(target)}</Txt>
              <Txt variant="caption" tone="inkSoft">{step.recorded.size} possible duplicates · {step.rows.filter((r) => r.uncertain).length} guessed directions. Both start unchecked. Tap IN or OUT to switch direction.</Txt>
              {step.skipped ? <Txt variant="caption" tone="review">{step.skipped} CSV rows skipped. Check for invalid values, transfers, refunds or excluded entries.</Txt> : null}
              <Txt variant="caption" tone="inkMuted">Money out becomes spending and money in becomes income. Leave transfers and refunds unchecked.</Txt>
              <View style={styles.chips}>
                <Button kind="quiet" label="Select suggested" disabled={!!busy} onPress={() => update((s) => ({ ...s, include: safeRows }))} />
                <Button kind="quiet" label="Clear" disabled={!!busy} onPress={() => update((s) => ({ ...s, include: s.rows.map(() => false) }))} />
              </View>
            </View>
          }
          ItemSeparatorComponent={Rule}
          renderItem={({ item, index }) => (
            <PreviewRow row={item} included={step.include[index]!} recorded={step.recorded.has(index)}
              onToggle={() => !busy && update((s) => ({ ...s, include: s.include.map((v, i) => i === index ? !v : v) }))}
              onFlip={() => void flip(index)} />
          )}
        />
      </Screen>
    );
  }

  return (
    <Screen header={<TopBar title="Import and export" />} testID="data-screen">
      {step.kind === 'idle' ? (
        <SummaryCard
          subject="files"
          style={styles.banner}
          heading={
            <>
              <Txt variant="title" color={scenic.text}>{mode === 'import' ? 'Add a statement' : 'Save a copy'}</Txt>
              <Txt variant="caption" color={scenic.secondary}>
                {mode === 'import' ? 'Review a PDF or CSV before adding payments.' : 'Choose which transactions to include in your CSV.'}
              </Txt>
            </>
          }
        >
          <View style={styles.modes}>
            {(['import', 'export'] as const).map((option) => (
              <Tap key={option} accessibilityRole="button" accessibilityState={{ selected: mode === option }}
                disabled={!!busy} haptics="selection" onPress={() => setMode(option)}
                style={[styles.mode, { backgroundColor: mode === option ? scenic.text : scenic.glass }]}>
                <Txt variant="label" color={mode === option ? scenic.shade : scenic.text}>{option === 'import' ? 'Import' : 'Export'}</Txt>
              </Tap>
            ))}
          </View>
        </SummaryCard>
      ) : null}
      {lookups.status === 'error' ? <ErrorState message={lookups.error} onRetry={lookups.reload} /> :
        lookups.status === 'loading' ? <LoadingRows rows={3} /> : mode === 'export' ? (
          <>
            <SectionHead title="Transactions to export" />
            <Card style={styles.block}>
              <Txt variant="label">Account</Txt>
              <View style={styles.chips}>
                <Chip label="All accounts" selected={!scope} onPress={() => !busy && setScope(undefined)} />
                {[...lookups.data.accounts.values()].map((a) => (
                  <Chip key={a.id} label={accountLabel(a)} selected={scope === a.id} onPress={() => !busy && setScope(a.id)} />
                ))}
              </View>
              <Rule />
              <Txt variant="label">Period</Txt>
              <View style={styles.chips}>
                <Chip label="All time" selected={!byMonth} onPress={() => !busy && setByMonth(false)} />
                <Chip label="One month" selected={byMonth} onPress={() => !busy && setByMonth(true)} />
              </View>
              {byMonth ? <MonthSwitcher period={month.period} onPrev={month.prev} onNext={month.next} canNext={month.canNext} /> : null}
            </Card>
            <SectionHead title="CSV file" />
            <Card style={styles.block}>
              <Txt variant="caption" tone="inkSoft">Includes dates, amounts, accounts, categories, payees and notes. For reimport, export one account at a time. Only expenses and income can be imported.</Txt>
              <View style={styles.warn}>
                <Icon name="warning" size={18} color={palette.review} />
                <Txt variant="caption" tone="review" style={styles.flex}>Anyone with this unencrypted file can read it. Choose a private folder or a trusted app.</Txt>
              </View>
              <Button label="Save CSV to folder" busy={busy === 'save'} disabled={!!busy} onPress={() => void runExport('save')} testID="export-csv" />
              <Button kind="secondary" label="Share CSV" busy={busy === 'share'} disabled={!!busy} onPress={() => void runExport('share')} />
            </Card>
          </>
        ) : !accounts.length ? (
          <Card style={styles.block}>
            <Txt>Add an account to import a statement.</Txt>
            <Button label="Add an account" onPress={() => router.push('/account/new')} />
          </Card>
        ) : step.kind === 'idle' ? (
          <>
            <SectionHead title="Import into" />
            <View style={styles.chips}>
              {accounts.map((a) => (
                <Chip key={a.id} label={accountLabel(a)} selected={account === a.id} onPress={() => setAccountId(a.id)} />
              ))}
            </View>
            <SectionHead title="Bank or wallet statement" />
            <Card style={styles.block}>
              <Txt variant="body" tone="inkSoft">Choose a CSV or text-based PDF. Review payments and possible duplicates before saving.</Txt>
              <Txt variant="caption" tone="inkMuted">Use Gregorian dates and NPR amounts. CSV files need a date and an amount or debit and credit columns. Scanned PDFs need conversion to text first.</Txt>
              <Button label="Choose a file" icon="plus" onPress={() => void pick()} testID="import-pick" />
            </Card>
            <Button kind="quiet" label="Import past SMS alerts" icon="sms" onPress={() => router.push('/messages')} />
          </>
        ) : step.kind === 'password' ? (
          <Card style={styles.block}>
            <Txt>{step.name} is password protected.</Txt>
            <Field label="PDF password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none"
              error={step.wrong ? 'That password did not open the PDF.' : null} hint="Used on this phone only. The password is never saved." />
            <Button label="Open" disabled={!password} onPress={() => void readPdf(step.uri, step.name, password)} />
            <Button kind="quiet" label="Cancel" onPress={() => { discard(step.uri); setPassword(''); setStep({ kind: 'idle' }); }} />
          </Card>
        ) : <LoadingRows rows={3} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { gap: space.md, marginTop: space.sm },
  banner: { marginBottom: space.md },
  modes: { flexDirection: 'row', gap: space.sm },
  mode: { flex: 1, padding: space.sm, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
  warn: { flexDirection: 'row', gap: space.sm, marginVertical: space.md, alignItems: 'flex-start' },
  footer: { paddingHorizontal: space.xl, paddingTop: space.sm, gap: space.xs },
  previewRow: { flexDirection: 'row', alignItems: 'center', paddingRight: space.xs },
  previewMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, paddingLeft: space.xs, paddingRight: space.sm },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  flip: { minHeight: 44, minWidth: 48, paddingHorizontal: space.sm, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
