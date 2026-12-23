# Selling Noor to cafés

## The offer

Sell one loyalty program per shop. Diners join free. Offer a short pilot to a café owner who wants repeat visits without paper cards or collecting phone numbers.

**Counter pitch**

“Your customers scan one code to join. Your cashier scans their card after each purchase. On the eighth visit, staff can redeem a free bun maska. You can see stamp and redemption counts, change the design and reward, and keep the same counter sign. Can we try it at one till for two weeks?”

Use the demo on a phone to show a stamp, a full card and a redemption. Then show the owner how they change the offer. Make clear when native Wallet passes are still awaiting approval.

## Pick a starting offer

| Shop | Starting design | Suggested pilot reward | Why start here |
| --- | --- | --- | --- |
| Tea stall | Chai | 8 stamps for a bun maska | Frequent visits and a familiar snack |
| Bakery | Rose | 6 stamps for a brownie | A short first trial for occasional visitors |
| Juice bar | Mint | 7 stamps for a juice | A weekly milestone for regulars |
| Coffee bar | Aurora | 10 stamps for a cappuccino | A longer cycle for a higher-cost reward |

These are editable presets. Ask the owner how often regulars visit, what a reward costs to supply and which purchases count. For example, an item costing ₹24 to supply after eight paid visits allocates ₹3 per qualifying visit if every full card is redeemed. Test the margin with the owner before printing a promise.

## Set up the shop

1. The platform operator opens /admin with ADMIN_KEY and selects **New shop**. Pick a preset, set a permanent link ID, confirm the name, reward, goal and cooldown, and set a private staff PIN. Save.
2. Choose **Create owner key**. Copy it immediately and hand it privately to that single owner. The app stores only a digest. Replacing the key invalidates the previous one. Never give the café your platform key.
3. The owner signs in at /admin with the shop key. They can edit that shop only. The permanent link is /s/shop-id. **Download QR** for the counter, or write the identical public URL to an existing compatible URL tag with a separate tag-writing tool. This app does not program NFC hardware. Do not print a customer’s private QR.
4. In **Counter tag**, expand **Set up the staff phone**. Have the cashier scan the staff setup QR once, or use **Copy staff link**. Share the PIN separately. Only the customer join QR belongs on the public sign.
5. Give a two-minute handover. Have a cashier join a card and scan it. Ask the owner to change the theme, then rescan the same counter sign. Do not leave zero cooldown enabled in a real shop.

## The cashier's first shift

1. Choose **Add scanner to Home Screen** and follow the device instructions. Open the new café icon, enter the shop PIN and allow the camera. Install first because the icon can have its own session.
2. After a qualifying purchase, scan the customer's card. Move the code out of view as soon as the stamp appears. If a reward is ready, confirm **Redeem reward** when handing over the item.
3. Tap the icon any time during the 12-hour session to reopen the scanner. At closing, tap **Sign out**. Internet access is required.

A dedicated till phone can leave the camera open. On a shared device, bookmark the scanner and sign out after use. A temporary employee can scan the setup QR without installing anything. The setup links contain no credentials.

When the cashier changes, the owner enters a new 4–8 digit **Staff PIN** in /admin and selects **Save shop**. Choose a unique six-digit PIN or longer. The previous PIN stops working and old sessions are rejected on their next check. The same icon can be reused. This version uses one shared PIN per café, so it cannot attribute transactions to individual employees.

## What the shop can change

- **Card theme** sets the shop design. Optional staff permission lets signed-in staff change that design from /staff → Counter tag. It never grants access to reward terms, keys or PINs. Reopen the scanner after enabling permission.
- **When customers scan the counter tag** controls the same link. Automatic uses the device flow. Let customers choose offers a supported Wallet option and the browser. Web opens the QR card immediately. Until Wallet credentials are configured, use Web or the web fallback.
- **Web card style** lets an individual customer pick a theme on this browser. It does not change other cards, the QR, stamps, the Wallet design or reward terms.
- **Reward and goal** are shop-wide. The system blocks goal changes that would invalidate a full card or strand a balance at the new limit. Agree on how existing customers will be treated before changing a reward.

## Pilot and renewal

Start with a suggested 14-day trial. An example price to test is ₹999 setup for design, a counter sign file and staff training, then ₹499 per shop per month for support. These are trial prices, not market research. Confirm hosting, issuer and support costs before quoting. This version does not collect payments or issue invoices. Bill the shop separately.

Record the baseline and compare cards issued, daily stamps and total redemptions with the owner at the end of the trial. Cards issued count browser records, so they are not a unique customer count. Reconcile a sample against receipts. Ask cashiers where service slowed down. Offer a paid monthly plan only when the owner sees enough value. Never promise guaranteed extra revenue, nearby notifications or instant Wallet refreshes.
