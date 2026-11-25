# Provider connectivity prerequisites

This document separates application-side credential storage from the network and enrollment prerequisites imposed by each external rail. A credential being present in Secrets Manager is not proof that the institution has been onboarded or that a production route is reachable.

## FedNow

- Direct participant connectivity is established through a Federal Reserve FedLine solution and an Authorized Connection Profile, Connection Party, Connection Point, and configured API endpoint or MQ queues.
- API use requires an API client and a Federal Reserve-issued API certificate. ISO message exchange uses the FedNow connectivity model and participant setup; an arbitrary public HTTPS endpoint is not a substitute.
- The adapter must be configured with the participant-issued API base URL, client certificate/private-key material, trust chain, connection profile identifiers, and the exact FedNow API contract supplied during onboarding.
- The first active probe should be the official Ping API, with no payment submission.

Official references:
- https://www.frbservices.org/fedline-solutions/fedline-developer/fednow-apis/
- https://www.frbservices.org/binaries/content/assets/crsocms/resources/rules-regulations/021326-fednow-service-operating-procedures.pdf
- https://explore.fednow.org/resources/connectivity-at-a-glance.pdf

## Payments Canada Lynx

- Payments Canada publishes Lynx ISO 20022 message specifications for participant systems. Those specifications describe message generation/processing; they are not themselves a generic public production transaction API.
- The Payments Canada Developer Portal exposes a Lynx Sandbox API. Access requires the organization's Access Officer or Security Officer. Portal terms state that API data in the test environment is dummy data and that production access requires separate standards approval and a separate agreement.
- The adapter must distinguish sandbox developer-portal credentials from production Lynx participant connectivity. A participant secret alone is not sufficient evidence of a production connection.
- Before any live transaction adapter is enabled, capture the institution's production interface specification, endpoint/transport, participant identifiers, signing and encryption profile, and acknowledgment format from Payments Canada onboarding.

Official references:
- https://www.payments.ca/payment-resources/iso-20022/high-value-payment-system-lynx
- https://developer.payments.ca/apis

## SWIFT

- SWIFT Alliance Access and Alliance Gateway are installed connectivity products, not generic cloud REST endpoints.
- Integration is through the licensed Alliance interfaces/adapters (for example MQ, SOAP, FileAct/InterAct or the relevant Developer Toolkit). The correct adapter depends on the installed SWIFT product, version, services and entitlements.
- A signing key by itself does not establish a SWIFTNet connection. The adapter requires the institution's actual Alliance host interface, endpoint/queue configuration, certificates/PKI and authorized service profile.
- Connectivity validation must use the institution's Alliance environment and a non-payment health/administrative operation before message submission is enabled.

Official references:
- https://www.swift.com/ordering-support/developer-resource-centre/design/connectivity/alliance-interfaces
- https://www.swift.com/developer-kits
- https://docs.developer.swift.com/docs/api-guides/alliance-workflow-api/alliance-workflow-api-reference

## Interac

- Interac integration must use the exact product-specific business/developer agreement, environment, authentication scheme, signing rules and callback verification profile issued to the institution.
- The generic developer-portal landing page is not enough to infer a production endpoint or signature format. Do not treat an internal HMAC secret as proof of Interac connectivity.
- The adapter remains disabled for outbound transfers until the provider-issued API specification and a successful non-mutating authentication/health check are available.

Official reference:
- https://www.interac.ca/en/business/support/developer-portal/

## FINTRAC API report submission

- FINTRAC API report submission requires a registered application and secret. Technical administration must complete enrollment through the FINTRAC API portal and use the published API documentation and report schemas.
- The existing reporting secret is only one part of the required application configuration unless the provider-issued application identifier is also present.
- The adapter should validate application authentication and schema readiness first. Actual report creation/change/deletion is a regulated submission and must remain a separately authorized operation with returned FINTRAC submission identifiers and validation results.
- Do not label a report filed based on local payload generation or credential presence.

Official references:
- https://fintrac-canafe.canada.ca/reporting-declaration/info/api/api-eng
- https://www148.fintrac-canafe.canada.ca/swagger


- **Transak widget:** the backend widget URL helper now fails closed when `TRANSAK_API_KEY` is absent. The browser widget also requires an explicitly configured public `VITE_TRANSAK_API_KEY`; it no longer substitutes a placeholder staging key. Opening the widget is not proof that an order was created or completed.

## UNIFIED7 integration rules

1. Resolve all secret material through the shared server-side Secrets Manager. Never send secret values to browser code or logs.
2. Keep provider configuration, provider authentication, transport reachability, application-level acknowledgment, and final settlement as separate evidence states.
3. Use provider-issued sandbox environments for contract testing. Sandbox success is not production authorization.
4. Health checks must be read-only. Payment submission, reporting submission, or ledger posting requires a separate explicit operation and verified provider acknowledgments.
5. Do not guess production URLs, API paths, certificate formats, OAuth grants, signature headers, or participant identifiers. Obtain them from the institution's onboarding package and store them as protected configuration.

## Additional configured provider credentials and adapters

The current repository configuration also includes credentials/configuration for:
- **Exchange and custody:** Coinbase Exchange API key ID/secret, Coinbase Developer Platform key name/private key, Kraken API key/secret, and the server-side Marshall wallet private key.
- **Bank and account-data APIs:** Plaid client ID/secret and Wise profile/token configuration.
- **Digital-asset on/off ramps:** Transak and MoonPay API keys.
- **AI services:** Google Gemini AI API key (used by the app's AI routes; it is not classified as a Gemini exchange account).
- **Staking:** Kiln API token.
- **Bitcoin infrastructure:** Bitcoin Core RPC URL/user/password and signing WIF.
- **ATM network:** provider URL, API key, merchant ID and webhook secret.
- **Payments and messaging:** Stripe secret/webhook keys, Twilio token, MailerSend/SMTP credentials, and Interac webhook signing material.
- **Security and infrastructure:** GCP Secret Manager project/workload identity, FIPS HSM partition PIN, Taproot MuSig2 coordinator key, Nitro role ARN, encryption/JWT keys, and webhook/audit signing secrets.

These names are derived from repository configuration and the server-side Secrets Manager inventory. Their presence in code or in a configured vault is not a claim that every provider account is authenticated, production-entitled, or reachable. The registry tracks those as separate verification states.
