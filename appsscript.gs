/**
 * Toko Layang Layang - Voorraad & Bestel API (Google Apps Script)
 * Voorkomt dubbele verkoop bij gelijktijdige bestellingen via LockService.
 */

function doGet() {
  return jsonResponse({ ok: true, status: 'Toko Layang Layang API is actief' });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    // Wacht max. 10 seconden tot een eventuele gelijktijdige bestelling klaar is
    lock.waitLock(10000);

    const payload = JSON.parse(e.postData.contents);
    const items = payload.items || [];
    if (!items.length) {
      return jsonResponse({ ok: false, error: 'Geen gerechten in bestelling.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const menuSheet = ss.getSheets()[0]; // Eerste tabblad met het menu
    const data = menuSheet.getDataRange().getValues();
    const headers = data[0].map(h => String(h).trim().toLowerCase());

    const colName = headers.indexOf('naam van gerecht');
    const colUnit = headers.indexOf('eenheid');
    const colAvail = headers.indexOf('beschikbaar');
    const colStock = headers.indexOf('voorraad');

    if (colName === -1 || colStock === -1) {
      return jsonResponse({ ok: false, error: 'Kolommen "Naam van gerecht" of "Voorraad" niet gevonden.' });
    }

    const updates = []; // { rowIndex (1-based), newStock }
    const issues = [];

    // Stap 1: Controleer ALLE bestelde items vóórdat we iets wegschrijven
    for (const item of items) {
      const targetKey = item.key || `${item.naam}|${item.eenheid}`;
      let foundRow = -1;

      for (let r = 1; r < data.length; r++) {
        const rowName = String(data[r][colName] || '').trim();
        const rowUnit = String(data[r][colUnit] || '').trim();
        const rowKey = `${rowName}|${rowUnit}`;

        if (rowKey === targetKey || rowName === item.naam) {
          foundRow = r;
          break;
        }
      }

      if (foundRow === -1) {
        issues.push(`${item.naam} staat niet meer op het menu.`);
        continue;
      }

      const avail = colAvail !== -1 ? String(data[foundRow][colAvail] || '').trim().toLowerCase() : 'ja';
      if (avail === 'nee') {
        issues.push(`${item.naam} is niet meer beschikbaar.`);
        continue;
      }

      const rawStock = String(data[foundRow][colStock] ?? '').trim().replace(',', '.');
      // Lege voorraadcel = voorraad wordt niet bijgehouden (altijd op voorraad)
      if (rawStock === '') continue;

      const currentStock = parseFloat(rawStock);
      const unitStr = String(data[foundRow][colUnit] || item.eenheid || '');
      const perGram = /100\s*gram/i.test(unitStr);
      const needed = perGram ? item.aantal * 100 : item.aantal;

      if (isNaN(currentStock) || currentStock < needed) {
        const left = isNaN(currentStock) ? 0 : (perGram ? `${Math.floor(currentStock)} g` : `${Math.floor(currentStock)}×`);
        issues.push(`${item.naam}: voorraad is op (nog ${left} beschikbaar).`);
      } else {
        updates.push({
          row: foundRow + 1,
          col: colStock + 1,
          newStock: Math.max(0, currentStock - needed)
        });
      }
    }

    // Stap 2: Bij onvoldoende voorraad -> stop zonder wegschrijven
    if (issues.length > 0) {
      return jsonResponse({
        ok: false,
        error: 'Bestelling geweigerd: voorraad onvoldoende.',
        issues: issues
      });
    }

    // Stap 3: Alles beschikbaar -> schrijf nieuwe voorraad direct weg
    for (const u of updates) {
      menuSheet.getRange(u.row, u.col).setValue(u.newStock);
    }

    // Stap 4: Log de bestelling op een tabblad "Bestellingen"
    logOrder(ss, payload);
    SpreadsheetApp.flush();

    return jsonResponse({
      ok: true,
      orderId: payload.orderId,
      message: 'Voorraad bijgewerkt en bestelling geregistreerd.'
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: 'Serverfout: ' + err.message });
  } finally {
    lock.releaseLock();
  }
}

function logOrder(ss, payload) {
  let orderSheet = ss.getSheetByName('Bestellingen');
  if (!orderSheet) {
    orderSheet = ss.insertSheet('Bestellingen');
    orderSheet.appendRow(['Order ID', 'Tijdstip', 'Naam', 'Telefoon', 'Afhaaltijd', 'Gerechten', 'Totaal', 'Opmerking']);
  }
  const summary = (payload.items || [])
    .map(i => `${i.aantal}x ${i.naam} (${i.eenheid})`)
    .join(', ');

  orderSheet.appendRow([
    payload.orderId || '',
    new Date().toLocaleString('nl-NL'),
    payload.customer?.name || '',
    payload.customer?.phone || '',
    payload.pickupTime || '',
    summary,
    payload.total || 0,
    payload.notes || ''
  ]);
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
