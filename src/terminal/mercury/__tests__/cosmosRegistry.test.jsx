// Bug: an untouched category has lastTs 0, so `{isFresh && …}` rendered a literal "0" beside each card.
// In the two-column registry grid every stray "0" took a cell, pushing the cards into the right column.
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import CosmosRegistry from '../CosmosRegistry';
import { REGISTRY_CATEGORIES } from '../registryCategories';
import { _resetForTests } from '../../../observatory/observatoryBus';

afterEach(cleanup);

describe('CosmosRegistry grid', () => {
  it('holds only elements: no stray text takes a grid cell on an untouched site', () => {
    _resetForTests();
    const { container } = render(<CosmosRegistry />);
    const grid = container.querySelector('section > div.grid');
    const stray = [...grid.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE);
    expect(stray.map((n) => n.textContent)).toEqual([]);
    expect(grid.querySelectorAll(':scope > div')).toHaveLength(REGISTRY_CATEGORIES.length);
  });

  it('lets an odd last card span both columns', () => {
    const { container } = render(<CosmosRegistry />);
    expect(container.querySelector('section > div.grid').className)
      .toContain('lg:[&>div:last-of-type:nth-of-type(odd)]:col-span-2');
  });
});
