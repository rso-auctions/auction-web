import { parseAmount } from './amount';

describe('parseAmount', () => {
  it.each([
    ['8600', 8600],
    ['8.600', 8600],
    ['1.250.000', 1_250_000],
    ['8600,5', 8600.5],
    ['8.600,50 €', 8600.5],
    ['8 600', 8600],
    ['8600.50', 8600.5],
    ['8.60', 8.6],
  ])('reads %s', (text, amount) => expect(parseAmount(text)).toBe(amount));

  it.each(['', 'sto', '8,600', '8.6000', '-5', '1e5', '8.60,5', '12,345'])('refuses "%s"', (text) =>
    expect(parseAmount(text)).toBeNull(),
  );
});
