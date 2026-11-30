---
name: hisab-kitab
description: Indian household & kirana ledger assistant for tracking expenses, wallets (Cash/Bank/UPI), udhaar (lending/borrowing), Hindi/Hinglish voice/text entries, and itemized bills.
---

# Hisab-Kitab Plugin Skill

Use this skill when logging, reviewing, or summarizing household and shop expenses inside **Hisab-Kitab**.

## Core Ledger Rules
- **Spaces / Khatas**: Isolate entries cleanly by Space (default `Personal`), with `₹0` initial wallet balances (`Cash / Rokda`, `Bank Account`, `UPI / GPay`).
- **Transaction Types**:
  - `EXPENSE`: Money spent (`Cash`, `UPI`, `Bank`).
  - `INCOME`: Salary, refunds, or money received.
  - `UDHAAR_GIVEN`: Money lent to someone (tracks unsettled balance).
  - `UDHAAR_TAKEN`: Money borrowed from someone.
  - `TRANSFER`: Wallet-to-wallet transfer (e.g., Bank to Cash).
- **Hinglish / Hindi Parsing**:
  - Extract item, quantity + unit (`kg`, `gm`, `ltr`, `ml`, `pcs`, `bag`), per-unit rate, total amount (`₹`), shop/vendor name, and wallet mode from phrases like `"Sharma dukan se 20 kilo shakkar 880 rupaye me cash laye"` or `"GPay se 250 doodh ke liye"`.
  - Normalize gram/milliliter units when computing per-kg / per-litre rates (`500 gm` at `₹400` equals `₹800/kg`).
- **Itemized Bill Review**: Keep every extracted line item editable (`Item`, `Qty`, `Unit`, `Rate`, `Price`) with automatic total recalculation.
