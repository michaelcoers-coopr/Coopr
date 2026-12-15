import { describe, expect, it } from 'vitest';
import { persistedView, viewChoice } from '../src/imagery/views';

describe('view choice', () => {
  it('offers one view and no selector on the shipped courses', () => {
    const auburn = viewChoice('auburn', 1);
    const cedars = viewChoice('high-cedars', 1);
    const sample = viewChoice('sample-links', 1);
    expect(auburn).toEqual({ available: ['cinematic'], defaultView: 'cinematic', showSelector: false });
    expect(cedars).toEqual({ available: ['tactical'], defaultView: 'tactical', showSelector: false });
    expect(sample).toEqual({ available: [], defaultView: null, showSelector: false });
    expect(persistedView(cedars, 'cinematic')).toBe('tactical');
    expect(persistedView(auburn, 'cinematic')).toBe('cinematic');
  });

  it('keeps a selected view when the next hole still has it', () => {
    const choice = { available: ['cinematic', 'tactical'] as const, defaultView: 'cinematic' as const, showSelector: true };
    expect(persistedView(choice, 'tactical')).toBe('tactical');
    expect(persistedView({ ...choice, available: ['cinematic'] }, 'tactical')).toBe('cinematic');
  });
});
