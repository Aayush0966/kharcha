import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { AccountKind, Id, Institution } from '../../domain/models';
import { parseAmountToMinor } from '../../domain/money';
import { createAccount } from '../../services/ledger';
import { useLedgerAction, useLedgerQuery } from '../../state/useLedgerQuery';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Spot } from '../../ui/Postcard';
import { Field } from '../../ui/Field';
import { SectionHead } from '../../ui/Rule';
import { LoadingRows } from '../../ui/States';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';
import { loadLookups } from '../loaders';

const KINDS: { kind: Exclude<AccountKind, 'other'>; label: string; inst: Institution['kind'] | null }[] = [
  { kind: 'bank_account', label: 'Bank account', inst: 'bank' },
  { kind: 'wallet', label: 'Wallet', inst: 'wallet' },
  { kind: 'cash', label: 'Cash', inst: 'cash' },
  { kind: 'card', label: 'Card', inst: 'bank' },
];

/**
 * Creates an owned account. Institution profiles carry names only (no
 * verified sender IDs), so choosing one never implies message formats.
 */
export function AccountForm({ onCreated, suggested }: {
  onCreated: (id: Id) => void;
  suggested?: { kind: 'bank_account' | 'wallet'; institutionId: Id };
}) {
  const { palette, look } = useTheme();
  const act = useLedgerAction();
  const q = useLedgerQuery(loadLookups, [], 'lookups');
  const [kind, setKind] = useState<AccountKind>(suggested?.kind ?? 'bank_account');
  const [institutionId, setInstitutionId] = useState<Id | null>(suggested?.institutionId ?? null);
  const [filter, setFilter] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [name, setName] = useState('');
  const [hint, setHint] = useState('');
  const [opening, setOpening] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const instKind = KINDS.find((k) => k.kind === kind)?.inst ?? null;
  const options = useMemo(() => {
    if (!q.data || !instKind) return [];
    const f = filter.trim().toLowerCase();
    return [...q.data.institutions.values()].filter(
      (i) => i.kind === instKind && (!f || i.name.toLowerCase().includes(f) || i.aliases.some((a) => a.includes(f))),
    );
  }, [q.data, instKind, filter]);

  if (q.status !== 'ready') return <LoadingRows rows={3} />;
  const chosen = institutionId ? q.data.institutions.get(institutionId) : undefined;

  const submit = async () => {
    const e: Record<string, string> = {};
    const finalName = name.trim() || chosen?.name || (kind === 'cash' ? 'Cash' : '');
    if (!finalName) e.name = 'Give the account a name';
    if (hint && !/^\d{2,4}$/.test(hint)) e.hint = 'Only the last 2 to 4 digits';
    const openingMinor = opening.trim() ? parseAmountToMinor(opening) : 0;
    if (openingMinor === null) e.opening = 'Not a valid amount';
    setErrors(e);
    if (Object.keys(e).length || openingMinor === null) return;
    setBusy(true);
    const r = await act((ctx) =>
      createAccount(ctx, {
        name: finalName,
        kind,
        institutionId: kind === 'cash' ? (chosen?.id ?? null) : institutionId,
        numberHint: hint || null,
        openingBalanceMinor: openingMinor,
      }),
    );
    setBusy(false);
    if (r.ok) {
      setName('');
      setHint('');
      setOpening('');
      setInstitutionId(null);
      onCreated(r.value.id);
    } else setErrors({ form: r.error });
  };

  return (
    <View testID="account-form">
      <View style={styles.kinds} accessibilityRole="radiogroup" accessibilityLabel="Account type">
        {KINDS.map((k) => (
          <Tap
            key={k.kind}
            accessibilityRole="radio"
            accessibilityLabel={k.label}
            accessibilityState={{ checked: kind === k.kind }}
            haptics="selection"
            style={[styles.kind, {
              borderRadius: look.radius.control,
              backgroundColor: kind === k.kind ? palette.selected : palette.raised,
              borderColor: kind === k.kind ? palette.accent : palette.rule,
            }]}
            onPress={() => {
              setKind(k.kind);
              setFilter('');
              setExpanded(false);
              setInstitutionId(null);
            }}
            testID={`kind-${k.kind}`}
          >
            <Spot subject={k.kind === 'bank_account' ? 'bank' : k.kind} size={44} />
            <Txt variant="label" style={styles.flex} tone={kind === k.kind ? 'accent' : 'ink'}>{k.label}</Txt>
          </Tap>
        ))}
      </View>
      {instKind && kind !== 'cash' ? (
        <>
          <SectionHead title={kind === 'wallet' ? 'Which wallet' : 'Which bank'} />
          {chosen ? (
            <Tap accessibilityRole="button" accessibilityLabel={`${chosen.name}, change`} onPress={() => setInstitutionId(null)} style={[styles.chosen, { borderColor: palette.ink, borderRadius: look.radius.control }]}>
              <Txt variant="bodyStrong" style={styles.flex}>
                {chosen.name}
              </Txt>
              <Txt variant="label" tone="accent">
                Change
              </Txt>
            </Tap>
          ) : (
            <>
              <Field label="Search by name" value={filter} onChangeText={setFilter} placeholder={kind === 'wallet' ? 'eSewa, Khalti…' : 'Nabil, Global IME…'} testID="institution-filter" />
              <View style={styles.options}>
                {(expanded || filter ? options : options.slice(0, 4)).map((i) => (
                  <Tap
                    key={i.id}
                    accessibilityRole="button"
                    onPress={() => setInstitutionId(i.id)}
                    haptics="selection"
                    pressTint
                    pressScale={1}
                    style={styles.option}
                    testID={`inst-${i.id}`}
                  >
                    <Txt variant="body">{i.name}</Txt>
                  </Tap>
                ))}
                {!expanded && !filter && options.length > 4 && <Button kind="quiet" label={`Show all ${options.length}`} onPress={() => setExpanded(true)} />}
                <Txt variant="caption" tone="inkMuted">
                  Not listed? Leave it empty and just name the account.
                </Txt>
              </View>
            </>
          )}
        </>
      ) : null}
      <Field label="Name" value={name} onChangeText={setName} placeholder={chosen?.name ?? (kind === 'cash' ? 'Cash' : 'e.g. Salary account')} error={errors.name} testID="account-name" />
      {kind !== 'cash' ? (
        <Field
          label="Last digits (optional)"
          value={hint}
          onChangeText={(t) => setHint(t.replace(/\D/g, '').slice(0, 4))}
          keyboardType="number-pad"
          mono
          error={errors.hint}
          hint="Only the last 2–4 digits, to tell similar accounts apart. Never the full number."
          testID="account-hint"
        />
      ) : null}
      <Field label="Current balance (optional)" value={opening} onChangeText={setOpening} keyboardType="decimal-pad" mono error={errors.opening} />
      {errors.form ? (
        <Txt variant="body" tone="danger" accessibilityRole="alert">
          {errors.form}
        </Txt>
      ) : null}
      <Button label="Save account" stretch icon="check" onPress={submit} busy={busy} testID="create-account" />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  kind: { width: '48%', flexDirection: 'row', gap: space.xs, alignItems: 'center', padding: space.sm, borderWidth: 1.5 },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  options: { marginBottom: space.sm },
  option: { justifyContent: 'center', paddingHorizontal: space.xs },
  chosen: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, paddingHorizontal: space.md, marginVertical: space.sm },
});
