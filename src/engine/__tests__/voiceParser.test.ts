import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../../data/defaults';
import {
  extractIndonesianAmount,
  findCategoryByKeyword,
  parseIndonesianVoiceInput,
} from '../voiceParser';
import type { SavingsGoal } from '../../types/finance';

describe('Indonesian voice note parser and category keyword mapping', () => {
  it('parses spoken Indonesian shorthand amounts cleanly', () => {
    expect(extractIndonesianAmount('parkir 2rb').amount).toBe(2000);
    expect(extractIndonesianAmount('parkir 20 ribu').amount).toBe(20000);
    expect(extractIndonesianAmount('kopi 28k').amount).toBe(28000);
    expect(extractIndonesianAmount('gaji 9,5 juta').amount).toBe(9500000);
    expect(extractIndonesianAmount('makan siang 22.500').amount).toBe(22500);
    expect(extractIndonesianAmount('bensin lima puluh ribu').amount).toBe(50000);
    expect(extractIndonesianAmount('nabung setengah juta').amount).toBe(500000);
  });

  it('quick-note chips like "Bensin" resolve to their keyword category', () => {
    const cats = DEFAULT_CATEGORIES.map((c) =>
      c.id === 'cat_transport' ? { ...c, keywords: ['bensin', 'parkir', 'ojol'] } : c
    );
    expect(findCategoryByKeyword('Bensin', cats, 'expense')?.category.id).toBe('cat_transport');
    expect(findCategoryByKeyword('isi bensin motor', cats, 'expense')?.category.id).toBe(
      'cat_transport'
    );
    expect(findCategoryByKeyword('xyz tanpa kata kunci', cats, 'expense')).toBeNull();
  });

  it('maps "parkir 2rb" directly to Transportasi expense Rp2.000', () => {
    const res = parseIndonesianVoiceInput(
      'parkir 2rb',
      DEFAULT_CATEGORIES,
      [],
      'cat_konsumsi'
    );
    expect(res.type).toBe('expense');
    expect(res.categoryId).toBe('cat_transport');
    expect(res.amount).toBe(2000);
    expect(res.note).toBe('Parkir');
    expect(res.matchedKeyword).toBe('parkir');
  });

  it('detects salary income, custom keywords, and savings goals automatically', () => {
    const salary = parseIndonesianVoiceInput(
      'gaji bulan ini 8,5 juta',
      DEFAULT_CATEGORIES,
      [],
      'cat_konsumsi'
    );
    expect(salary.type).toBe('income');
    expect(salary.categoryId).toBe('inc_gaji');
    expect(salary.amount).toBe(8500000);

    const goals: SavingsGoal[] = [
      {
        id: 'g_darurat',
        name: 'Dana Darurat',
        targetAmount: 30000000,
        initialSaved: 0,
        targetDate: null,
        color: '#157A4C',
        icon: 'shield',
        createdAt: '',
        updatedAt: '',
        deletedAt: null,
      },
    ];
    const saving = parseIndonesianVoiceInput(
      'nabung dana darurat 1,5jt',
      DEFAULT_CATEGORIES,
      goals,
      'cat_konsumsi'
    );
    expect(saving.type).toBe('saving');
    expect(saving.goalId).toBe('g_darurat');
    expect(saving.amount).toBe(1500000);

    // Custom keyword added by user on Kesehatan
    const customCats = DEFAULT_CATEGORIES.map((c) =>
      c.id === 'cat_kesehatan' ? { ...c, keywords: ['gym', 'fisioterapi'] } : c
    );
    const gym = parseIndonesianVoiceInput(
      'gym bulanan 350rb',
      customCats,
      [],
      'cat_konsumsi'
    );
    expect(gym.categoryId).toBe('cat_kesehatan');
    expect(gym.amount).toBe(350000);
  });
});
