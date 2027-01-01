import { describe, it, expect } from 'vitest';
import { canModerate, isRestrictionActive, suspensionEnd } from '../../supabase/functions/_shared/accountRules';

const now = new Date('2027-01-01T12:00:00Z');

describe('account moderation rules', () => {
  it('ends a suspension after the chosen number of days', () => {
    const end = suspensionEnd(7, now);
    expect(end).toBe('2027-01-08T12:00:00.000Z');
    expect(isRestrictionActive(end, new Date('2027-01-08T11:59:00Z'))).toBe(true);
    expect(isRestrictionActive(end, new Date('2027-01-08T12:01:00Z'))).toBe(false);
  });

  it('keeps a ban in place with no end date', () => {
    expect(isRestrictionActive(null, new Date('2099-01-01T00:00:00Z'))).toBe(true);
  });

  it('allows action on other accounts only, never on yourself or an admin', () => {
    expect(canModerate({ id: 'other', isAdmin: false }, 'me')).toBe(true);
    expect(canModerate({ id: 'me', isAdmin: false }, 'me')).toBe(false);
    expect(canModerate({ id: 'other', isAdmin: true }, 'me')).toBe(false);
  });
});
