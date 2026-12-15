import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../../data/defaults';
import { parsePaymentNotice, parseRupiah, type PaymentNotice } from '../paymentNotification';

const toIso = () => '2026-12-16';
const notice = (title: string, text: string, app = 'GoPay'): PaymentNotice => ({
  id: 'n1', pkg: 'com.gojek.app', app, title, text, postedAt: 0,
});
const parse = (title: string, text: string, app?: string) =>
  parsePaymentNotice(notice(title, text, app), DEFAULT_CATEGORIES, 'cat_konsumsi', toIso);

describe('payment notifications to suggestions', () => {
  it('reads Rupiah amounts in their many spellings', () => {
    expect(parseRupiah('Rp25.000')).toBe(25000);
    expect(parseRupiah('Rp 1.250.000,00')).toBe(1250000);
    expect(parseRupiah('IDR 50,000.00')).toBe(50000);
    expect(parseRupiah('sebesar Rp12.500 berhasil')).toBe(12500);
  });

  it('turns a QRIS payment into an expense with the shop name', () => {
    const s = parse('Pembayaran berhasil', 'Pembayaran QRIS Rp25.000 ke INDOMARET CIPAGANTI berhasil.');
    expect(s).toMatchObject({ type: 'expense', amount: 25000, method: 'QRIS', merchant: 'Indomaret Cipaganti' });
    expect(s?.note).toBe('Indomaret Cipaganti (QRIS)');
  });

  it('handles bank and e-wallet wording', () => {
    expect(parse('BCA', 'Transaksi debit Rp150.000 di SPBU PERTAMINA 34.401')).toMatchObject({
      type: 'expense', amount: 150000, merchant: 'Spbu Pertamina 34',
    });
    expect(parse('DANA', 'Kamu berhasil bayar Rp 32.000 ke Kopi Kenangan')).toMatchObject({
      type: 'expense', amount: 32000, merchant: 'Kopi Kenangan',
    });
  });

  it('turns incoming money into income', () => {
    expect(parse('Dana masuk', 'Kamu menerima Rp500.000 dari BUDI SANTOSO')).toMatchObject({
      type: 'income', amount: 500000, merchant: 'Budi Santoso',
    });
  });

  it('keeps real receipts that mention savings or cashback', () => {
    expect(parse('GoPay', 'Pembayaran QRIS Rp25.000 berhasil. Kamu hemat Rp2.000')).toMatchObject({ amount: 25000 });
    expect(parse('ShopeePay', 'Pembayaran Rp50.000 berhasil, cashback Rp5.000 masuk ke koin')).toMatchObject({ amount: 50000 });
    expect(parse('DANA', 'Top up Rp50.000 ke DANA berhasil diterima')).toBeNull();
    expect(parse('DANA', 'Top up Rp50.000 berhasil diterima')).toBeNull();
  });

  it('keeps a real payment that mentions an admin fee', () => {
    expect(parse('BCA', 'Pembayaran QRIS Rp25.000 ke Indomaret berhasil. Biaya admin. Rp0')).toMatchObject({ amount: 25000 });
  });

  it('reads credit-card purchases as spending and transfers to you as income', () => {
    expect(parse('BCA', 'Transaksi kartu kredit Rp250.000 di Tokopedia berhasil')).toMatchObject({ type: 'expense', amount: 250000 });
    expect(parse('BRI', 'Transfer ke rekening Anda Rp1.000.000 berhasil diterima')).toMatchObject({ type: 'income', amount: 1000000 });
  });

  it('ignores promos, OTPs, reminders, failures and top-ups', () => {
    expect(parse('Shopee', 'Gratis ongkir! Belanja min. Rp50.000')).toBeNull();
    expect(parse('Tokopedia', 'Belanja min. Rp75.000 untuk pembayaran QRIS')).toBeNull();
    expect(parse('GoPay', 'Dapat cashback Rp10.000 untuk transaksi pertama')).toBeNull();
    expect(parse('DANA', 'Pembayaran Rp30.000 ditolak')).toBeNull();
    expect(parse('Promo', 'Diskon hingga Rp50.000 untuk pembayaran QRIS!')).toBeNull();
    expect(parse('OTP', 'Kode OTP untuk transaksi Rp100.000: 123456. Jangan berikan ke siapa pun')).toBeNull();
    expect(parse('Tagihan', 'Tagihan Rp300.000 jatuh tempo besok, segera bayar')).toBeNull();
    expect(parse('Gagal', 'Pembayaran Rp20.000 gagal')).toBeNull();
    expect(parse('GoPay', 'Top up Rp100.000 berhasil')).toBeNull();
    expect(parse('Info', 'Saldo kamu Rp1.000.000')).toBeNull();
  });
});
