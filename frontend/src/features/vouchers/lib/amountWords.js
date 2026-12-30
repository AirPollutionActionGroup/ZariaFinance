/**
 * An amount in words, the Indian way (lakh, crore), as printed on a voucher:
 * 125000.5 → 'Rupees One Lakh Twenty Five Thousand and Fifty Paise only'.
 */
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

/** 0–99 → words ('' for 0). */
const twoDigits = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);

/** 0–999 → words ('' for 0). */
const threeDigits = (n) => {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', twoDigits(rest)].filter(Boolean).join(' ');
};

/** A whole number → words in the Indian system ('Zero' for 0). */
export function numberInWords(whole) {
  let n = Math.floor(Math.abs(Number(whole) || 0));
  if (n === 0) return 'Zero';
  const parts = [];
  const crore = Math.floor(n / 1e7);
  n %= 1e7;
  // Above 99 crore the crore count is itself said in words ("One Hundred Twenty Crore").
  if (crore) parts.push(`${numberInWords(crore)} Crore`);
  const lakh = Math.floor(n / 1e5);
  n %= 1e5;
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  const thousand = Math.floor(n / 1e3);
  n %= 1e3;
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (n) parts.push(threeDigits(n));
  return parts.join(' ');
}

/** 500 → 'Rupees Five Hundred only'; 10.5 → 'Rupees Ten and Fifty Paise only'. */
export function amountInWords(amount) {
  const total = Math.round(Math.abs(Number(amount) || 0) * 100);
  const rupees = Math.floor(total / 100);
  const paise = total % 100;
  if (!rupees && !paise) return 'Rupees Zero only';
  const r = rupees ? `Rupees ${numberInWords(rupees)}` : '';
  const p = paise ? `${twoDigits(paise)} Paise` : '';
  return `${[r, p].filter(Boolean).join(' and ')} only`;
}
