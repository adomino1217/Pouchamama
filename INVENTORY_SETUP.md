# Inventory: US vs Peru

Availability and stock for each location live in the **Pouchamama Inventory_Dec**
Google Sheet. The website reads it through the Google Sheets API (refreshed about
every 30 seconds) and:

- **Cart:** flags items that aren't available, or don't have enough stock, for the
  chosen option. "Ship within the US" uses the US columns; "Pickup in Huaraz" and
  WhatsApp orders use the Peru columns.
- **Checkout:** refuses to start a card payment for unavailable items.
- **After a paid card order:** the Stripe webhook subtracts the units from that
  location's stock and adds a line to the "Order log" tab. Repeated notifications
  for the same order are ignored.

WhatsApp, Yape and in-person (Izipay) sales are not subtracted automatically;
update Peru stock in the sheet by hand.

If the sheet can't be reached, the site lets orders through rather than blocking
all sales, and logs an error in Vercel.

## One-time setup: a service account (about 10 minutes, on a computer)

A service account is a robot Google account the website signs in as. It can only
see files you share with it.

1. Go to [console.cloud.google.com](https://console.cloud.google.com) signed in as
   hello@pouchamama.com. Create a project (top bar → project picker → **New project**),
   e.g. "Pouchamama website".
2. **Turn on the Sheets API:** APIs & Services → Library → search "Google Sheets API"
   → **Enable**.
3. **Create the service account:** IAM & Admin → Service Accounts → **Create service
   account**. Name: `pouchamama-site`. Skip the optional role and access steps → **Done**.
4. **Make a key:** click the new account → **Keys** tab → Add key → Create new key →
   **JSON** → Create. A .json file downloads. Keep it private; don't email it or
   commit it to GitHub.
5. **Share the sheet with it:** open the Google Sheet → **Share** → paste the service
   account's email (ends in `iam.gserviceaccount.com`) → **Editor** → uncheck
   "Notify" → Share.
6. **Vercel → Project → Settings → Environment Variables:**
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL` = `client_email` from the JSON file
   - `GOOGLE_PRIVATE_KEY` = `private_key` from the JSON file, the whole value from
     `-----BEGIN PRIVATE KEY-----` to `-----END PRIVATE KEY-----\n`, including the `\n`s
   - `INVENTORY_SHEET_ID` = `1P_7we3rB3_l1GmXceAR7Sr13dwFr0wDJ1xGy-rw0pO8`

   Then redeploy.

If Google says "Service account key creation is disabled", your Workspace has a
policy blocking keys: in the Cloud console, IAM & Admin → Organization Policies →
"Disable service account key creation" → set it to not enforced for this project.

## Sheet rules

| Column | Meaning |
|---|---|
| ID | Matches the website's product ID; sizes look like `8-20g`. Don't edit. |
| US available / Peru available | Checked = can be ordered for that location |
| US stock / Peru stock | Units on hand. Blank = don't count. 0 = sold out. |

Don't rename the column headers or the "Inventory" and "Order log" tabs; the website
finds columns by those names. Products not listed are treated as available with no
limit, so add a row whenever you add a product to `lib/products.ts`.
