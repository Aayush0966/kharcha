// Turns banks/*.json into the files the app compiles, after checking them.
//
//   npm run banks          check every bank and update the generated files
//   npm run banks:check    check only; fails if a generated file is out of date
//
// Guide: docs/ADDING_A_BANK.md. No dependencies, so it runs with Node alone.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BANKS = join(ROOT, 'banks');
const PARSER = join(ROOT, 'modules/kharcha-sms-parser');
const OUT = {
  kotlin: join(PARSER, 'parser-core/src/main/kotlin/np/kharcha/smsparser/providers/GeneratedProviders.kt'),
  typescript: join(ROOT, 'src/institutions/supported.generated.ts'),
  manifest: join(PARSER, 'android/src/main/AndroidManifest.xml'),
};

/** What each {placeholder} may stand for. `field` ones reach the app; the rest are skipped. */
const PLACEHOLDERS = {
  amount: { field: true, pattern: '([0-9][0-9,]*(?:\\.[0-9]{1,2})?)' },
  fee: { field: true, pattern: '([0-9][0-9,]*(?:\\.[0-9]{1,2})?)' },
  balance: { field: true, pattern: '([0-9][0-9,]*(?:\\.[0-9]{1,2})?)' },
  account: { field: true, pattern: '([X*#•0-9][X*#•0-9-]{1,24})' },
  phone: { field: true, pattern: '((?:\\+?977[- ]?)?(?:9[678][0-9]{8}|(?:9[678])?[X*#•]{2,8}-?[0-9]{4}))' },
  reference: { field: true, pattern: '([A-Z0-9][A-Z0-9_-]{2,62}[A-Z0-9])' },
  payee: { field: true, pattern: '(.{2,60}?)' },
  remarks: { field: true, pattern: '(.{0,160}?)' },
  date: { field: false, pattern: '.{4,40}?' },
  skip: { field: false, pattern: '.{0,60}?' },
};
const KIND_DIRECTION = {
  payment: 'DEBIT', debit: 'DEBIT', transfer_out: 'DEBIT', fee: 'DEBIT',
  credit: 'CREDIT', transfer_in: 'CREDIT', refund: 'CREDIT', reversal: 'CREDIT',
};
const CHANNELS = ['atm', 'pos', 'qr', 'interbank', 'wallet', 'online'];
const SAMPLE_FIELDS = ['amount', 'account', 'payee', 'phone', 'reference', 'fee', 'balance'];

/** Same steps as TextNormalizer.kt, which prepares a real message before it is read. */
export function normalize(text) {
  return text
    .normalize('NFKC')
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966))
    .replace(/\s+/g, ' ')
    .replace(/(?:रु|रू)\.?\s*/g, 'NPR ')
    .replace(/\b(?:NPR|NRs|Rs)\b\.?\s*/gi, 'NPR ')
    .replace(/(\d)\s*\/-/g, '$1');
}

/** "debited by NPR {amount}" → { pattern, fields: ['amount'] }. Throws a readable message. */
export function compileFormat(message) {
  const parts = message.trim().replace(/[\s.!]+$/, '').replaceAll('}/-', '}').split(/(\{[^{}]*\})/);
  const fields = [];
  let pattern = '^\\s*';
  let skips = 0;
  let afterPlaceholder = false;
  for (const part of parts) {
    if (part === '') continue;
    const name = /^\{(.*)\}$/.exec(part)?.[1];
    if (name === undefined) {
      pattern += normalize(part).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*');
      afterPlaceholder = false;
      continue;
    }
    const known = PLACEHOLDERS[name];
    if (!known) throw new Error(`{${name}} is not a placeholder. Use one of ${Object.keys(PLACEHOLDERS).map((p) => `{${p}}`).join(', ')}`);
    if (afterPlaceholder) throw new Error(`${part} directly follows another placeholder; there must be some text between them`);
    if (known.field && fields.includes(name)) throw new Error(`${part} appears twice; use {skip} for the one that is not needed`);
    if (known.field) fields.push(name);
    else if (++skips > 5) throw new Error('at most five {skip} and {date} parts are allowed');
    pattern += known.pattern;
    afterPlaceholder = true;
  }
  if (!fields.includes('amount')) throw new Error('{amount} is missing');
  return { pattern: `${pattern}[\\s.!]*$`, fields };
}

/** Numbers and words that suggest a real person's message was pasted in. */
export function privacyProblems(message) {
  const problems = [];
  for (const run of message.match(/\d[\d-]{5,}\d/g) ?? []) {
    if (/^\d{4}-\d\d-\d\d$/.test(run)) continue;
    const digits = run.replace(/-/g, '');
    if (!digits.includes('0000') && !digits.includes('12345')) {
      problems.push(`"${run}" looks like a real number. Use a made-up one that contains 12345 or 0000`);
    }
  }
  if (/\b(?:otp|pin|code|password)\b\D{0,20}(?!0{4,8}\b)\d{4,8}\b/i.test(message)) problems.push('replace the code with 000000');
  return problems;
}

function checkBank(file, bank, fail) {
  const known = Object.keys(JSON.parse(readFileSync(join(BANKS, 'schema.json'), 'utf8')).properties);
  for (const key of Object.keys(bank)) if (!known.includes(key)) fail(`"${key}" is not a known setting`);
  if (!/^[a-z0-9][a-z0-9-]{1,27}$/.test(bank.id ?? '')) fail('"id" must be lower-case letters, digits and hyphens');
  if (file !== `${bank.id}.json`) fail(`the file must be named ${bank.id}.json`);
  if (typeof bank.name !== 'string' || bank.name.trim() === '') fail('"name" is missing');
  if (bank.type !== 'bank' && bank.type !== 'wallet') fail('"type" must be "bank" or "wallet"');
  if (bank.type === 'wallet' && bank.smsSenders?.length) fail('a wallet is read from its app only; remove "smsSenders"');
  for (const s of bank.smsSenders ?? []) {
    if (!/^[A-Z0-9 _.-]{2,32}$/.test(s) || s.startsWith('APP.')) fail(`sender "${s}" must be upper-case letters, digits, spaces and _ . -`);
    if (/^\d{7,}$/.test(s)) fail(`sender "${s}" is a phone number, not a bank`);
  }
  for (const alias of bank.aliases ?? []) if (alias !== alias.toLowerCase() || alias.length < 3) fail(`alias "${alias}" must be lower case and at least 3 letters`);
  for (const app of bank.apps ?? []) {
    if (!/^[A-Za-z]\w*(\.[A-Za-z]\w*)+$/.test(app.package ?? '')) fail(`"${app.package}" is not an Android package name`);
    if (!app.source?.trim()) fail(`${app.package}: say in "source" where the package name came from`);
    for (const c of app.certificates ?? []) if (!/^[0-9A-F]{64}$/.test(c)) fail(`${app.package}: a certificate must be 64 upper-case hex characters`);
  }
  if (!bank.smsSenders?.length && !bank.apps?.length) fail('add "smsSenders" or "apps", otherwise nothing can be read');

  const formats = [];
  for (const f of bank.formats ?? []) {
    const at = `format "${f.id}"`;
    if (!/^[a-z0-9][a-z0-9-]{1,30}$/.test(f.id ?? '')) fail(`${at}: the id must be lower-case letters, digits and hyphens`);
    if (formats.some((x) => x.id === f.id)) fail(`${at} is listed twice`);
    if (f.kind !== 'wallet_load' && !KIND_DIRECTION[f.kind]) fail(`${at}: "${f.kind}" is not a kind. Use ${[...Object.keys(KIND_DIRECTION), 'wallet_load'].join(', ')}`);
    if (f.channel !== undefined && !CHANNELS.includes(f.channel)) fail(`${at}: "${f.channel}" is not a channel. Use ${CHANNELS.join(', ')}`);
    try {
      // A wallet load leaves a bank and arrives in a wallet.
      const direction = KIND_DIRECTION[f.kind] ?? (bank.type === 'wallet' ? 'CREDIT' : 'DEBIT');
      formats.push({ ...f, ...compileFormat(f.message ?? ''), direction });
    } catch (e) {
      fail(`${at}: ${e.message}`);
    }
  }

  const tested = new Set();
  (bank.samples ?? []).forEach((s, i) => {
    const at = `sample ${i + 1}`;
    for (const p of privacyProblems(s.message ?? '')) fail(`${at}: ${p}`);
    if (s.via === 'app' ? !bank.apps?.length : !bank.smsSenders?.length) fail(`${at}: there is no ${s.via === 'app' ? 'app' : 'SMS sender'} to receive it from`);
    const text = normalize(s.message ?? '').trim();
    const hit = formats.find((f) => new RegExp(f.pattern, 'i').test(text));
    if (s.expect === 'ignored') {
      if (hit && !/otp|pin|password|cvv/i.test(text)) fail(`${at} should be ignored, but format "${hit.id}" reads it`);
      return;
    }
    for (const key of Object.keys(s.expect ?? {})) if (key !== 'format' && !SAMPLE_FIELDS.includes(key)) fail(`${at}: "${key}" cannot be expected`);
    if (!s.expect?.amount) fail(`${at}: say which "amount" is expected`);
    if (!hit) return fail(`${at} matches none of the formats:\n      ${text}`);
    if (hit.id !== s.expect?.format) return fail(`${at} is read by "${hit.id}", not "${s.expect?.format}". Move the more specific format up`);
    tested.add(hit.id);
  });
  for (const f of formats) if (!tested.has(f.id)) fail(`format "${f.id}" has no sample message`);
  return { ...bank, formats };
}

function loadBanks() {
  const errors = [];
  const banks = [];
  for (const file of readdirSync(BANKS).filter((f) => f.endsWith('.json') && f !== 'schema.json').sort()) {
    const fail = (m) => errors.push(`banks/${file}: ${m}`);
    try {
      banks.push(checkBank(file, JSON.parse(readFileSync(join(BANKS, file), 'utf8')), fail));
    } catch (e) {
      fail(e instanceof SyntaxError ? `is not valid JSON (${e.message})` : e.message);
    }
  }
  const owner = new Map();
  for (const b of banks) {
    for (const key of [...(b.smsSenders ?? []).map((s) => `sender ${s}`), ...(b.apps ?? []).map((a) => `app ${a.package}`)]) {
      if (owner.has(key)) errors.push(`banks/${b.id}.json: ${key} already belongs to ${owner.get(key)}`);
      owner.set(key, b.id);
    }
  }
  return { banks, errors };
}

const NOTE = 'Generated from banks/*.json by scripts/banks.mjs. Do not edit; run: npm run banks';
const kt = (s) => JSON.stringify(s).replaceAll('$', '\\$');
const ts = (s) => `'${s.replace(/[\\']/g, '\\$&')}'`;

function kotlin(banks) {
  const list = (type, items, indent) => (items.length ? `${type}(\n${items.map((i) => `${indent}    ${i},\n`).join('')}${indent})` : 'emptyList()');
  const provider = (b) => `        Provider(
            id = ${kt(b.id)},
            displayName = ${kt(b.name)},
            type = ProviderType.${b.type.toUpperCase()},
            smsSenders = ${b.smsSenders?.length ? `setOf(${b.smsSenders.map(kt).join(', ')})` : 'emptySet()'},
            apps = ${list('listOf', (b.apps ?? []).map((a) => `ProviderApp(${kt(a.package)}, setOf(${(a.certificates ?? []).map(kt).join(', ')}))`), '            ')},
            formats = ${list('listOf', b.formats.map((f) => `MessageFormat(
                    id = ${kt(`${b.id}.${f.id}`)},
                    kind = EventKind.${f.kind.toUpperCase()},
                    direction = Direction.${f.direction},
                    channel = ${f.channel ? `Channel.${f.channel.toUpperCase()}` : 'null'},
                    fields = listOf(${f.fields.map((x) => `Field.${x.toUpperCase()}`).join(', ')}),
                    pattern = ${kt(f.pattern)},
                )`), '            ')},
        ),
`;
  return `// ${NOTE}
package np.kharcha.smsparser.providers

import np.kharcha.smsparser.core.Channel
import np.kharcha.smsparser.core.Direction
import np.kharcha.smsparser.core.EventKind
import np.kharcha.smsparser.core.Field
import np.kharcha.smsparser.core.MessageFormat

internal object GeneratedProviders {
    val ALL: List<Provider> = listOf(
${banks.map(provider).join('')}    )
}
`;
}

function typescript(banks) {
  return `// ${NOTE}
import type { InstitutionProfile } from './profiles';

export const SUPPORTED: readonly InstitutionProfile[] = [
${banks.map((b) => `  { id: ${ts(b.id)}, name: ${ts(b.name)}, kind: ${ts(b.type)}, aliases: [${(b.aliases ?? []).map(ts).join(', ')}], senderIds: [${(b.smsSenders ?? []).map(ts).join(', ')}] },\n`).join('')}];
`;
}

function manifest(banks) {
  const packages = banks.flatMap((b) => b.apps ?? []).map((a) => `    <package android:name="${a.package}" />\n`).join('');
  const text = readFileSync(OUT.manifest, 'utf8');
  // Whole lines only: the comment above also mentions <queries>.
  const block = /^ {2}<queries>\n[\s\S]*?^ {2}<\/queries>$/m;
  if (!block.test(text)) throw new Error('AndroidManifest.xml has no <queries> block');
  return text.replace(block, () => `  <queries>\n${packages}  </queries>`);
}

function main(checkOnly) {
  const { banks, errors } = loadBanks();
  if (errors.length > 0) {
    console.error(`${errors.length} problem${errors.length === 1 ? '' : 's'} in the bank files:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
    return 1;
  }
  const stale = Object.entries({ kotlin: kotlin(banks), typescript: typescript(banks), manifest: manifest(banks) }).filter(([key, text]) => {
    let current = '';
    try { current = readFileSync(OUT[key], 'utf8'); } catch { /* not generated yet */ }
    if (current === text) return false;
    if (!checkOnly) writeFileSync(OUT[key], text);
    return true;
  }).map(([key]) => relative(ROOT, OUT[key]));
  if (checkOnly && stale.length > 0) {
    console.error(`Out of date: ${stale.join(', ')}\nRun "npm run banks" and commit the result.`);
    return 1;
  }
  for (const b of banks) console.log(`  ${b.name}: ${b.formats.length} formats, ${b.samples?.length ?? 0} samples`);
  console.log(stale.length > 0 ? `Updated ${stale.join(', ')}` : 'Everything is up to date.');
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main(process.argv.includes('--check'));
