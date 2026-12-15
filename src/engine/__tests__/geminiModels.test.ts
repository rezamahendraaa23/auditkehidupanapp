import { describe, expect, it } from 'vitest';
import { modelLabel, rankFlashModels } from '../geminiModels';
import { sanitizeVisuals } from '../financeAi';

const gen = ['generateContent', 'countTokens'];

describe('picking Gemini models from Google\'s live list', () => {
  it('puts the newest stable full Flash first, keeps one Lite, drops odd variants', () => {
    const ranked = rankFlashModels([
      { name: 'models/gemini-2.5-flash', supportedGenerationMethods: gen },
      { name: 'models/gemini-3.8-flash', supportedGenerationMethods: gen },
      { name: 'models/gemini-3.8-flash-lite', supportedGenerationMethods: gen },
      { name: 'models/gemini-3.8-flash-image', supportedGenerationMethods: gen },
      { name: 'models/gemini-3.8-flash-preview-tts', supportedGenerationMethods: gen },
      { name: 'models/gemini-3.9-flash-preview-01', supportedGenerationMethods: gen },
      { name: 'models/gemini-flash-latest', supportedGenerationMethods: gen },
      { name: 'models/gemini-3.8-pro', supportedGenerationMethods: gen },
      { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
      { name: 'models/gemini-4.0-flash', supportedGenerationMethods: ['countTokens'] },
    ]);
    expect(ranked).toEqual(['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-3.8-flash-lite']);
  });

  it('falls to the alias and Lite only when nothing better exists', () => {
    expect(
      rankFlashModels([
        { name: 'models/gemini-flash-lite-latest', supportedGenerationMethods: gen },
        { name: 'models/gemini-flash-latest', supportedGenerationMethods: gen },
      ])
    ).toEqual(['gemini-flash-latest', 'gemini-flash-lite-latest']);
  });

  it('labels model ids for people', () => {
    expect(modelLabel('gemini-3.8-flash')).toBe('Gemini 3.8 Flash');
    expect(modelLabel('gemini-flash-latest')).toBe('Gemini Flash terbaru');
    expect(modelLabel('gemini-3.8-flash-lite')).toBe('Gemini 3.8 Flash Lite');
  });
});

describe('Kala answer cards', () => {
  it('keeps well-formed visuals and trims them to size', () => {
    const v = sanitizeVisuals({
      highlights: [
        { label: 'Total keluar', value: 'Rp234.000', tone: 'bad' },
        { label: 'vs minggu lalu', value: '-12%', tone: 'weird' },
        { label: '', value: 'x', tone: 'good' },
      ],
      breakdown: {
        title: 'Per kategori',
        items: [
          { label: 'Transportasi', amount: 40000 },
          { label: 'Konsumsi', amount: 170000 },
          { label: 'Nol', amount: 0 },
        ],
      },
      table: { title: 'Banding', columns: ['Kategori', 'Ini', 'Lalu'], rows: [['Konsumsi', 'Rp1', 'Rp2'], 'bukan baris'] },
    });
    expect(v?.highlights).toEqual([
      { label: 'Total keluar', value: 'Rp234.000', tone: 'bad' },
      { label: 'vs minggu lalu', value: '-12%', tone: 'neutral' },
    ]);
    expect(v?.breakdown?.items.map((i) => i.label)).toEqual(['Konsumsi', 'Transportasi']);
    expect(v?.table?.rows).toEqual([['Konsumsi', 'Rp1', 'Rp2']]);
  });

  it('returns nothing when there is nothing usable', () => {
    expect(sanitizeVisuals({ highlights: [], table: { columns: ['a'], rows: [['b']] } })).toBeUndefined();
  });
});
