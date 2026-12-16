# Offramp SEP-1 & SEP-24 Conformance Fixtures

Sanitized, offline-only anchor payload fixtures for testing StreamPay's SEP-1 (`stellar.toml`) and SEP-24 (`/info`, `/transactions/withdraw/interactive`, `/transaction`) parsers.

## Provenance

- **SEP-1 (`sep1/*.toml`)**: Hand-authored from the Stellar SEP-1 specification and sanitized shapes observed in `docs/ANCHOR_OFFRAMP_RECIPE.md` (covering quoted/unquoted values, comments, `[[CURRENCIES]]` blocks, with/without `TRANSFER_SERVER_SEP0024`, and malformed cases).
- **SEP-24 `/info` (`sep24/info-*.json`)**: Adapted from `scripts/anchor_offramp_demo.js` and SEP-24 `/info` spec (covering numeric and string-encoded fee fields, unknown fields, and malformed payloads).
- **SEP-24 interactive (`sep24/interactive-*.json`)**: Adapted from `scripts/anchor_offramp_demo.js` and SEP-24 interactive response spec (covering standard URLs, long query-parameter URLs, and malformed/non-HTTPS URLs).
- **SEP-24 transactions (`sep24/tx-*.json`)**: Hand-authored from SEP-24 `GET /transaction` schema and `scripts/anchor_offramp_demo.js` across `pending_user_transfer_start`, `pending_anchor`, `completed`, and `error` states (at least two anchor shapes per state), plus malformed payloads.

## Sanitization Rules

1. **No real account IDs or secrets**: All Stellar public keys use synthetic test placeholders (e.g., `GANCHOR...`, `GISSUER...`); no `S...` secret seeds appear anywhere.
2. **No tokens or auth headers**: No JWTs (`eyJ...`), `Bearer` tokens, `access_token`, `refresh_token`, or API keys.
3. **No KYC or fiat bank details**: No PII, SSNs, passports, emails, IBANs, routing numbers, or bank account numbers.
4. **Synthetic domains only**: All URLs use `https://anchor.example.test/...` (or `http://...` in explicit non-HTTPS negative fixtures).
5. **Automated CI guard**: `frontend/lib/offramp/conformance.spec.ts` scans every fixture file in this directory and fails if any token/KYC/bank-shaped key or secret pattern is detected.
