import { describe, expect, it } from 'vitest';
import {
  backportInput,
  branchTypeFor,
  isTicketBranch,
  latestOf,
  parseBackports,
  parseCodeRefs,
  parseRepos,
  pipelineOutcome,
} from './code-model';

describe('références de code', () => {
  it('lit les trois sortes de références et écarte ce qu’on ne comprend pas', () => {
    const refs = parseCodeRefs([
      {
        kind: 'branch',
        ref: 'feature/SAT1-REQ-0042-reprise',
        title: 'x',
        url: '',
        state: '',
        pipeline: 'success',
      },
      {
        kind: 'mr',
        ref: '418',
        title: 'SAT1-REQ-0042: titre',
        url: 'https://git.example/mr/418',
        state: 'opened',
        pipeline: null,
      },
      {
        kind: 'commit',
        ref: 'a41f9c2d0',
        title: 'Fixes',
        url: 'javascript:alert(1)',
        state: '',
        pipeline: null,
      },
      { kind: 'tag', ref: 'v1' },
      { kind: 'mr', ref: '' },
      'texte',
      null,
    ]);
    expect(refs.map((r) => `${r.kind}:${r.ref}`)).toEqual([
      'branch:feature/SAT1-REQ-0042-reprise',
      'mr:418',
      'commit:a41f9c2d0',
    ]);
    expect(refs[0]?.url).toBeNull();
    expect(refs[0]?.pipeline).toBe('success');
    expect(refs[1]?.url).toBe('https://git.example/mr/418');
    // une adresse qui n'est pas http(s) n'est jamais un lien
    expect(refs[2]?.url).toBeNull();
    expect(parseCodeRefs({ not: 'a list' })).toEqual([]);
  });

  it('la référence la plus récente est la dernière de son type', () => {
    const refs = parseCodeRefs([
      { kind: 'branch', ref: 'feature/A-B-1-un' },
      { kind: 'branch', ref: 'feature/A-B-1-deux' },
      { kind: 'mr', ref: '1' },
    ]);
    expect(latestOf(refs, 'branch')?.ref).toBe('feature/A-B-1-deux');
    expect(latestOf(refs, 'commit')).toBeUndefined();
  });

  it('ramène les pipelines à quatre issues', () => {
    expect(pipelineOutcome(null)).toBeNull();
    expect(pipelineOutcome('success')).toBe('success');
    expect(pipelineOutcome('failed')).toBe('failed');
    for (const s of ['running', 'pending', 'created', 'waiting_for_resource'])
      expect(pipelineOutcome(s)).toBe('running');
    for (const s of ['canceled', 'skipped', 'manual']) expect(pipelineOutcome(s)).toBe('other');
  });

  it('une merge request ne s’ouvre que depuis une branche bugfix/ ou feature/ qui porte la clé', () => {
    expect(isTicketBranch('feature/SAT1-REQ-0042-reprise', 'SAT1-REQ-0042')).toBe(true);
    expect(isTicketBranch('bugfix/SAT1-REQ-0042', 'SAT1-REQ-0042')).toBe(true);
    expect(isTicketBranch('release/1.2', 'SAT1-REQ-0042')).toBe(false);
    expect(isTicketBranch('feature/SAT1-REQ-0007-autre', 'SAT1-REQ-0042')).toBe(false);
  });

  it('propose bugfix pour une anomalie, feature pour le reste', () => {
    expect(branchTypeFor('bug')).toBe('bugfix');
    expect(branchTypeFor('requirement')).toBe('feature');
    expect(branchTypeFor(null)).toBe('feature');
  });
});

describe('rétroportages et dépôts', () => {
  it('lit les états en attente et fait, écarte les autres', () => {
    expect(
      parseBackports([
        { branch: 'release/1.2', state: 'pending', mr: null, doneAt: null },
        { branch: 'release/1.1', state: 'done', mr: '77', doneAt: '2026-11-20T10:00:00.000Z' },
        { branch: 'release/1.0', state: 'weird' },
        { state: 'done' },
      ]),
    ).toEqual([
      { branch: 'release/1.2', state: 'pending', mr: null, doneAt: null },
      { branch: 'release/1.1', state: 'done', mr: '77', doneAt: '2026-11-20T10:00:00.000Z' },
    ]);
    expect(parseRepos([{ path: 'g/a', defaultBranch: 'main' }, { nope: 1 }])).toEqual([
      { path: 'g/a', defaultBranch: 'main' },
    ]);
  });

  it('saisit une version ou une branche entière, sépare par virgule, espace ou ligne, retire les doublons', () => {
    expect(backportInput('1.2, release/1.3\n1.2')).toEqual({
      ok: true,
      branches: ['release/1.2', 'release/1.3'],
    });
  });

  it('nomme les branches refusées, refuse le vide et le trop grand nombre', () => {
    expect(backportInput('  ')).toMatchObject({ ok: false, reason: 'empty' });
    expect(backportInput('1.2 bad!name')).toMatchObject({
      ok: false,
      reason: 'invalid',
      invalid: ['release/bad!name'],
    });
    const many = Array.from({ length: 21 }, (_, i) => `1.${i}`).join(' ');
    expect(backportInput(many)).toMatchObject({ ok: false, reason: 'many' });
  });
});
