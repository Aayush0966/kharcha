import { noteAppEvent } from '../diagnostics/appLog';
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
import { parseStatementCsv, readStatementBalances, rowsFromStatementText, type CsvAccountBalance, type ImportRow, type StatementBalances } from '../import/statement';
import { exportCsv, commitStatement, matchStatement, type StatementMatch } from '../services/importExport';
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
  | { kind: 'preview'; name: string; skipped: number; rows: ImportRow[]; include: boolean[]; matches: Map<number, StatementMatch>; balances?: StatementBalances; accountBalances?: CsvAccountBalance[]; useOpening: boolean; pdf?: { text: string; pages: number } };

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

const selectable = (match?: StatementMatch) => !match;

function PreviewRow({ row, included, match, onToggle, onFlip }: { row: ImportRow; included: boolean; match?: StatementMatch; onToggle: () => void; onFlip: () => void }) {
  const { palette } = useTheme();
  const saved = match?.kind === 'sms';
  const out = row.direction === 'debit';
  return (
    <View style={styles.previewRow}>
      <Tap
        accessibilityRole="checkbox"
        accessibilityState={{ checked: included || saved, disabled: saved }}
        disabled={saved}
        accessibilityLabel={`${row.description || row.note || 'No description'}, ${formatMinor(minor(row.amountMinor))}, ${formatLocalDate(row.occurredAt)}`}
        onPress={onToggle}
        pressScale={1}
        style={styles.previewMain}
      >
        <View style={[styles.box, { borderColor: included || saved ? palette.accent : palette.ruleStrong, backgroundColor: included || saved ? palette.accent : 'transparent' }]}>
          {included || saved ? <Icon name="check" size={14} color={palette.onAccent} strokeWidth={2.4} /> : null}
        </View>
        <View style={styles.flex}>
          <Txt variant="body" numberOfLines={1} tone={included ? 'ink' : 'inkMuted'}>
            {row.description || row.note || 'No description'}
          </Txt>
          <Txt variant="meta" tone={match?.kind === 'review' ? 'review' : 'inkMuted'}>
            {formatLocalDate(row.occurredAt)}
            {row.sourceAccount ? ` · ${row.sourceAccount}` : ''}
            {row.flow === 'internal_transfer' ? ' · Transfer' : ''}
            {saved ? ' · Matched with SMS' :
              match?.kind === 'review' ? ' · Check match' : match?.kind === 'recorded' ? ' · Already recorded?' : ''}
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
        disabled={saved}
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
      if (!count && csv.trim().split('\n').length < 2) return snack('No transactions match this export.');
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
      if (errorCode(e) !== 'ERR_PICKER_CANCELLED') {
        noteAppEvent('export_failed');
        snack(e instanceof Error ? e.message : 'Export failed.');
      }
    } finally {
      setBusy(null);
    }
  };

  const showRows = async (name: string, rows: ImportRow[], skipped = 0, balances?: StatementBalances, pdf?: { text: string; pages: number }, accountBalances?: CsvAccountBalance[]) => {
    if ((!rows.length && balances?.openingMinor == null && balances?.closingMinor == null && !accountBalances?.length) || !account) {
      setStep({ kind: 'idle' });
      snack(skipped ? `No importable payments. Skipped ${skipped} rows.` : 'No payments found. Choose a CSV or a text-based PDF with dated amounts.');
      return;
    }
    // Validate the complete total before rendering any selection.
    sumMinor(rows.map((r) => minor(r.amountMinor)));
    const matches = await matchStatement(ctx, account, rows);
    setStep({ kind: 'preview', name, rows, skipped, include: rows.map((r, i) => selectable(matches.get(i)) && !r.uncertain),
      matches, balances, pdf, accountBalances, useOpening: false });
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
      await showRows(name, rowsFromStatementText(text), 0, readStatementBalances(text), { text, pages });
    } catch (e) {
      if (errorCode(e) === 'ERR_PDF_PASSWORD') {
        setStep({ kind: 'password', uri, name, wrong: pw !== null });
        return;
      }
      discard(uri);
      setStep({ kind: 'idle' });
      noteAppEvent('pdf_read_failed');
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
      await showRows(name, parsed.rows, parsed.skipped, undefined, undefined, parsed.accounts);
    } catch (e) {
      discard(uri);
      setStep({ kind: 'idle' });
      noteAppEvent('csv_read_failed');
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
      rows[i] = { ...row, direction: row.direction === 'debit' ? 'credit' : 'debit', uncertain: false, category: undefined, flow: undefined };
      const matches = await matchStatement(ctx, account, rows);
      update((s) => ({ ...s, rows, matches, include: s.include.map((v, j) => selectable(matches.get(j)) && (j === i || v)) }));
    } catch {
      snack('Could not check for duplicates. The direction was unchanged.');
    } finally {
      setBusy(null);
    }
  };

  const runImport = async () => {
    if (step.kind !== 'preview' || !account || busy) return;
    setBusy('import');
    const opening = step.useOpening && step.balances?.from != null && step.balances.openingMinor != null
      ? { at: step.balances.from, amountMinor: step.balances.openingMinor } : undefined;
    const r = await act(c => commitStatement(c, account, step.rows, step.include, step.matches, step.name, opening, step.pdf, step.accountBalances));
    setBusy(null);
    if (!r.ok) return snack(/CHECK constraint|Error code|SQLite/i.test(r.error) ? 'Import failed: a row could not be saved. Nothing was added. Try again, or send this file for checking.' : r.error);
    if ('fresh' in r.value) {
      const matches = r.value.fresh;
      update(s => ({ ...s, matches, include: s.include.map((v, i) => v && selectable(matches.get(i))) }));
      snack('Matches changed. Check the updated selection.');
      return;
    }
    setStep({ kind: 'idle' });
    noteAppEvent('statement_saved');
    const { count, saved, skippedDuplicates, openingsApplied } = r.value;
    const suffix = (saved ? ' · ' + saved + ' existing matches saved' : '')
      + (skippedDuplicates ? ' · ' + skippedDuplicates + ' duplicate' + (skippedDuplicates === 1 ? '' : 's') + ' skipped' : '')
      + (openingsApplied ? ' · opening balance restored for ' + openingsApplied + ' account' + (openingsApplied === 1 ? '' : 's') : '')
      + (opening ? ' · opening balance saved' : '');
    snack(count ? 'Imported ' + count + ' transaction' + (count === 1 ? '' : 's') + suffix
      : saved ? saved + ' SMS match' + (saved === 1 ? ' saved' : 'es saved') + (opening ? ' · opening balance saved' : '')
      : opening || openingsApplied ? 'Opening balance saved' + suffix : 'No duplicate transactions added' + suffix);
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
    const balances = step.balances;
    const hasBalances = balances && (balances.openingMinor !== null || balances.closingMinor !== null);
    const alreadySet = target.openingBalanceMinor !== 0 || target.openingBalanceAt !== null;
    const canUseOpening = !alreadySet && balances?.openingMinor != null && balances.from != null && balances.from <= month.now;
    const saveOpening = canUseOpening && step.useOpening;
    const balanced = balances?.openingMinor != null && balances.closingMinor != null && !step.rows.some(r => r.uncertain)
      ? sumMinor(step.rows.map(r => minor(r.direction === 'credit' ? r.amountMinor : -r.amountMinor))) === balances.closingMinor - balances.openingMinor
      : null;
    const matched = [...step.matches.values()].filter(m => m.kind === 'sms').length;
    const saveMatches = [...step.matches.values()].some(m => m.kind === 'sms' && !m.confirmed);
    const check = [...step.matches.values()].filter(m => m.kind === 'review').length;
    const possible = [...step.matches.values()].filter(m => m.kind === 'recorded').length;
    const guessed = step.rows.filter(r => r.uncertain).length;
    const cancel = () => setStep({ kind: 'idle' });
    return (
      <Screen scroll={false} testID="data-screen" header={<TopBar title="Review statement" onBack={busy ? () => {} : cancel} />}
        footer={
          <View style={styles.footer}>
            <Txt variant="caption" align="center">{`Out ${total('debit')}  ·  In ${total('credit')}`}</Txt>
            <Button label={chosen.length ? (saveOpening ? `Import ${chosen.length} + save balance` : `Import ${chosen.length} of ${step.rows.length}`) : saveOpening ? 'Save opening balance' : saveMatches ? 'Save SMS matches' : 'Nothing selected'}
              disabled={(!chosen.length && !saveOpening && !saveMatches && !step.accountBalances?.length) || !!busy} busy={busy === 'import'} haptics="confirm" onPress={() => void runImport()} testID="import-confirm" />
          </View>
        }>
        <FlatList
          data={step.rows} initialNumToRender={10} maxToRenderPerBatch={12} windowSize={7}
          keyExtractor={(_, i) => String(i)}
          ListHeaderComponent={
            <View style={styles.block}>
              <Txt variant="label" numberOfLines={2}>{step.name}</Txt>
              {step.pdf && <Txt variant="caption" tone="inkSoft">Import keeps the full extracted text and all rows encrypted on this phone, including unselected rows. The PDF and password are discarded.</Txt>}
              <Txt variant="bodyStrong">{[...new Set(step.rows.map(r => r.sourceAccount).filter(Boolean))].length > 1
                ? [...new Set(step.rows.map(r => r.sourceAccount).filter(Boolean))].join(' · ')
                : step.rows[0]?.sourceAccount ? `${step.rows[0].sourceAccount} → ${accountLabel(target)}` : accountLabel(target)}</Txt>
              {step.accountBalances?.length ? <Txt variant="caption" tone="inkSoft">Opening balances in this file restore for accounts that do not have one set yet. Rows go to the account named in the file; missing accounts are created.</Txt> : null}
              {hasBalances ? (
                <Card style={styles.balanceCard}>
                  <View style={styles.balanceRow}>
                    {balances.openingMinor !== null ? (
                      <View style={styles.balanceColumn} testID="statement-opening">
                        <Txt variant="caption" tone="inkSoft">Opening balance</Txt>
                        <Txt variant="amountLarge">{formatMinor(minor(balances.openingMinor))}</Txt>
                        {balances.from !== null ? <Txt variant="meta" tone="inkMuted">{formatLocalDate(balances.from)}</Txt> : null}
                      </View>
                    ) : null}
                    {balances.closingMinor !== null ? (
                      <View style={styles.balanceColumn} testID="statement-closing">
                        <Txt variant="caption" tone="inkSoft">Closing balance</Txt>
                        <Txt variant="amountLarge">{formatMinor(minor(balances.closingMinor))}</Txt>
                        {balances.through !== null ? <Txt variant="meta" tone="inkMuted">{formatLocalDate(balances.through)}</Txt> : null}
                      </View>
                    ) : null}
                  </View>
                  {canUseOpening ? (
                    <Tap
                      accessibilityRole="checkbox"
                      accessibilityLabel="Use statement opening balance"
                      accessibilityState={{ checked: step.useOpening, disabled: !!busy }}
                      accessibilityHint="Set the starting balance, not income"
                      disabled={!!busy}
                      onPress={() => update(s => ({ ...s, useOpening: !s.useOpening }))}
                      style={[styles.openingAction, { backgroundColor: palette.accent }]}
                      testID="use-statement-opening"
                    >
                      <Icon name={step.useOpening ? 'check' : 'plus'} size={22} color={palette.onAccent} />
                      <Txt variant="bodyStrong" color={palette.onAccent} style={styles.flex}>
                        {step.useOpening ? 'Opening balance selected' : 'Use as starting balance'}
                      </Txt>
                    </Tap>
                  ) : balances.openingMinor !== null ? (
                    <Txt variant="caption" tone="inkMuted">{alreadySet ? 'Opening balance already set' : 'Statement start date unavailable'}</Txt>
                  ) : null}
                  {balanced !== null ? <Txt variant="caption" tone={balanced ? 'inkSoft' : 'review'}>
                    {balanced ? 'Balances match' : 'Balances don’t match. Check for missing rows.'}
                  </Txt> : null}
                </Card>
              ) : null}
              {matched || check ? <Txt variant="caption" tone={check ? 'review' : 'inkSoft'}>
                {[matched ? matched + ' matched with SMS' : '', check ? check + ' to check' : ''].filter(Boolean).join(' · ')}
              </Txt> : null}
              {possible ? <Txt variant="caption" tone="inkSoft">{possible} possible duplicate{possible === 1 ? '' : 's'} left unchecked</Txt> : null}
              {guessed > 0 ? <Txt variant="caption" tone="review">{guessed} guessed direction{guessed === 1 ? '' : 's'}. Tap IN or OUT to fix.</Txt> : null}
              {step.skipped ? <Txt variant="caption" tone="review">{step.skipped} CSV rows skipped</Txt> : null}
              <Txt variant="caption" tone="inkMuted">Transfers from a Kharcha export keep their flow. Already-recorded rows are skipped.</Txt>
              <View style={styles.chips}>
                <Button kind="quiet" label="Select all" disabled={!!busy} onPress={() => update((s) => ({ ...s, include: s.rows.map((_, i) => selectable(s.matches.get(i))) }))} testID="import-select-all" />
                <Button kind="quiet" label="Clear" disabled={!!busy} onPress={() => update((s) => ({ ...s, include: s.rows.map(() => false) }))} />
              </View>
            </View>
          }
          ItemSeparatorComponent={Rule}
          renderItem={({ item, index }) => (
            <PreviewRow row={item} included={step.include[index]!} match={step.matches.get(index)}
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
              <Txt variant="caption" tone="inkSoft">Includes dates, amounts, accounts, categories, payees, notes and opening balances. One file with all accounts reimports as-is, transfers included; duplicates are skipped.</Txt>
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
              <Txt variant="caption" tone="inkSoft">CSV or text-based PDF · NPR</Txt>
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
  balanceCard: { gap: space.sm },
  balanceRow: { flexDirection: 'row', gap: space.md, flexWrap: 'wrap' },
  balanceColumn: { flex: 1, minWidth: 112, gap: space.xs },
  openingAction: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: 14 },
  previewRow: { flexDirection: 'row', alignItems: 'center', paddingRight: space.xs },
  previewMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, paddingLeft: space.xs, paddingRight: space.sm },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  flip: { minHeight: 44, minWidth: 48, paddingHorizontal: space.sm, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
