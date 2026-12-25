# Adding a bank or wallet

A bank is one JSON file in [`banks/`](../banks). You copy a message, replace
the parts that change, and add an example. There is no app code to write, and
you do not need Android Studio.

## Steps

1. **Create `banks/<id>.json`.** If the bank is already listed in
   `src/institutions/profiles.ts`, use the same id (Nabil Bank is `nabil`).
   Otherwise pick a short lower-case name.

   ```json
   {
     "$schema": "./schema.json",
     "id": "samplebank",
     "name": "Sample Bank",
     "type": "bank",
     "aliases": ["sample bank", "smplnpka"],
     "smsSenders": ["SAMPLE_ALERT"],
     "formats": [
       {
         "id": "qr-payment",
         "kind": "payment",
         "channel": "qr",
         "message": "Your A/C {account} is debited by NPR {amount} on {date} for QR payment to {payee}. Bal: NPR {balance}"
       }
     ],
     "samples": [
       {
         "message": "Your A/C ##1234 is debited by NPR 1,250.00 on 2026-01-01 for QR payment to Demo Shop. Bal: NPR 5,000.00",
         "expect": { "format": "qr-payment", "amount": "1250.00", "account": "1234", "payee": "Demo Shop", "balance": "5000.00" }
       }
     ]
   }
   ```

2. **Run `npm run banks`.** It checks every bank file, says what is wrong in
   plain words, and writes the files the app compiles. It needs only Node.

3. **Commit everything it changed and open a pull request.** GitHub then runs
   your samples through the real parser on its own.

[`banks/laxmi-sunrise.json`](../banks/laxmi-sunrise.json) is a full example.

## Settings

| Setting | What to write |
| --- | --- |
| `id` | Same as the file name. It is stored on users' phones, so never change it later. |
| `aliases` | Lower-case names *other* banks use for this one in their messages, such as the start of its SWIFT code. Used to recognise transfers between a user's own accounts. |
| `smsSenders` | The sender name at the top of the SMS conversation, copied exactly, in capitals. Leave it out for a wallet: wallets are read from their app only. |
| `apps` | The bank's Android app, if its notifications should be read. `package` is the part after `id=` in its Google Play address; `source` says where you found it and when. |
| `formats` | The message layouts, tried from top to bottom. Put specific ones first and catch-all ones last. |
| `samples` | At least one example for each layout. Use `"expect": "ignored"` for a message that must not be recorded. For a notification, add `"via": "app"`. |

## Placeholders

| Placeholder | Stands for |
| --- | --- |
| `{amount}` | The amount in rupees. Required. |
| `{account}` | The user's own account number, masked or not. Only its last four digits are kept. |
| `{payee}` | Who was paid, or who paid. |
| `{phone}` | The other person's wallet or phone number. |
| `{reference}` | A number unique to this one payment. If you are not sure it is unique, use `{skip}`: two alerts with the same reference and amount count as one payment. |
| `{remarks}` | The bank's free text after "Remarks:". Use it for transfers, where it helps pair both sides. |
| `{fee}`, `{balance}` | A fee, or the balance left. |
| `{date}`, `{skip}` | Anything that changes and is not needed. |

Copy the rest of the message exactly. Capitals, spacing, line breaks and a
final full stop do not matter, and `Rs`, `Rs.` and `NPR` are the same. What
you do not name is never read.

## Kinds

| `kind` | Use it for |
| --- | --- |
| `payment` | Paying a shop, a bill or a QR code. |
| `transfer_out`, `transfer_in` | Money sent to or received from a bank account. |
| `wallet_load` | Loading eSewa, Khalti or another wallet. |
| `debit`, `credit` | Money out or in, when the message does not say why. |
| `refund`, `reversal` | Money coming back. |
| `fee` | A charge by the bank itself. |

## Keep people's details out

Messages in this repository are public, and git never forgets.

- Use **made-up** numbers and names in samples: `9800000000`, `##1234`,
  `Demo Shop`. `npm run banks` rejects a long number unless it contains
  `12345` or `0000`, but it cannot recognise a real name. Check those yourself.
- Never include a real one-time code. Write `000000`.
- Only add layouts you have seen in a real message. Do not guess a sender
  name or a layout, and do not copy one from a forum.

Messages about one-time codes, failed payments and offers are dropped before
any layout is tried, so you do not need to handle them.

## If a message matches no layout

Kharcha falls back to general keyword rules, which find the amount and
direction in most alerts. Your bank therefore works as soon as `smsSenders`
is right. Each layout you add makes it more exact.
