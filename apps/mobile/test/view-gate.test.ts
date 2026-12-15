import { afterEach, describe, expect, it, vi } from 'vitest';
import { courseFixturesEnabled, courseIsDiscoverable, courseIsPlayable, dedicatedPlayPath } from '../src/imagery/access';
import { chooseViews } from '../src/imagery/views';

describe('player view gate', () => {
  it('does not offer an unapproved plate or let it become the default', () => {
    const choice = chooseViews([
      { view: 'cinematic', sha256: 'ai', visuallyApproved: false },
      { view: 'tactical', sha256: 'naip', visuallyApproved: true },
    ]);
    expect(choice).toEqual({ available: ['tactical'], defaultView: 'tactical', showSelector: false });
    const both = chooseViews([
      { view: 'cinematic', sha256: 'ai', visuallyApproved: true },
      { view: 'tactical', sha256: 'naip', visuallyApproved: true },
    ]);
    expect(both.defaultView).toBe('cinematic');
    expect(both.showSelector).toBe(true);
  });

  it('sends Auburn and High Cedars to their own routes', () => {
    expect(dedicatedPlayPath('auburn')).toBe('/auburn/play');
    expect(dedicatedPlayPath('high-cedars')).toBe('/cedars/play');
    expect(dedicatedPlayPath('sample-links')).toBeNull();
  });

  it('hides synthetic courses and the view fixture outside dev', () => {
    const sample = { public: false, synthetic: true, status: 'draft' };
    const review = { public: false, synthetic: true, status: 'review' };
    expect(courseIsPlayable(sample, '0')).toBe(false);
    expect(courseIsPlayable(review, '0')).toBe(false);
    expect(courseIsPlayable(sample, undefined)).toBe(false);
    expect(courseIsDiscoverable(sample)).toBe(false);
    expect(courseIsDiscoverable(review)).toBe(false);
    expect(courseIsDiscoverable({ public: true, synthetic: false, status: 'shipped' })).toBe(true);
    expect(courseIsPlayable({ public: true, synthetic: false, status: 'shipped' }, '0')).toBe(true);
    expect(courseFixturesEnabled('0')).toBe(false);
    expect(courseFixturesEnabled(undefined)).toBe(false);
  });

  it('reads the shell flag only when the caller omits it', () => {
    vi.stubEnv('EXPO_PUBLIC_FOUNDER_TOOLS', '0');
    const sample = { public: false, synthetic: true, status: 'draft' };
    expect(courseFixturesEnabled()).toBe(false);
    expect(courseIsPlayable(sample)).toBe(false);
    expect(courseFixturesEnabled(undefined)).toBe(false);
    expect(courseIsPlayable(sample, undefined)).toBe(false);
    vi.stubEnv('EXPO_PUBLIC_FOUNDER_TOOLS', '1');
    expect(courseFixturesEnabled()).toBe(true);
    expect(courseIsPlayable(sample)).toBe(true);
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});
