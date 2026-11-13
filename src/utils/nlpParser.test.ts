import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHinglishText, parseBankSms } from './nlpParser';

test('parseHinglishText: "Papa ne 500 cash diye sabzi ke"', () => {
  const result = parseHinglishText('Papa ne 500 cash diye sabzi ke');
  assert.equal(result.amount, 500);
  assert.equal(result.payerName, 'Dad');
  assert.equal(result.walletSuggestion, 'Cash');
  assert.equal(result.categorySuggestion, 'Groceries & Vegetables');
  assert.equal(result.type, 'EXPENSE');
});

test('parseHinglishText: "1200 petrol cash bhaiya"', () => {
  const result = parseHinglishText('1200 petrol cash bhaiya');
  assert.equal(result.amount, 1200);
  assert.equal(result.payerName, 'Bhaiya');
  assert.equal(result.walletSuggestion, 'Cash');
  assert.equal(result.categorySuggestion, 'Fuel & Transport');
  assert.equal(result.type, 'EXPENSE');
});

test('parseHinglishText: "Sharma ji ko 5000 udhaar diye"', () => {
  const result = parseHinglishText('Sharma ji ko 5000 udhaar diye');
  assert.equal(result.amount, 5000);
  assert.equal(result.type, 'UDHAAR_GIVEN');
});

test('parseBankSms: SBI UPI debited SMS', () => {
  const sms = 'Dear SBI User, your A/C ending 4821 debited by Rs 450.00 on 12-Nov-26 via UPI transfer to RELIANCE RETAIL Ref 62391283';
  const parsed = parseBankSms(sms);
  assert.equal(parsed.isBankSms, true);
  assert.equal(parsed.amount, 450);
  assert.equal(parsed.accountLast4, '4821');
  assert.equal(parsed.bankName, 'SBI Savings');
  assert.equal(parsed.vendor, 'RELIANCE RETAIL');
});

test('parseHinglishText: "Sharma ji ne 2000 wapas diye"', () => {
  const result = parseHinglishText('Sharma ji ne 2000 wapas diye');
  assert.equal(result.amount, 2000);
  assert.equal(result.type, 'INCOME');
});

test('parseHinglishText: "SBI se 5000 Cash me transfer kiya"', () => {
  const result = parseHinglishText('SBI se 5000 Cash me transfer kiya');
  assert.equal(result.amount, 5000);
  assert.equal(result.type, 'TRANSFER');
  assert.equal(result.walletSuggestion, 'SBI Savings');
});

test('parseHinglishText: "GPay se 250 doodh ke liye", "5000 salary aayi", "Ramesh ko 500 udhaar diye"', () => {
  const gpayMilk = parseHinglishText('GPay se 250 doodh ke liye');
  assert.equal(gpayMilk.amount, 250);
  assert.equal(gpayMilk.type, 'EXPENSE');
  assert.equal(gpayMilk.walletSuggestion, 'UPI / GPay');
  assert.equal(gpayMilk.categorySuggestion, 'Milk & Dairy');

  const salaryIn = parseHinglishText('5000 salary aayi');
  assert.equal(salaryIn.amount, 5000);
  assert.equal(salaryIn.type, 'INCOME');
  assert.equal(salaryIn.categorySuggestion, 'Salary & Income');

  const rameshUdhaar = parseHinglishText('Ramesh ko 500 udhaar diye');
  assert.equal(rameshUdhaar.amount, 500);
  assert.equal(rameshUdhaar.type, 'UDHAAR_GIVEN');
  assert.equal(rameshUdhaar.vendor, 'Ramesh');
});


