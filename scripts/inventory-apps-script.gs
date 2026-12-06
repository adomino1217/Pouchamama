/**
 * Pouchamama inventory — Google Apps Script web app.
 *
 * The website reads availability from the "Inventory" tab and, after each
 * paid card order, asks this script to subtract the sold units from the
 * right location (US or Peru). Every automatic change is written to the
 * "Order log" tab.
 *
 * Setup (once):
 *  1. In the sheet: Extensions → Apps Script. Replace the code with this file.
 *  2. Project Settings (gear icon) → Script properties → Add property:
 *       INVENTORY_TOKEN = a long random password (also put it in Vercel).
 *  3. Deploy → New deployment → type "Web app".
 *       Execute as: Me.  Who has access: Anyone.
 *     Copy the web app URL into Vercel as INVENTORY_URL.
 */

const INVENTORY_TAB = "Inventory";
const LOG_TAB = "Order log";

function doGet(e) {
  if (!authorized_(e.parameter.token)) return json_({ error: "unauthorized" });
  return json_({ items: readInventory_() });
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ error: "bad request" });
  }
  if (!authorized_(body.token)) return json_({ error: "unauthorized" });
  if (body.action !== "decrement") return json_({ error: "unknown action" });

  const location = body.location === "us" ? "us" : "peru";
  const orderId = String(body.orderId || "");
  const items = Array.isArray(body.items) ? body.items : [];

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const log = ss.getSheetByName(LOG_TAB) || ss.insertSheet(LOG_TAB);
    if (log.getLastRow() === 0) {
      log.appendRow(["Time", "Order", "Location", "Item ID", "Product", "Qty", "Stock after"]);
    }

    // Stripe can send the same order twice: skip orders already logged.
    if (orderId && log.getLastRow() > 1) {
      const logged = log.getRange(2, 2, log.getLastRow() - 1, 1).getValues().flat();
      if (logged.indexOf(orderId) !== -1) return json_({ ok: true, duplicate: true });
    }

    const sheet = ss.getSheetByName(INVENTORY_TAB);
    const values = sheet.getDataRange().getValues();
    const header = values[0].map((h) => String(h).trim().toLowerCase());
    const idCol = header.indexOf("id");
    const nameCol = header.indexOf("product");
    const stockCol = header.indexOf(location === "us" ? "us stock" : "peru stock");

    items.forEach((item) => {
      const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));
      const row = values.findIndex((r, i) => i > 0 && String(r[idCol]).trim() === String(item.id));
      let after = "not in sheet";
      let name = item.name || "";
      if (row > 0) {
        name = values[row][nameCol];
        const current = values[row][stockCol];
        if (current === "" || current === null) {
          after = "not counted";
        } else {
          after = Number(current) - qty;
          sheet.getRange(row + 1, stockCol + 1).setValue(after);
        }
      }
      log.appendRow([new Date(), orderId, location === "us" ? "US" : "Peru", item.id, name, qty, after]);
    });
    return json_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

function readInventory_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(INVENTORY_TAB);
  const values = sheet.getDataRange().getValues();
  const header = values[0].map((h) => String(h).trim().toLowerCase());
  const col = (name) => header.indexOf(name);
  const yes = (v) => v === true || /^(true|yes|sí|si|y|1|x)$/i.test(String(v).trim());
  const num = (v) => (v === "" || v === null ? null : Number(v));

  return values
    .slice(1)
    .filter((r) => String(r[col("id")]).trim() !== "")
    .map((r) => ({
      id: String(r[col("id")]).trim(),
      us: { available: yes(r[col("us available")]), stock: num(r[col("us stock")]) },
      peru: { available: yes(r[col("peru available")]), stock: num(r[col("peru stock")]) },
    }));
}

function authorized_(token) {
  const expected = PropertiesService.getScriptProperties().getProperty("INVENTORY_TOKEN");
  return Boolean(expected) && token === expected;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
