# Deploy Noor on Vercel

## 1. Choose the test

| What to test | Setup | What works |
| --- | --- | --- |
| A design walkthrough | No environment variables or database | The root opens /demo.html. Themes, practice stamps, redemption and the Wallet illustration reset on reload. |
| A real café pilot | PostgreSQL, HTTPS and three private secrets | Owner console, staff PIN, shop QR, customer card, persistent stamps and rewards |
| Real mobile passes | Pilot setup plus each issuer’s credentials | Google Wallet on supported accounts and Apple Wallet on eligible iPhones |

Use [Vercel Pro or an appropriate commercial plan](https://vercel.com/legal/terms) for sales demonstrations, pilots and paid usage. Hobby is restricted to personal or noncommercial use. Do not use a real shop or real customer data for a rehearsal.

## 2. Deploy the project

1. Extract the archive and open the directory with package.json and vercel.json. Use a dedicated private repository for this directory alone. Do not import the entire drive or a parent folder. You can also run `npx vercel@latest` inside this directory to make a preview deployment.
2. In Vercel, import the repository, select the Express framework if detection needs help and select Node.js 24.x. Use the project folder as Root Directory. Keep the default install and build settings, with no output directory override. The app exports Express from src/server.js. Vercel serves public/ as static files.
3. Deploy. Open /health. With no database you should see mode "demo" and persistent false. The demo uses a practice QR and has no connection to live rewards. If you see demo mode while expecting real cards, check DATABASE_URL, DEMO_ONLY and the selected deployment environment.
4. To enable real cards, create a managed PostgreSQL database, ideally near the function region. Use a pooled connection URL with TLS from the provider. Use separate databases and secrets for Preview and Production. The service account needs schema creation and migration permissions on its own database. Back up any existing database before upgrading.
5. Run `npm run secrets` locally. It creates data/vercel.env only once. Import its contents into Vercel Project Settings → Environment Variables for the intended environment. Add DATABASE_URL and PUBLIC_URL separately. Use the stable production origin, for example https://rewards.example.com, with no path. Preview can infer its origin if PUBLIC_URL is unset. Don't import the local .env into Vercel. It contains localhost settings.
6. Redeploy after setting variables. Check /health for mode "live" and database "postgres". The first live request creates or upgrades tables without a demo merchant. An empty database opens /admin. Sign in with ADMIN_KEY from your private deployment environment. Use the attached sales guide to add the first shop, give its owner an individual key and issue a staff PIN.

| Setting | Use |
| --- | --- |
| DATABASE_URL | Pooled PostgreSQL URL. POSTGRES_URL is also accepted. No SQLite files are created on Vercel. |
| PUBLIC_URL | Stable HTTPS origin for printed QR codes and Wallet downloads. Do not distribute changing preview URLs. |
| QR_SIGNING_SECRET | Persistent private HMAC secret. Rotation invalidates signed cards, staff sessions and shop keys. |
| ADMIN_KEY | Platform administrator only. Shop owners receive their own keys. |
| CRON_SECRET | Separate private random value for the scheduled request. |
| STAMP_COOLDOWN_MINUTES | Suggested starting interval when creating a shop. Default 60. |
| DEMO_ONLY | Set true to force demo mode. Leave false or unset for a live pilot. |
| GOOGLE_ISSUER_ID, GOOGLE_SERVICE_ACCOUNT_JSON | Optional. See README.md. If enabled after creating a shop, edit it and select Sync Wallet. |
| APPLE_WALLET_ENABLED and APPLE_* | Optional. Keep disabled until the Apple setup in README.md is complete. |

Vercel supplies VERCEL, VERCEL_URL, VERCEL_ENV and runtime variables. Keep the automatic system environment variables enabled. Avoid any client-visible prefix on secrets. Keep the same secret values on redeployment. Treat card links as private and do not include headers or full URLs in application logs.

## 3. Test before selling

- Create a test shop with a unique PIN. Choose **Let customers choose** for the counter tag. With Wallet credentials absent, customers see only the working web option.
- On a phone scan the shop’s public QR. Return on the same browser to verify card reuse. Open the card and change **Web card style**. This changes that browser’s appearance only.
- In the dashboard, expand **Set up the staff phone** under **Counter tag**. Scan this separate QR once with the cashier’s phone. Choose **Add scanner to Home Screen**, launch the icon, enter the private PIN and allow the camera. Verify the address changes from `/staff/shop-id/pin` to `/staff/shop-id/scan`. Relaunch from the icon and check the scanner opens directly during the 12-hour session. Sign out and check the icon requires a PIN again. Sign back in. Scan the QR on the customer card. Expect one stamp within the next four-second visible-page refresh. Scan again inside the cooldown to confirm refusal.
- On an isolated test shop use a six-stamp goal and a zero cooldown. Remove the card from view after each scan and wait at least three seconds between scans. Redeem once and confirm card Nº 02. Restore a nonzero cooldown before a pilot.
- Enable staff theme changes. Sign in again, select **Counter tag**, change the theme and verify the same printed QR still opens the shop. A customer who chose a personal web theme must choose **Use the shop theme** to see the new default.
- Replace the staff PIN, verify the previous session stops working and confirm the owner key cannot edit another shop. Redeploy with the same database and signing secret and confirm the balance persists.
- Before offering native passes, test real issuer accounts, unprotected public pass URLs and an actual iPhone/Android phone. Keep production endpoints accessible to Apple and Google. Protect any staging environment separately.

## 4. Background work

A committed purchase writes Wallet work to PostgreSQL. The staff or owner browser makes a separate authenticated, keepalive request so the scanner can resume promptly. The function awaits a bounded batch. Leases reduce duplicate processing across instances. Failed updates remain queued. The scheduled /api/cron/wallet request also clears expired rate-limit buckets. Its authorization header must contain Bearer followed by CRON_SECRET. Vercel sends this header when configured. The job runs on production deployments.

The included schedule is a daily recovery sweep at 03:15 UTC. **For a commercial Wallet pilot, change the schedule in vercel.json to `* * * * *` on a plan with minute-level cron before deploying.** Otherwise a failed sync can wait until another purchase, manual sync or the next daily run. Monitor the pending count as the operator. Large programs should move bulk artwork updates into dedicated workers before scaling.

[Express hosting](https://vercel.com/docs/frameworks/backend/express) · [Cron scheduling](https://vercel.com/docs/cron-jobs/usage-and-pricing) · [Cron authorization](https://vercel.com/docs/cron-jobs/manage-cron-jobs)

## Local development

Use Node 24 and `npm ci`, then `npm run check`, `npm test` and `npm start`. Copy .env.example to .env if you need overrides. SQLite and local private keys live in data/. Open http://localhost:3000/s/noor-cafe and http://localhost:3000/staff/noor-cafe/scan. Local demo PIN is 4321. The local administrator key defaults to data/ADMIN_KEY. The production key in data/vercel.env is separate. The deployment package intentionally omits local data. It does not migrate local customer records to PostgreSQL.
