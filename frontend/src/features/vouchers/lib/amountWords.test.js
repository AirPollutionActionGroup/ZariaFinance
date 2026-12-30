import { describe, expect, it } from 'vitest';
import { amountInWords, numberInWords } from './amountWords.js';

describe('amountInWords', () => {
  it('says rupees the Indian way', () => {
    expect(amountInWords(500)).toBe('Rupees Five Hundred only');
    expect(amountInWords(1075500)).toBe('Rupees Ten Lakh Seventy Five Thousand Five Hundred only');
    expect(amountInWords(125000.5)).toBe('Rupees One Lakh Twenty Five Thousand and Fifty Paise only');
    expect(amountInWords(36300000)).toBe('Rupees Three Crore Sixty Three Lakh only');
    expect(amountInWords(0.75)).toBe('Seventy Five Paise only');
    expect(amountInWords(0)).toBe('Rupees Zero only');
  });

  it('handles teens, round numbers and very large crores', () => {
    expect(numberInWords(19)).toBe('Nineteen');
    expect(numberInWords(100000)).toBe('One Lakh');
    expect(numberInWords(1001)).toBe('One Thousand One');
    expect(numberInWords(1234567890)).toBe('One Hundred Twenty Three Crore Forty Five Lakh Sixty Seven Thousand Eight Hundred Ninety');
  });
});
