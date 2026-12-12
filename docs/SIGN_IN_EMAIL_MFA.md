# Sign-in email verification

For accounts that already have authenticator MFA enabled, sign-in supports either a TOTP code or a one-time email code after the password is verified.

Email codes:

- Are sent only to the account's verified email address.
- Expire after 10 minutes and are accepted once.
- Allow at most five verification attempts.
- Are stored as keyed hashes in the encrypted account database; the raw code is not persisted.
- Fail closed if delivery is unavailable. The authenticator-code option remains available.

Production must have a working MailerSend or SMTP provider configured in the secret manager. For MailerSend, configure `MAILERSEND_API_KEY` and a verified `SMTP_FROM` sender address. For SMTP, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, and `SMTP_FROM_NAME`; use `SMTP_REQUIRE_TLS=true` for port 587 and TLS certificate validation remains enabled. Never put provider credentials in source control or chat.

This feature does not send SMS codes or replace password recovery. A successful provider API response confirms acceptance by the provider, not inbox delivery.
