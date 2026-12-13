import { describe, it, expect } from 'vitest';
import { render } from 'preact';
import { TeamBadge, teamInitials } from '../../src/components/Badges';

describe('teamInitials', () => {
  it('uses the first three letters of a one-word name', () => {
    expect(teamInitials('Arsenal')).toBe('ARS');
    expect(teamInitials('Bournemouth')).toBe('BOU');
  });
  it('uses the first letters of two words, skipping club words', () => {
    expect(teamInitials('Real Madrid')).toBe('RM');
    expect(teamInitials('Inter Miami CF')).toBe('IM');
    expect(teamInitials('Brighton and Hove Albion')).toBe('BH');
    expect(teamInitials('Deportivo de A Coruña')).toBe('DA');
  });
  it('never returns an empty string', () => {
    expect(teamInitials('')).toBe('?');
    expect(teamInitials('FC')).toBe('?');
  });
});

describe('TeamBadge', () => {
  it('shows the logo image when there is one', () => {
    const el = document.createElement('div');
    render(<TeamBadge src="https://r2.thesportsdb.com/x.png" name="Arsenal" />, el);
    expect(el.querySelector('img')?.getAttribute('src')).toBe('https://r2.thesportsdb.com/x.png');
  });
  it('shows initials, hidden from screen readers, when there is no logo', () => {
    const el = document.createElement('div');
    render(<TeamBadge src={null} name="Arsenal" />, el);
    const span = el.querySelector('.match-card__badge--initials');
    expect(span?.textContent).toBe('ARS');
    expect(span?.getAttribute('aria-hidden')).toBe('true');
  });
});
