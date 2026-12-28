// Generated from banks/*.json by scripts/banks.mjs. Do not edit; run: npm run banks
package np.kharcha.smsparser.providers

import np.kharcha.smsparser.core.Channel
import np.kharcha.smsparser.core.Direction
import np.kharcha.smsparser.core.EventKind
import np.kharcha.smsparser.core.Field
import np.kharcha.smsparser.core.MessageFormat

internal object GeneratedProviders {
    val ALL: List<Provider> = listOf(
        Provider(
            id = "esewa",
            displayName = "eSewa",
            type = ProviderType.WALLET,
            smsSenders = emptySet(),
            apps = listOf(
                ProviderApp("com.f1soft.esewa", setOf()),
            ),
            formats = listOf(
                MessageFormat(
                    id = "esewa.received",
                    kind = EventKind.CREDIT,
                    direction = Direction.CREDIT,
                    channel = Channel.WALLET,
                    fields = listOf(Field.AMOUNT, Field.PAYEE),
                    pattern = "^\\s*.{0,60}?\\.\\s*Dear\\s*.{0,60}?,\\s*You\\s*have\\s*received\\s*NPR\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*from\\s*(.{2,60}?)\\s*in\\s*your\\s*eSewa\\s*account\\.\\s*Thank\\s*you\\.\\s*eSewa[\\s.!]*\$",
                ),
            ),
        ),
        Provider(
            id = "gibl",
            displayName = "Global IME Bank",
            type = ProviderType.BANK,
            smsSenders = setOf("GBIME_ALERT"),
            apps = listOf(
                ProviderApp("com.swifttechnology.globalsmart", setOf()),
            ),
            formats = listOf(
                MessageFormat(
                    id = "gibl.qr-payment",
                    kind = EventKind.PAYMENT,
                    direction = Direction.DEBIT,
                    channel = Channel.QR,
                    fields = listOf(Field.ACCOUNT, Field.AMOUNT),
                    pattern = "^\\s*Dear\\s*user,\\s*Your\\s*account\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*is\\s*debited\\s*by\\s*NPR\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*on\\s*.{4,40}?\\s*by:FonePay:FPQR:.{0,60}?[\\s.!]*\$",
                ),
                MessageFormat(
                    id = "gibl.fonepay-transfer-out",
                    kind = EventKind.TRANSFER_OUT,
                    direction = Direction.DEBIT,
                    channel = Channel.INTERBANK,
                    fields = listOf(Field.ACCOUNT, Field.AMOUNT, Field.REFERENCE),
                    pattern = "^\\s*Dear\\s*user,\\s*Your\\s*account\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*is\\s*debited\\s*by\\s*NPR\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*on\\s*.{4,40}?\\s*by:FonePay:IBFT:([A-Z0-9][A-Z0-9_-]{2,62}[A-Z0-9])[\\s.!]*\$",
                ),
                MessageFormat(
                    id = "gibl.connectips-payment",
                    kind = EventKind.PAYMENT,
                    direction = Direction.DEBIT,
                    channel = Channel.INTERBANK,
                    fields = listOf(Field.ACCOUNT, Field.AMOUNT, Field.PAYEE),
                    pattern = "^\\s*Dear\\s*user,\\s*Your\\s*account\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*is\\s*debited\\s*by\\s*NPR\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*on\\s*.{4,40}?\\s*by:CIPS/(.{2,60}?)/.{0,60}?[\\s.!]*\$",
                ),
                MessageFormat(
                    id = "gibl.wallet-payment",
                    kind = EventKind.PAYMENT,
                    direction = Direction.DEBIT,
                    channel = Channel.WALLET,
                    fields = listOf(Field.PAYEE, Field.AMOUNT, Field.PHONE, Field.ACCOUNT, Field.REFERENCE),
                    pattern = "^\\s*Payment\\s*successful\\s*to\\s*(.{2,60}?)\\s*with\\s*amount\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*and\\s*remarks\\s*MOS/.{0,60}?/((?:\\+?977[- ]?)?(?:9[678][0-9]{8}|(?:9[678])?[X*#•]{2,8}-?[0-9]{4}))/.{0,60}?\\s*From\\s*a/c\\s*:\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*Txn\\s*ID\\s*:\\s*([A-Z0-9][A-Z0-9_-]{2,62}[A-Z0-9])[\\s.!]*\$",
                ),
                MessageFormat(
                    id = "gibl.wallet-payment-app",
                    kind = EventKind.PAYMENT,
                    direction = Direction.DEBIT,
                    channel = Channel.WALLET,
                    fields = listOf(Field.PAYEE, Field.AMOUNT, Field.PHONE, Field.ACCOUNT, Field.REFERENCE),
                    pattern = "^\\s*.{0,60}?\\.\\s*Payment\\s*successful\\s*to\\s*(.{2,60}?)\\s*with\\s*amount\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*and\\s*remarks\\s*MOS/.{0,60}?/((?:\\+?977[- ]?)?(?:9[678][0-9]{8}|(?:9[678])?[X*#•]{2,8}-?[0-9]{4}))/.{0,60}?\\s*From\\s*a/c\\s*:\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*TXN\\s*:\\s*([A-Z0-9][A-Z0-9_-]{2,62}[A-Z0-9])[\\s.!]*\$",
                ),
                MessageFormat(
                    id = "gibl.payment",
                    kind = EventKind.PAYMENT,
                    direction = Direction.DEBIT,
                    channel = null,
                    fields = listOf(Field.PAYEE, Field.AMOUNT, Field.ACCOUNT, Field.REFERENCE),
                    pattern = "^\\s*Payment\\s*successful\\s*to\\s*(.{2,60}?)\\s*with\\s*amount\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*and\\s*remarks\\s*.{0,60}?\\s*From\\s*a/c\\s*:\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*Txn\\s*ID\\s*:\\s*([A-Z0-9][A-Z0-9_-]{2,62}[A-Z0-9])[\\s.!]*\$",
                ),
                MessageFormat(
                    id = "gibl.payment-app",
                    kind = EventKind.PAYMENT,
                    direction = Direction.DEBIT,
                    channel = null,
                    fields = listOf(Field.PAYEE, Field.AMOUNT, Field.ACCOUNT, Field.REFERENCE),
                    pattern = "^\\s*.{0,60}?\\.\\s*Payment\\s*successful\\s*to\\s*(.{2,60}?)\\s*with\\s*amount\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*and\\s*remarks\\s*.{0,60}?\\s*From\\s*a/c\\s*:\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*TXN\\s*:\\s*([A-Z0-9][A-Z0-9_-]{2,62}[A-Z0-9])[\\s.!]*\$",
                ),
                MessageFormat(
                    id = "gibl.account-transfer-out",
                    kind = EventKind.TRANSFER_OUT,
                    direction = Direction.DEBIT,
                    channel = null,
                    fields = listOf(Field.AMOUNT, Field.ACCOUNT, Field.PAYEE, Field.FEE, Field.REFERENCE),
                    pattern = "^\\s*Withdrawn\\s*NPR\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*From\\s*A/C:([X*#•0-9][X*#•0-9-]{1,24})\\s*To\\s*A/C:.{0,60}?\\s*with\\s*Remarks:MOS/Trf\\s*to\\s*(.{2,60}?)\\s*from\\s*.{0,60}?\\s*charge:([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*Txn\\s*ID:([A-Z0-9][A-Z0-9_-]{2,62}[A-Z0-9])[\\s.!]*\$",
                ),
                MessageFormat(
                    id = "gibl.other-credit",
                    kind = EventKind.CREDIT,
                    direction = Direction.CREDIT,
                    channel = null,
                    fields = listOf(Field.ACCOUNT, Field.AMOUNT),
                    pattern = "^\\s*Dear\\s*user,\\s*Your\\s*account\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*is\\s*credited\\s*by\\s*NPR\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*on\\s*.{4,40}?\\s*by\\s*.{0,60}?[\\s.!]*\$",
                ),
            ),
        ),
        Provider(
            id = "khalti",
            displayName = "Khalti",
            type = ProviderType.WALLET,
            smsSenders = emptySet(),
            apps = listOf(
                ProviderApp("com.khalti", setOf()),
            ),
            formats = emptyList(),
        ),
        Provider(
            id = "laxmi-sunrise",
            displayName = "Laxmi Sunrise Bank",
            type = ProviderType.BANK,
            smsSenders = setOf("LAXMI"),
            apps = listOf(
                ProviderApp("com.laxmibank.mobilemoney", setOf()),
            ),
            formats = listOf(
                MessageFormat(
                    id = "laxmi-sunrise.wallet-load",
                    kind = EventKind.WALLET_LOAD,
                    direction = Direction.DEBIT,
                    channel = Channel.WALLET,
                    fields = listOf(Field.ACCOUNT, Field.AMOUNT, Field.PAYEE, Field.PHONE, Field.REFERENCE),
                    pattern = "^\\s*Dear\\s*Customer,\\s*Your\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*has\\s*been\\s*debited\\s*by\\s*NPR\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*on\\s*.{4,40}?\\.\\s*Remarks:(.{2,60}?)\\s*LOAD/((?:\\+?977[- ]?)?(?:9[678][0-9]{8}|(?:9[678])?[X*#•]{2,8}-?[0-9]{4})),([A-Z0-9][A-Z0-9_-]{2,62}[A-Z0-9])\\s*-Laxmi\\s*Sunrise[\\s.!]*\$",
                ),
                MessageFormat(
                    id = "laxmi-sunrise.qr-payment",
                    kind = EventKind.PAYMENT,
                    direction = Direction.DEBIT,
                    channel = Channel.QR,
                    fields = listOf(Field.ACCOUNT, Field.AMOUNT, Field.PAYEE),
                    pattern = "^\\s*Dear\\s*Customer,\\s*Your\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*has\\s*been\\s*debited\\s*by\\s*NPR\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*on\\s*.{4,40}?\\.\\s*Remarks:QR-Pay,.{0,60}?,.{0,60}?/(.{2,60}?),.{0,60}?\\s*-Laxmi\\s*Sunrise[\\s.!]*\$",
                ),
                MessageFormat(
                    id = "laxmi-sunrise.nepalpay-qr-payment",
                    kind = EventKind.PAYMENT,
                    direction = Direction.DEBIT,
                    channel = Channel.QR,
                    fields = listOf(Field.ACCOUNT, Field.AMOUNT, Field.PAYEE),
                    pattern = "^\\s*Dear\\s*Customer,\\s*Your\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*has\\s*been\\s*debited\\s*by\\s*NPR\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*on\\s*.{4,40}?\\.\\s*Remarks:CIPS/LS_NQR-.{0,60}?/LS_NQR-.{0,60}?/(.{2,60}?)\\s*-Laxmi\\s*Sunrise[\\s.!]*\$",
                ),
                MessageFormat(
                    id = "laxmi-sunrise.bank-transfer-out",
                    kind = EventKind.TRANSFER_OUT,
                    direction = Direction.DEBIT,
                    channel = Channel.INTERBANK,
                    fields = listOf(Field.ACCOUNT, Field.AMOUNT, Field.REFERENCE, Field.REMARKS),
                    pattern = "^\\s*Dear\\s*Customer,\\s*Your\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*has\\s*been\\s*debited\\s*by\\s*NPR\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*on\\s*.{4,40}?\\.\\s*Remarks:IBFT/([A-Z0-9][A-Z0-9_-]{2,62}[A-Z0-9])/(.{0,160}?)\\s*-Laxmi\\s*Sunrise[\\s.!]*\$",
                ),
                MessageFormat(
                    id = "laxmi-sunrise.bank-transfer-in",
                    kind = EventKind.TRANSFER_IN,
                    direction = Direction.CREDIT,
                    channel = Channel.INTERBANK,
                    fields = listOf(Field.ACCOUNT, Field.AMOUNT, Field.REFERENCE, Field.REMARKS),
                    pattern = "^\\s*Dear\\s*Customer,\\s*Your\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*has\\s*been\\s*credited\\s*by\\s*NPR\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*on\\s*.{4,40}?\\.\\s*Remarks:FON:IBFT:([A-Z0-9][A-Z0-9_-]{2,62}[A-Z0-9]):(.{0,160}?)\\s*-Laxmi\\s*Sunrise[\\s.!]*\$",
                ),
                MessageFormat(
                    id = "laxmi-sunrise.connectips-transfer-in",
                    kind = EventKind.TRANSFER_IN,
                    direction = Direction.CREDIT,
                    channel = Channel.INTERBANK,
                    fields = listOf(Field.ACCOUNT, Field.AMOUNT, Field.REMARKS),
                    pattern = "^\\s*Dear\\s*Customer,\\s*Your\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*has\\s*been\\s*credited\\s*by\\s*NPR\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*on\\s*.{4,40}?\\.\\s*Remarks:CIPS/(.{0,160}?)\\s*-Laxmi\\s*Sunrise[\\s.!]*\$",
                ),
                MessageFormat(
                    id = "laxmi-sunrise.other-debit",
                    kind = EventKind.DEBIT,
                    direction = Direction.DEBIT,
                    channel = null,
                    fields = listOf(Field.ACCOUNT, Field.AMOUNT, Field.REMARKS),
                    pattern = "^\\s*Dear\\s*Customer,\\s*Your\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*has\\s*been\\s*debited\\s*by\\s*NPR\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*on\\s*.{4,40}?\\.\\s*Remarks:(.{0,160}?)\\s*-Laxmi\\s*Sunrise[\\s.!]*\$",
                ),
                MessageFormat(
                    id = "laxmi-sunrise.other-credit",
                    kind = EventKind.CREDIT,
                    direction = Direction.CREDIT,
                    channel = null,
                    fields = listOf(Field.ACCOUNT, Field.AMOUNT, Field.REMARKS),
                    pattern = "^\\s*Dear\\s*Customer,\\s*Your\\s*([X*#•0-9][X*#•0-9-]{1,24})\\s*has\\s*been\\s*credited\\s*by\\s*NPR\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*on\\s*.{4,40}?\\.\\s*Remarks:(.{0,160}?)\\s*-Laxmi\\s*Sunrise[\\s.!]*\$",
                ),
            ),
        ),
    )
}
