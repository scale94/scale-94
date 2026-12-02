import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ALL_DOMAINS, domainHue } from '../domains.js';
import { PERFUME_SEED_HUE } from '../perfumeSeedHue.js';
import { DOMAIN_SPHERE_MAP } from '../domainSphereMap.js';
import { NODES } from '../../data/nodeFeatures.js';

const HUES = [280,190,30,0,120,220,45,340,170,90,260,310,15,200,140,80,55,150,210,0,230,100,50,185,295,60,330,15,25,110,240,270,275,285,300,265,180,195,175,5,35,125,160,145,115,155,335,320,290,305,315,270,40,50,200,75,350,10,0,30,340,45,55,310,200,270,350,170,15,280,45,210,30,120,220,0,25,40,180,225,270];

describe('collider grid', () => {
  it('ids are 0-80, contiguous, in array order; DOMAIN_SPHERE_MAP has 81 entries', () => {
    expect(ALL_DOMAINS).toHaveLength(81);
    ALL_DOMAINS.forEach((d, i) => expect(d.id).toBe(i));
    expect(DOMAIN_SPHERE_MAP).toHaveLength(81);
  });

  it('names and shorts are unique', () => {
    expect(new Set(ALL_DOMAINS.map(d => d.name)).size).toBe(81);
    expect(new Set(ALL_DOMAINS.map(d => d.short)).size).toBe(81);
  });

  it('every mapped sphere node exists in nodeFeatures and its cluster matches the map', () => {
    const byId = new Map(NODES.map(n => [n.id, n]));
    DOMAIN_SPHERE_MAP.forEach((m, i) => {
      const n = byId.get(m.nodeId);
      expect(n, `domain ${i} -> ${m.nodeId}`).toBeTruthy();
      expect(m.cluster, `domain ${i} cluster`).toBe(n.cluster);
    });
  });

  it('no domain maps to necromantic or necro_engine; no domain name contains "necro"', () => {
    for (const m of DOMAIN_SPHERE_MAP) expect(['necromantic', 'necro_engine']).not.toContain(m.nodeId);
    for (const d of ALL_DOMAINS) expect(d.name.toLowerCase()).not.toContain('necro');
  });

  it('domains 0-31 carry exactly the names in latent_collider.rs', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../../../content/rust_kernels/src/kernels/latent_collider.rs'), 'utf8');
    const names = [...src.matchAll(/ConceptDomain\s*\{[^}]*?name:\s*"([^"]+)"/g)].map(m => m[1]);
    expect(names).toHaveLength(32);
    names.forEach((n, i) => expect(ALL_DOMAINS[i].name).toBe(n));
  });

  it('hues come from the hue wheel; the old table survives only as the frozen perfume seeds', () => {
    expect(ALL_DOMAINS.map(d => d.hue)).toEqual(ALL_DOMAINS.map(d => domainHue(d.id)));
    expect([...PERFUME_SEED_HUE]).toEqual(HUES);
  });

  it('the four fish-scale anchors are present', () => {
    const n = ALL_DOMAINS.map(d => d.name);
    expect(n[58]).toBe('Pirarucu Biological Armor');
    expect(n[60]).toBe('Narcos · Plata o Plomo');
    expect(n[65]).toBe('Sokushinbutsu Entropic Stasis');
    expect(ALL_DOMAINS[65].short).toBe('SOKU');
    expect(n[67]).toBe('Levamisole Cut Exploit');
  });

  it('Task 7 sphere nodes', () => {
    const want = { 4: 'mycorrhizal', 11: 'simulacra', 13: 'peirce_sign', 15: 'gaia_feedback', 17: 'redox', 26: 'phase_diagram', 65: 'sokushinbutsu', 67: 'levamisole', 80: 'liminality' };
    for (const [id, node] of Object.entries(want)) expect(DOMAIN_SPHERE_MAP[id].nodeId).toBe(node);
  });

  const T8 = {
    32: ['Phenomenology of the Witness', 'phenomenal', 'phil'],
    36: ['Hyperbolic Horizon Geometry', 'hyperbolic', 'topo'],
    38: ['Lattice Sieve Hardness', 'lattice_sieve', 'crypto'],
    39: ['Ergodic Ocean Mixing', 'ergodic', 'math'],
    43: ['Volatility Ladder', 'volatility', 'chem'],
    44: ['Photochemical Rest Drift', 'photochem', 'chem'],
    53: ['Negative Space Composition', 'negative_space', 'aesth'],
    54: ['Drydown Arc', 'drydown', 'aesth'],
    57: ['Fragrance Intelligence', 'je_ne_sais_quoi', 'aesth'],
  };

  it('Blocks III–V carry the ruled names and nodes', () => {
    for (const [id, [name, nodeId, cluster]] of Object.entries(T8)) {
      expect(ALL_DOMAINS[id].name).toBe(name);
      expect(ALL_DOMAINS[id].short.length).toBeLessThanOrEqual(6);
      expect(ALL_DOMAINS[id].short).toBe(ALL_DOMAINS[id].short.toUpperCase());
      expect(DOMAIN_SPHERE_MAP[id]).toEqual({ nodeId, cluster });
    }
    expect(ALL_DOMAINS[66].name).toBe('Tyler Monarch Fight Club');
    expect(DOMAIN_SPHERE_MAP[66].nodeId).toBe('tyler_monarch');
  });

  it('no domain renamed or remapped in Tasks 7-8 shares its sphere node with any other domain', () => {
    const touched = [4, 11, 13, 15, 17, 26, 58, 60, 65, 67, 80, ...Object.keys(T8).map(Number)];
    touched.forEach(i => {
      DOMAIN_SPHERE_MAP.forEach((m, j) => {
        if (j !== i) expect(m.nodeId, `domain ${i} vs ${j}`).not.toBe(DOMAIN_SPHERE_MAP[i].nodeId);
      });
    });
    expect(DOMAIN_SPHERE_MAP[57].nodeId).not.toBe(DOMAIN_SPHERE_MAP[52].nodeId);
  });
});
