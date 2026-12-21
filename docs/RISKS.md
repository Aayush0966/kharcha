# Known limits

## Reading alerts

- Global IME and Laxmi Sunrise SMS are read by exact layouts, taken from one
  user's messages. Any other wording, and every app notification, is read by
  general keyword rules, which can miss a message or misread it.
- Only Global IME, Laxmi Sunrise, eSewa and Khalti are read automatically.
- Amounts without a currency marker are ignored on purpose. Only NPR works.
- Split delivery of one long SMS across broadcasts is not reassembled.

## Widgets

- New alerts are added to the ledger only while Kharcha is open. Until then the
  budget widget says how many are waiting.
- A budget is set month by month, so on the 1st the widget shows what was
  spent until a new one is set.

## Reading receipts

- Tested against the layouts of eSewa "Send Money" and Khalti "Scan and Pay".
  Other layouts are read by their labels and go to the review screen when a
  field is missing.
- Screenshots always go to the review screen, because a digit can be misread.
  They have been tested with made-up text positions only, not a real picture.
- A wallet transfer looks the same to sender and receiver. Kharcha needs the
  user's number (Phones and SIMs) to know which side they are on.

## Matching payments

- A bank payment that names eSewa can be treated as a load into the user's own
  wallet. It is marked probable and can be undone in Review.
- A typed entry and an alert merge on account, amount and direction within 36
  hours, so two equal payments can be merged.
- Months are Gregorian, in Nepal time.

## Safety

- There is no full backup. If the phone is lost, reset or its Keystore is
  damaged, the ledger cannot be recovered. CSV export is the only copy.
- There is no app lock. Anyone holding the unlocked phone can open Kharcha.
- Google Play restricts SMS permissions. Kharcha has not applied for approval.

## Verification

Host tests cover the engine, storage, receipts, parser and main screens. SMS
delivery, notification access, the share sheet, Keystore and SQLCipher need
checking on a real phone for each release.
