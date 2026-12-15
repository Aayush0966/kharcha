import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { NativeSimSuggestion } from '../../../modules/kharcha-sms-parser';
import type { Carrier, PhoneNumber } from '../../domain/models';
import { fingerprintPhone } from '../../parser/native';
import { addPhone, removePhone, updatePhone } from '../../services/manage';
import { useLedgerAction, useLedgerQuery } from '../../state/useLedgerQuery';
import { useMotion } from '../../theme/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Field } from '../../ui/Field';
import { Icon } from '../../ui/Icon';
import { Rule } from '../../ui/Rule';
import { LoadingRows } from '../../ui/States';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';
import { repos } from '../../storage/repositories';

export const CARRIER_LABEL: Record<Carrier, string> = { ntc: 'Nepal Telecom', ncell: 'Ncell', other: 'Other' };

export function phoneLabel(p: PhoneNumber): string {
  return [p.label, p.simSlot ? `SIM ${p.simSlot}` : null, CARRIER_LABEL[p.carrier], p.numberHint ? `··${p.numberHint}` : null]
    .filter(Boolean)
    .join(' · ');
}

/** Phones and SIMs the user carries. Last digits only; never the full number. */
export function PhoneEditor({ editing, onEditing, suggested }: {
  editing?: boolean;
  onEditing?: (value: boolean) => void;
  suggested?: NativeSimSuggestion;
}) {
  const { palette } = useTheme();
  const m = useMotion();
  const act = useLedgerAction();
  const q = useLedgerQuery((ctx) => repos(ctx.db).phones.list(), []);
  const [existing, setExisting] = useState<PhoneNumber>();
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const adding = editing ?? open;
  const setAdding = (open: boolean) => { setOpen(open); onEditing?.(open); };
  const [label, setLabel] = useState('');
  const [carrier, setCarrier] = useState<Carrier>(suggested?.carrier ?? 'ntc');
  const [slot, setSlot] = useState<1 | 2 | null>(suggested?.slot ?? 1);
  const [hint, setHint] = useState(suggested?.numberHint ?? '');
  const [error, setError] = useState<string | null>(null);

  const edit = (phone?: PhoneNumber) => {
    setExisting(phone);
    setLabel(phone?.label ?? '');
    setCarrier(phone?.carrier ?? 'ntc');
    if (phone) setSlot(phone.simSlot);
    setHint(phone?.numberHint ?? '');
    setError(null);
    setAdding(true);
  };

  const save = async () => {
    if (saving) return;
    const digits = hint.replace(/^977(?=\d{10}$)/, '');
    const full = /^9[678]\d{8}$/.test(digits);
    if (digits && !full && !/^\d{2,4}$/.test(digits)) return setError('Enter a Nepal mobile number or the last 2–4 digits.');
    setSaving(true);
    const r = await act(async (ctx) => {
      const numberFingerprint = full ? await fingerprintPhone(digits)
        : suggested?.numberHint === digits ? suggested.numberFingerprint : null;
      if (full && !numberFingerprint) throw new Error('Update the Android app to enable exact matching, or enter just the last four digits.');
      const input = {
        label: label || (slot ? `SIM ${slot}` : 'My phone'), carrier, simSlot: slot,
        numberHint: digits.slice(-4) || null, numberFingerprint,
      };
      if (existing) return updatePhone(ctx, existing.id, input);
      return addPhone(ctx, input, suggested && suggested.slot === slot ? suggested.subscriptionId : null);
    });
    setSaving(false);

    if (!r.ok) return setError(r.error);
    setError(null);
    setLabel('');
    setHint('');
    setSlot(slot === 1 ? 2 : null);
    setAdding(false);
  };

  if (q.status !== 'ready') return <LoadingRows rows={2} />;
  return (
    <View testID="phone-editor">
      {!adding && q.data.map((p) => (
        <Animated.View key={p.id} layout={m.listLayout} entering={m.enter} exiting={m.exit}>
          <View style={styles.row}>
            <Icon name="phone" color={palette.inkSoft} />
            <Txt variant="body" style={styles.flex}>
              {phoneLabel(p)}
            </Txt>
            {editing === undefined && (
              <Tap accessibilityRole="button" accessibilityLabel={`Edit ${p.label}`} onPress={() => edit(p)} style={styles.icon}>
                <Icon name="edit" size={18} color={palette.inkSoft} />
              </Tap>
            )}
            <Tap accessibilityRole="button" accessibilityLabel={`Remove ${p.label}`} onPress={() => act((ctx) => removePhone(ctx, p.id))} style={styles.icon}>
              <Icon name="trash" size={20} color={palette.inkMuted} />
            </Tap>
          </View>
          <Rule />
        </Animated.View>
      ))}
      {adding ? (
        <Animated.View entering={m.enter} style={styles.form}>
          <Field label="Name" value={label} onChangeText={setLabel} placeholder={slot ? `SIM ${slot}` : 'Work phone'} testID="phone-label" />
          <Txt variant="caption" tone="inkSoft">
            Network
          </Txt>
          <View style={styles.chips}>
            {(Object.keys(CARRIER_LABEL) as Carrier[]).map((c) => (
              <Chip key={c} label={CARRIER_LABEL[c]} selected={carrier === c} onPress={() => setCarrier(c)} />
            ))}
          </View>
          <Txt variant="caption" tone="inkSoft">
            SIM slot
          </Txt>
          <View style={styles.chips}>
            <Chip label="SIM 1" selected={slot === 1} onPress={() => setSlot(1)} />
            <Chip label="SIM 2" selected={slot === 2} onPress={() => setSlot(2)} />
            <Chip label="Another phone" selected={slot === null} onPress={() => setSlot(null)} />
          </View>
          <Field
            label="Mobile number or last digits (optional)"
            value={hint}
            onChangeText={(t) => setHint(t.replace(/\D/g, '').slice(0, 13))}
            keyboardType="number-pad"
            mono
            hint="Use all 10 digits for exact wallet matching. Kharcha saves a secure fingerprint and the last four digits."
            error={error}
            testID="phone-hint"
          />
          <View style={styles.chips}>
            <Button label="Save SIM" icon="check" busy={saving} onPress={save} testID="save-phone" />
            <Button kind="quiet" label="Cancel" disabled={saving} onPress={() => { setHint(''); setAdding(false); }} />
          </View>
        </Animated.View>
      ) : (
        <Button kind="secondary" icon="plus" label={q.data.length ? 'Add another' : 'Add a phone or SIM'} onPress={() => edit()} testID="add-phone" />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56 },
  icon: { width: 48, alignItems: 'center', justifyContent: 'center' },
  form: { gap: space.xs, paddingVertical: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
