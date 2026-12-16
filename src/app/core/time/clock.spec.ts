import { days, formatRemaining, formatRemainingInDays } from './clock';

describe('formatRemaining', () => {
  const second = 1000;
  const minute = 60 * second;
  const hour = 60 * minute;
  const day = 24 * hour;

  it('shows days and hours for more than a day', () => {
    expect(formatRemaining(3 * day + 4 * hour + 59 * minute)).toBe('3 d 4 h');
  });

  it('shows hours, minutes and seconds below a day', () => {
    expect(formatRemaining(2 * hour + 14 * minute + 33 * second + 999)).toBe('02:14:33');
    expect(formatRemaining(day - 1)).toBe('23:59:59');
  });

  it('returns null once the end has passed', () => {
    expect(formatRemaining(0)).toBeNull();
    expect(formatRemaining(-5 * second)).toBeNull();
  });
});

describe('formatRemainingInDays', () => {
  const hour = 3_600_000;
  const day = 24 * hour;

  it('names the days in Slovenian, with the hours', () => {
    expect(formatRemainingInDays(day + 3 * hour)).toBe('1 dan 3 h');
    expect(formatRemainingInDays(2 * day)).toBe('2 dneva 0 h');
    expect(formatRemainingInDays(4 * day + 23 * hour)).toBe('4 dnevi 23 h');
    expect(formatRemainingInDays(13 * day + 5 * hour)).toBe('13 dni 5 h');
  });

  it('counts down the last day to the second, and ends with null', () => {
    expect(formatRemainingInDays(day - 1)).toBe('23:59:59');
    expect(formatRemainingInDays(0)).toBeNull();
  });
});

describe('days', () => {
  it('follows the last two digits', () => {
    expect([1, 2, 3, 5, 11, 12, 21, 101, 102, 104].map(days)).toEqual([
      '1 dan',
      '2 dneva',
      '3 dnevi',
      '5 dni',
      '11 dni',
      '12 dni',
      '21 dni',
      '101 dan',
      '102 dneva',
      '104 dnevi',
    ]);
  });
});

