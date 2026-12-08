import { formatRemaining } from './clock';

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
