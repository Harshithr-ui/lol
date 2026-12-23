# Noor · iPhone and Android loyalty cards

A customer opens a shop link and keeps one signed QR card in Apple Wallet, Google Wallet or their browser. A cashier scans that QR after each purchase. When the card fills, the cashier confirms redemption and the customer sees a fresh card with the next number.

## Start here

- [Deployment guide](DEPLOY.md) covers a no-database Vercel demo, the persistent PostgreSQL pilot, private environment settings and a two-phone checkout test.
- [Selling and handoff](SELLING.md) covers pricing experiments, an owner pitch, role separation and one-time setup of the cashier’s scanner.
- Open public/demo.html to present the product offline. Use the full application for real cards. Run `npm run smoke -- https://your-deployment.example` after deployment to check the public endpoints without creating any cards.

## iPhone edition

Apple Wallet is off by default. With no Apple credentials, a first visit from an iPhone opens the live QR card. With an HTTPS origin and valid signing credentials, a first visit opens the signed .pkpass. Returning customers open the same live card and can add it again. The iPadOS desktop user agent uses a touch check on the landing page. Desktop and Android customers keep the Google Wallet landing page.

- Use /s/noor-cafe?manual=1 to see the landing page or /s/noor-cafe?web=1 to force the live card.
- In Safari, tap Share, choose Add to Home Screen and tap Add. The standalone app opens the same signed URL. Copy my card link works as a private backup. Online access is required to load current rewards.
- Use Enable shine to allow motion access. Without permission use a finger to move the light. Reduced Motion suppresses the motion effects.
- The QR card is the fallback if initial signing fails. A Wallet refresh failure returns HTTP 503 so the existing pass is preserved.

## Try it

Open **public/demo.html** in a browser to switch between a simulated Wallet pass and a two-sided web card, change colours, add eight practice stamps and redeem the reward. This standalone rehearsal uses the same rendering and motion code as the website. It keeps no data and has no connection to a real shop.

## Run the complete app

Use Node 24 LTS with npm. Local SQLite uses the built-in node:sqlite driver (Node 22.13 or newer). Run from the extracted project root.

```sh
npm ci
npm run check
npm test
npm start
```

A first install needs internet access. The project includes the English Google Wallet SVG from the [Google brand assets](https://developers.google.com/wallet/retail/loyalty-cards/resources/brand-guidelines). Check that public/google-wallet.svg exists. Retry with `npm run button` or download the SVG bundle from that page and put the unmodified English SVG at that path. Use `npm run preview` to rebuild the portable preview after design changes.

| Address | Use |
| --- | --- |
| [Noor Cafe](http://localhost:3000/s/noor-cafe) | Open the landing page. Choose **Open my card** to see the live QR. |
| [Staff scanner](http://localhost:3000/staff/noor-cafe/scan) | Enter **4321** on a fresh local install and allow the camera. |
| [Shop studio](http://localhost:3000/admin) | Paste the local key from data/ADMIN_KEY into the owner form. |
| [Image gallery](http://localhost:3000/gallery) | Inspect every stamp count for four themes in development. |
| [Health](http://localhost:3000/health) | Check the running web service. |

By default the server listens on loopback. To test two phones use a public HTTPS deployment. A phone's localhost points to the phone itself. Camera scanning generally requires HTTPS or localhost. Use a second display for the customer QR. Never expose a demo database with a known PIN.

Development creates data/cards.sqlite, data/ADMIN_KEY and data/QR_SIGNING_SECRET on first use. Back these up securely. To override defaults, copy .env.example to .env before startup. Do not post keys in chat, URLs, screenshots or version control. Test runs use isolated in-memory databases and simulated Google requests.

## Set up the counter phone

In the shop dashboard, open **Counter tag** and expand **Set up the staff phone**. Scan that private setup QR once with the cashier’s phone. Select **Add scanner to Home Screen** and follow the phone instructions. Launch the icon, enter the shop PIN and allow the camera. For the next 12 hours the icon returns to the scanner while the session is active. Use **Sign out** at the end of the shift.

- The icon targets `/staff/shop-id/scan`. An unauthenticated visit opens the café’s separate `/staff/shop-id/pin` screen. Neither URL includes the PIN. Bookmarking either address also works. The general `/staff` page remains available for manual selection.
- Keep the phone online. Browser and Home Screen sessions may be separate, so sign in from the icon after installation. A shared browser profile supports one signed-in shop at a time.
- Owners can revoke access by setting a new staff PIN and choosing **Save shop**. Previous sessions fail the next authorization check. The existing shortcut keeps working with the new PIN.
- The public join QR uses `/s/shop-id`. Keep the staff setup QR behind the counter.

## Configuration

| Setting | Meaning |
| --- | --- |
| PORT | Defaults to 3000. Vercel handles the listener. |
| PUBLIC_URL | Public HTTPS origin without a trailing path. Local default is http://localhost:3000. |
| DATABASE_URL | Leave unset for local SQLite. Use the internal PostgreSQL connection URL in production. |
| GOOGLE_ISSUER_ID | Numeric ID from the Wallet console. Leave both Google settings empty for web-only mode. |
| GOOGLE_SERVICE_ACCOUNT_JSON | Complete one-line service account JSON. Keep escaped newlines inside the private key. In .env wrap the JSON in single quotes. In Vercel paste the raw JSON as the secret value. |
| QR_SIGNING_SECRET | At least 32 random bytes. Keep stable for the lifetime of issued cards. |
| ADMIN_KEY | Independent random secret for the platform administrator. Issue separate keys to shop owners. Enter it in the form, which sends it as an X-Admin-Key header. |
| STAMP_COOLDOWN_MINUTES | Default 60. Existing shops retain their configured interval. Use zero only in a controlled test shop. |
| NODE_ENV | Vercel sets this automatically. Live production requires PostgreSQL, HTTPS and separate secrets. It starts without a demo PIN or gallery. |

Generate each app secret separately with `node -p "require('crypto').randomBytes(32).toString('hex')"`. Store the output privately. Changing the QR secret invalidates existing QR codes, links and staff sessions. A PIN change also invalidates that shop's staff sessions.

## Set up real Apple Wallet passes

Follow the current [Apple Wallet developer documentation](https://developer.apple.com/wallet/get-started/) for button names and menu locations. Apple may change them.

1. Join the paid [Apple Developer Program](https://developer.apple.com/help/account/membership/program-enrollment). Apple lists an annual fee of USD 99, with local pricing where offered. Confirm the charge in the enrollment flow. Find your Team ID under membership details.
2. In Certificates, Identifiers & Profiles, register a **Pass Type ID** such as pass.in.example.noor. Use one consistent ID for the installation. Each customer card has its own random serial.
3. Generate a private RSA key and a certificate signing request (CSR) in a secure directory **outside this repository** using OpenSSL. Choose a strong passphrase. Provide your organization details when prompted. Upload only the CSR when creating a **Pass Type ID Certificate** associated with that identifier. Download the resulting .cer file. The signing key stays private.
4. Download the [Apple WWDR intermediate certificate](https://developer.apple.com/help/account/certificates/wwdr-intermediate-certificates/) that issued your signing certificate from [Apple PKI](https://www.apple.com/certificateauthority/). Use the issuer and subject information to check that the certificates match. Convert the downloaded DER certificates to PEM. These commands assume you saved them as pass.cer and wwdr.cer.

```sh
openssl genpkey -algorithm RSA -aes-256-cbc -pkeyopt rsa_keygen_bits:2048 -out signer-key.pem
openssl req -new -key signer-key.pem -out pass.csr
# After downloading both certificates
openssl x509 -inform DER -in pass.cer -out signer-cert.pem
openssl x509 -inform DER -in wwdr.cer -out wwdr.pem
openssl x509 -in signer-cert.pem -noout -issuer -subject -dates
openssl x509 -in wwdr.pem -noout -subject -dates
```

5. Configure private environment settings on the web service. Use full PEM contents, including BEGIN and END lines. The server accepts literal `\n` line breaks or actual newlines. Use a secret store in production. Never put credentials or downloaded certificates in source control. Do not use the test issuer from the test suite.

| Variable | Value |
| --- | --- |
| APPLE_WALLET_ENABLED | Set to true only when ready. Default false. |
| APPLE_TEAM_ID | Team identifier matching the leaf certificate OU |
| APPLE_PASS_TYPE_ID | Exact pass identifier matching the certificate UID |
| APPLE_SIGNER_CERT_PEM | Contents of signer-cert.pem |
| APPLE_SIGNER_KEY_PEM | Contents of signer-key.pem |
| APPLE_SIGNER_KEY_PASSPHRASE | Passphrase for the private key. Leave blank for an unencrypted key. |
| APPLE_WWDR_PEM | Contents of wwdr.pem |

6. Set PUBLIC_URL to the public HTTPS origin. Allow incoming traffic to /pass and /passkit/v1 and outbound HTTP/2 on port 443 to api.push.apple.com. Keep the application signing secret stable and private. Restart the service. Use [Apple's official English SVG badge](https://developer.apple.com/wallet/add-to-apple-wallet-guidelines/) at public/apple-wallet.svg for release. The development UI uses a text link when the asset is absent.
7. Test on a real iPhone. Start with a fresh Safari session and open a test shop URL. Confirm the system add sheet, add the pass and enable Wallet notifications and automatic updates. Reopen the shop in that same session to access the web QR. Scan the pass with /staff from another device. Confirm the strip, balance and card number. Test completion, redemption, deletion and re-addition from the original live link. Check Apple certificate expiry before renewal. Retain the same pass type, serial and secret across updates.

### How Apple updates work

The [Wallet package](https://developer.apple.com/documentation/walletpasses/building-a-pass) uses a detached PKCS#7 signature with an intermediate certificate, a SHA-1 file manifest and a ZIP container. The app uses node-forge and fflate. The [current artwork guidance](https://developer.apple.com/design/human-interface-guidelines/wallet) is reflected in the 38 × 38 icon, 50 × 50 square logo and 375 × 144 strip, each rendered at 1×, 2× and 3×. Apple chooses the final layout and can truncate long text. The preview is illustrative. Add a real address and optional coordinates in the shop editor.

The [PassKit web service](https://developer.apple.com/documentation/WalletPasses/adding-a-web-service-to-update-passes) checks per-pass HMAC authorization for downloads and registration changes. Its device listing uses the opaque device library ID and an incremental update tag. Keep reverse proxy and hosting logs from recording URLs, authorization headers, request bodies and push tokens. Diagnostic uploads are reduced to safe categories. The only device credentials stored are the library ID and push token. Removing the last registration removes the device and pending jobs. Invalidated tokens trigger the same cleanup.

For each accepted stamp or redemption, the database transaction advances cards.updated_at and schedules an update for each registered phone. The push worker rebuilds the latest revision and sends an empty JSON dictionary to production APNs over HTTP/2. A new change supersedes older pending work. The device requests updated serials, then fetches the signed revision. Failed deliveries back off automatically. Watch server warnings and apple_jobs for repeated errors. Keep the feature enabled for issued passes to keep syncing and processing unregister requests.

Push service for passes is production-only. Delivery times, lock-screen messages and nearby suggestions are controlled by Apple and customer settings. The visible balance remains authoritative in the database. A stamp shows the count and a completed card changes its status to the reward. Redemption keeps the serial and avoids announcing a new stamp for the zero balance.

## Google Wallet setup

1. Sign in to the [Google Pay & Wallet console](https://pay.google.com/business/console/). Create a Google Wallet API issuer account using the public business name and record the Issuer ID.
2. In [Google Cloud](https://console.cloud.google.com/) select or create a project and enable the Google Wallet API.
3. In **IAM & Admin → Service Accounts**, create a service account. Enter its name and choose **Done**. Open **Keys → Add key → Create new key → JSON**. Keep the downloaded file outside this project.
4. In the Wallet console go to **Users → Invite a user**. Enter the service account email, assign **Developer** access and send the invitation.
5. During demo mode, add your Gmail address as a test account in the Wallet console. Use an authorized test account to save the card. Request publishing access before offering passes to the public.
6. Set GOOGLE_ISSUER_ID and GOOGLE_SERVICE_ACCOUNT_JSON as private environment variables. Never commit the key. Set PUBLIC_URL to the deployed HTTPS origin and restart the service.
7. Create a shop in the owner dashboard or select Sync Wallet on an existing shop. Refresh the owner view until the queue clears. Check that Google can fetch the logo and hero PNGs without authentication. Use **Add to Google Wallet** with the test account and check the QR, stamps, card number and live link.

Guides from Google cover [issuer onboarding](https://developers.google.com/wallet/retail/loyalty-cards/getting-started/issuer-onboarding), [authentication](https://developers.google.com/wallet/retail/loyalty-cards/getting-started/auth/rest) and the [loyalty object](https://developers.google.com/wallet/reference/rest/v1/loyaltyobject).

## Operating the service

Use /admin to create a shop and share its permanent /s/shop-id URL. Changing the public link ID is disabled to protect issued cards, printed signs and Wallet associations. The editor blocks goal changes that would invalidate existing rewards. Before allowing another business to manage a shop, generate a shop-specific key. Owner credentials stay in the browser tab only during the session. Changing the staff PIN revokes previous staff sessions.

## How purchases work

- A year-long shop cookie reuses the card. A new browser or cleared cookie may create another card. The original signed live link still opens its original card. Treat that link and the QR as private bearer credentials. There are no customer accounts, email addresses, names or phone numbers.
- Staff sign in with bcrypt-checked PINs for 12 hours. The sixth attempt after five wrong PINs within 15 minutes is blocked per IP and shop. A scan is ignored for three seconds after the same code. The server independently enforces a cooldown through redemption. Only scan after a purchase and move the QR out of view once accepted.
- SQLite serializes local transactions. PostgreSQL locks the card row. Changes, audit records and Wallet work commit together. Invalid codes create refusal records without storing the submitted text. The dashboard shows the latest 50 events. Daily counts use India time.
- Standalone Node uses server-sent events with a polling fallback. On Vercel the visible page checks the shared database every four seconds. Animated effects run on the live page. The Wallet pass receives static PNGs. Versioned URLs include a derived rotation seed so the stamped monograms match the web card. Stamps remain in the database if Google is unavailable.
- The database queue coalesces updates. Standalone Node polls every 1.5 seconds and retries failed PATCH requests three times. On Vercel the dashboard and scanner trigger a separate sync request. Unresolved jobs are retried by subsequent sync requests or scheduled sweeps. A 404 for an object that has not been saved is skipped. The next save signs the latest snapshot. A 409 on class creation triggers an update. Wallet refresh timing depends on Google and the device. Check issuer permissions and the public origin if work stays queued.
- PostgreSQL stores shared rate-limit buckets and queued updates. Standalone SQLite is for local use. Protect logs and configure your proxy to redact card URLs. Signed codes prevent editing balances but do not prevent someone copying a QR. Staff should confirm purchases and redemptions.

## Verification checklist

1. Run `npm test`. The suite covers signatures, time boundaries, concurrency, other-shop rejection, sessions, owner changes, refusal logs, QR output, server events, PNG dimensions, ETags, JWT verification and retry recovery.
2. Visit the same shop twice and confirm one card in the dashboard. Try a second stamp during the default hour and check the refusal.
3. In a separate test shop set cooldown to zero. Scan a real test pass, remove it from view, then repeat after at least three seconds. Check the web animation and Wallet image for each accepted purchase.
4. Complete the card, redeem once and check Nº 02, zero stamps and one completed card in both places. Restore a nonzero cooldown. Repeat with reduced motion to check the fade and absence of confetti.
5. Check all four themes on a narrow phone and verify the camera in HTTPS. Verify real Google approval, save and refresh with an authorized account before a launch.

## Verification limits

The suite and browser walkthrough were run on Windows with Node 26 and SQLite. The Vercel checks simulate the serverless environment and use a database fixture. The scanner was tested with a simulated camera. The Apple tests use temporary certificates and mocked notifications. Google requests are mocked. A real Vercel build, hosted PostgreSQL, issuer accounts, certificate trust, native push delivery and real phone checkout still need verification.
