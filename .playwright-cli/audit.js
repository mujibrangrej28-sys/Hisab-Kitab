async (page) => {
  const report = {};
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.setViewportSize({ width: 430, height: 900 });

  // 1. Test Manual Entry (Expense) in Professional Mode
  await page.getByRole("button", { name: "+ Manual Entry" }).first().click();
  await page.getByPlaceholder(/Shakkar/i).fill("Aata");
  await page.getByPlaceholder("0.00").fill("250");
  await page.getByRole("button", { name: /Save/i }).click();
  report.afterAddBalanceVisible = await page.locator("text=-250").first().isVisible().catch(() => false);

  // 2. Test Udhaar Khata tab (Pro Mode) - check if Phone Number field exists
  await page.getByRole("button", { name: "Udhaar" }).click();
  await page.locator("main button.bg-amber-600").first().click();
  report.udhaarHasPhoneField = await page.locator('input[type="tel"]').count();
  await page.getByPlaceholder(/Sharma Ji/i).fill("Ramesh");
  await page.getByPlaceholder(/0\.00/).fill("500");
  await page.getByRole("button", { name: /Save Udhaar/i }).click();

  // 3. Test Ledger edit on Udhaar -> check if QuickAddModal switches type!
  await page.getByRole("button", { name: "Ledger" }).click();
  await page.locator('button[title="Edit"]').first().click();
  const activeTabClass = await page.locator('[role="dialog"] button:has-text("Expense")').getAttribute("class");
  report.editingUdhaarOpensAsExpenseTab = Boolean(activeTabClass && activeTabClass.includes("bg-rose-600"));
  await page.getByRole("button", { name: "Close modal" }).click();

  // 4. Test Calendar & Recurring reachability in DOM
  report.calendarButtonCount = await page.getByRole("button", { name: /Calendar/i }).count();
  report.recurringButtonCount = await page.getByRole("button", { name: /Recurring/i }).count();

  // 5. Open Settings -> Test Biometric Lock Now & Web bypass
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Lock App Now" }).click();
  report.lockScreenVisible = await page.locator("text=Hisab Kitab Locked").isVisible().catch(() => false);
  await page.getByRole("button", { name: /Use Fingerprint/i }).click();
  await page.waitForTimeout(200);
  report.unlockedWithoutAuthOnWeb = await page.getByRole("button", { name: "Settings" }).isVisible().catch(() => false);

  // 6. Test Bank SMS Toggle persistence across reload (Pro Mode Settings)
  await page.getByRole("button", { name: "Settings" }).click();
  const smsBtn = page.getByText("Bank SMS Auto-Parser").locator("xpath=ancestor::div[contains(@class,'justify-between')]//button").first();
  report.smsBefore = await smsBtn.innerText();
  await smsBtn.click();
  report.smsAfterClick = await smsBtn.innerText();
  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  const smsBtnAfterReload = page.getByText("Bank SMS Auto-Parser").locator("xpath=ancestor::div[contains(@class,'justify-between')]//button").first();
  report.smsAfterReload = await smsBtnAfterReload.innerText();

  // 7. Test Ask AI modal in Pro Mode
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Ask AI" }).first().click();
  await page.locator('[role="dialog"] input, [role="dialog"] textarea').first().fill("Mera total kharcha kitna hai?");
  await page.locator('[role="dialog"] button[type="submit"], [role="dialog"] button:has-text("Send")').first().click().catch(() => {});
  await page.waitForTimeout(3000);
  report.askAiDialogTextLen = await page.locator('[role="dialog"]').first().innerText().then(t => t.length).catch(() => 0);
  await page.locator('[role="dialog"] button[aria-label="Close"], [role="dialog"] button:has-text("Close")').first().click().catch(async () => {
    await page.keyboard.press("Escape");
  });

  // 8. Switch to Simple Mode -> test EN report label & Hindi toggle & 7-tap override
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /Simple Mode/i }).click();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.waitForTimeout(200);
  report.simpleScrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  report.simpleInnerWidth = await page.evaluate(() => window.innerWidth);
  report.simpleReportBtnTextInEN = await page.locator("header button", { hasText: /PDF/i }).innerText().catch(() => null);

  // Switch to Hindi
  await page.getByRole("button", { name: "Toggle Language" }).click();
  await page.waitForTimeout(150);
  report.simpleHindiScrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);

  // 9. Test 7-Tap Hidden API Override in Simple Mode Settings
  await page.getByRole("button", { name: /Settings|सेटिंग्स/i }).click();
  const verBtn = page.getByRole("button", { name: "App Android Version" });
  for (let i = 0; i < 4; i++) await verBtn.click();
  report.tap4Hint = await page.locator("text=/more tap/i").innerText().catch(() => null);
  for (let i = 0; i < 3; i++) await verBtn.click();
  report.overridePanelUnlocked = await page.getByTestId("hidden-api-override-panel").isVisible().catch(() => false);
  report.overrideTimerText = await page.getByTestId("override-countdown-timer").innerText().catch(() => null);

  return JSON.stringify(report, null, 2);
}
