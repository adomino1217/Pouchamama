# Inventory: US vs Peru

Availability and stock for each location live in a Google Sheet. The website
reads it (refreshed about every minute) and:

- **Cart:** flags items that aren't available, or don't have enough stock, for the
  chosen option. "Ship within the US" uses the US columns; "Pickup in Huaraz" and
  WhatsApp orders use the Peru columns.
- **Checkout:** refuses to start a card payment for unavailable items.
- **After a paid card order:** the Stripe webhook subtracts the units from that
  location's stock and adds a line to the sheet's "Order log" tab. Repeated
  notifications for the same order are ignored.

WhatsApp, Yape and in-person (Izipay) sales are not subtracted automatically;
update Peru stock in the sheet by hand.

If the sheet can't be reached, the site lets orders through rather than
blocking all sales, and logs an error in Vercel.

## One-time setup (about 10 minutes)

1. **Create the sheet.** In Google Drive: New → File upload → `Pouchamama Inventory.xlsx`,
   then open it and choose File → Save as Google Sheets. (Optional: select the
   Available columns and Insert → Checkbox.)
2. **Add the script.** In the Google Sheet: Extensions → Apps Script. Delete the
   sample code, paste in `scripts/inventory-apps-script.gs`, and save.
3. **Set a password.** In Apps Script: Project Settings (gear) → Script properties →
   Add property `INVENTORY_TOKEN` with a long random value.
4. **Deploy.** Deploy → New deployment → Select type: Web app.
   Execute as **Me**, Who has access **Anyone**. Authorize when asked.
   Copy the **Web app URL** (ends in `/exec`).
5. **Connect the site.** Vercel → Project → Settings → Environment Variables:
   - `INVENTORY_URL` = the web app URL
   - `INVENTORY_TOKEN` = the same password as step 3

   Then redeploy.

If you later edit the script, use Deploy → Manage deployments → Edit → New version,
so the URL stays the same.

## Sheet rules

| Column | Meaning |
|---|---|
| ID | Matches the website's product ID; sizes look like `8-20g`. Don't edit. |
| US available / Peru available | TRUE = can be ordered for that location |
| US stock / Peru stock | Units on hand. Blank = don't count. 0 = sold out. |

Products not listed in the sheet are treated as available with no limit, so
add a row whenever you add a product to `lib/products.ts`.
