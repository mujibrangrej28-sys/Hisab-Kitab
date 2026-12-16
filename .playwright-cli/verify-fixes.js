async (page) => {
  const out = { step: "start" };
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    out.step = "initial_clear";
    await page.evaluate(() => localStorage.clear());
    await page.goto("http://localhost:3000", { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.getByRole("button", { name: "Udhaar" }).waitFor({ state: "visible", timeout: 10000 });

    // 1. Test Udhaar Phone Number & WhatsApp link
    out.step = "udhaar_add";
    await page.getByRole("button", { name: "Udhaar" }).click();
    await page.locator("main button.bg-amber-600").first().click();
    out.udhaarPhoneInputs = await page.locator('input[type="tel"]').count();
    await page.getByPlaceholder(/Sharma Ji/i).fill("Ramesh");
    await page.locator('input[type="tel"]').fill("9876543210");
    await page.getByPlaceholder(/0\.00/).fill("500");
    await page.getByRole("button", { name: /Save Udhaar/i }).click();
    out.whatsAppHref = await page.locator('a[href*="wa.me"]').first().getAttribute("href");

    // 2. Edit Udhaar from Ledger -> verify it preserves UDHAAR_GIVEN & does NOT turn into EXPENSE!
    out.step = "udhaar_edit";
    await page.getByRole("button", { name: "Ledger" }).click();
    await page.locator('button[title="Edit"]').first().click();
    out.hasUdhaarEditTabs = await page.locator('[role="dialog"] button:has-text("Udhaar Given")').isVisible().catch(() => false);
    await page.getByPlaceholder("0.00").fill("600");
    await page.getByRole("button", { name: /Save Changes/i }).click();
    const txAfterEdit = await page.evaluate(() => JSON.parse(localStorage.getItem("hisab_kitab_transactions_v3") || "[]"));
    out.udhaarTypePreserved = txAfterEdit[0]?.type;
    out.udhaarAmountUpdated = txAfterEdit[0]?.amount;

    // 3. Test QuickAddModal gm 2-way rate calculation (500 gm @ ₹400 = ₹800/kg)
    out.step = "quickadd_gm";
    await page.getByRole("button", { name: "+ Manual Entry" }).first().click();
    await page.getByPlaceholder(/Shakkar/i).fill("Tea, Green");
    await page.locator('[role="dialog"] select').first().selectOption("gm");
    await page.locator('[role="dialog"] input[type="number"]').first().fill("500");
    await page.getByPlaceholder("0.00").fill("400");
    out.quickAddGmRateFor500g400Rs = await page.locator('[role="dialog"] input[type="number"]').nth(1).inputValue();
    await page.getByPlaceholder(/Optional note/i).fill("Morning, tea");
    await page.getByRole("button", { name: /Save Entry/i }).click();

    // 3b. Test TRANSFER with custom destination wallet name
    out.step = "transfer_custom";
    await page.getByRole("button", { name: "+ Manual Entry" }).first().click();
    await page.locator('[role="dialog"] button:has-text("Transfer")').click();
    await page.locator('[role="dialog"] label', { hasText: /To Wallet|किसमें भेजा/i }).locator("..").locator("select").selectOption("__CUSTOM__");
    await page.getByPlaceholder(/New destination wallet name/i).fill("HDFC Vault");
    await page.getByPlaceholder("0.00").fill("1200");
    await page.getByRole("button", { name: /Save Entry/i }).click();
    out.transferCustomDest = await page.evaluate(() => {
      const txs = JSON.parse(localStorage.getItem("hisab_kitab_transactions_v3") || "[]");
      const wallets = JSON.parse(localStorage.getItem("hisab_kitab_wallets_v3") || "[]");
      const transferTx = txs.find((t) => t.type === "TRANSFER");
      return {
        transferCount: txs.filter((t) => t.type === "TRANSFER").length,
        destWalletCreated: wallets.some((w) => w.name === "HDFC Vault" && w.id === transferTx?.destinationWalletId),
      };
    });

    // 4. Test CSV Export & RFC-4180 CSV Import
    out.step = "csv_export_import";
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("button", { name: /Backup & Drive Sync/i }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Export CSV/i }).last().click(),
    ]);
    const dlPath = await download.path();
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const csvContent = Buffer.concat(chunks).toString("utf8");
    out.csvHasEscapedCommaField = csvContent.includes('"Tea, Green"') && csvContent.includes('"Morning, tea"');

    await page.evaluate(() => localStorage.setItem("hisab_kitab_transactions_v3", "[]"));
    await page.locator('input[type="file"][accept=".csv"]').setInputFiles(dlPath);
    await page.waitForTimeout(250);
    const importedTxs = await page.evaluate(() => JSON.parse(localStorage.getItem("hisab_kitab_transactions_v3") || "[]"));
    out.importedCount = importedTxs.length;
    out.importedTeaItem = importedTxs.find((t) => t.itemName === "Tea, Green")?.note;

    // 5. Test SMS Toggle Persistence & 6. Auto-Log Recurring Rule on boot
    out.step = "sms_toggle_and_autolog_boot";
    await page.getByRole("button", { name: /Settings & Security/i }).click();
    const smsBtn = page.getByText("Bank SMS Auto-Parser").locator("xpath=ancestor::div[contains(@class,'justify-between')]//button").first();
    await smsBtn.click(); // OFF
    await page.evaluate(() => {
      localStorage.setItem("hisab_kitab_subscriptions_v3", JSON.stringify([{
        id: "sub-rent-test",
        workspaceId: "ws-personal",
        title: "House Rent Auto",
        amount: 9500,
        frequency: "MONTHLY",
        billingCycleDay: 1,
        nextDueDate: Date.now(),
        walletId: "w-bank",
        categoryId: "c-rent",
        autoLogEnabled: true,
        notifyBeforeDays: 2,
        isActive: true,
        createdAt: Date.now()
      }]));
    });
    await page.goto("http://localhost:3000/?r=1", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.getByRole("button", { name: "Settings" }).waitFor({ state: "visible", timeout: 30000 });
    await page.getByRole("button", { name: "Settings" }).click();
    out.smsPersistedAfterReload = await page.getByText("Bank SMS Auto-Parser").locator("xpath=ancestor::div[contains(@class,'justify-between')]//button").first().innerText();
    out.autoLog = await page.evaluate(() => {
      const txs = JSON.parse(localStorage.getItem("hisab_kitab_transactions_v3") || "[]");
      const subs = JSON.parse(localStorage.getItem("hisab_kitab_subscriptions_v3") || "[]");
      return {
        autoLoggedTxFound: txs.some((t) => t.vendor === "House Rent Auto" && t.amount === 9500),
        lastAutoLoggedMonth: subs[0]?.lastAutoLoggedMonth || null,
      };
    });

    out.step = "desktop_screenshot";
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    if (await page.locator(".fixed.inset-0.z-50").first().isVisible().catch(() => false)) {
      await page.locator(".fixed.inset-0.z-50 button").first().click({ force: true }).catch(() => {});
      await page.waitForTimeout(150);
    }
    await page.getByRole("button", { name: "Ledger" }).click();
    await page.waitForTimeout(150);
    await page.screenshot({ path: ".playwright-cli/verify-fixes-desktop.png", animations: "disabled" });

    // 7. Test Biometric Lock on Web (must NOT bypass, must NOT show Default PIN: 1234) + visibilitychange auto-lock
    out.step = "biometric_lock";
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Lock App Now" }).click();
    out.lockVisible = await page.locator("text=Hisab Kitab Locked").isVisible();
    out.defaultPinHintExposed = await page.locator("text=Default PIN: 1234").isVisible().catch(() => false);
    await page.getByRole("button", { name: /Use Fingerprint/i }).click();
    await page.waitForTimeout(200);
    out.stillLockedAfterWebBioClick = await page.locator("text=Hisab Kitab Locked").isVisible();
    await page.getByPlaceholder("Enter 4-digit PIN").fill("1234");
    await page.getByRole("button", { name: "Unlock with PIN" }).click();
    await page.waitForTimeout(200);
    out.unlockedWithPin = !(await page.locator("text=Hisab Kitab Locked").isVisible().catch(() => false));

    // Close modal if still open so mobile view shows clean main app
    await page.keyboard.press("Escape");

    // 8. Mobile viewport check (390x844)
    out.step = "mobile_screenshot";
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    out.mobileScrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    await page.screenshot({ path: ".playwright-cli/verify-fixes-mobile.png", animations: "disabled" });
    out.step = "done";
  } catch (err) {
    out.error = String(err);
    out.bodyTextOnError = await page.evaluate(() => document.body?.innerText?.slice(0, 500) || "").catch(() => "");
  }
  return JSON.stringify(out, null, 2);
}
