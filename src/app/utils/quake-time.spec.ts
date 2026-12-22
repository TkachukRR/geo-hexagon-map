import { formatQuakeTime } from './quake-time';

describe('formatQuakeTime', () => {
  it('shows the date and time in UTC', () => {
    expect(formatQuakeTime(Date.UTC(2026, 11, 10, 8, 45, 30))).toBe('10 Dec 2026, 08:45 UTC');
  });
});
