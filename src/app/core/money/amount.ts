/**
 * Reads an amount as people type it in Slovenia: "8.600", "8600,50", "8 600 €", also "8600.5". Null if it is no
 * amount, or has more than two decimals.
 */
export function parseAmount(text: string): number | null {
  let digits = text.replace(/[\s€]/g, '');
  if (digits.includes(',')) {
    if (!/^(\d+|\d{1,3}(\.\d{3})+),\d{1,2}$/.test(digits)) {
      return null;
    }
    digits = digits.replaceAll('.', '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(digits)) {
    digits = digits.replaceAll('.', '');
  } else if (!/^\d+(\.\d{1,2})?$/.test(digits)) {
    return null;
  }
  return Number(digits);
}
