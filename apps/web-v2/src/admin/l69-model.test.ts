import { describe, expect, it } from 'vitest';
import {
  ERASE_CONFIRM_WORD,
  dataExportUrlOf,
  deliveryToneOf,
  eraseBodyOf,
  eraseImpactOf,
  fieldTypeOriginOf,
  parseEventTypes,
  platformHealthOf,
  pluginInstallBodyOf,
  pluginInstallImpactOf,
  pluginInstallProblemsOf,
  pluginToggleImpactOf,
  pluginUninstallImpactOf,
  readDeliveries,
  readEraseResult,
  readFieldTypes,
  readManifestOf,
  readPlatformStatus,
  readPluginInstalled,
  readPlugins,
  readWebhookCreated,
  readWebhooks,
  replayImpactOf,
  webhookBodyOf,
  webhookImpactOf,
  webhookProblemsOf,
  type PluginDraft,
  type WebhookDraft,
  emptyPluginDraft,
  emptyWebhookDraft,
} from './l69-model';

const draftOf = (over: Partial<WebhookDraft>): WebhookDraft => ({ ...emptyWebhookDraft, ...over });
const pluginDraftOf = (over: Partial<PluginDraft>): PluginDraft => ({
  ...emptyPluginDraft,
  ...over,
});

const MANIFEST = {
  id: 'com.exemple.couleurs',
  name: 'Couleurs',
  version: '1.2.0',
  athena: '1.0',
  publisher: 'exemple',
  permissions: ['storage', 'artifacts:read'],
  contributes: {
    fieldTypes: ['hex-color'],
    hooks: ['artifact.created'],
    actions: [],
    widgets: [],
    connectors: [],
  },
};
const PACKAGE = JSON.stringify({
  package: {
    manifest: MANIFEST,
    code: 'athena.registerFieldType("hex-color", x)',
    signature: 'sig',
  },
});

describe('webhooks', () => {
  it('readWebhooks lit défensivement la liste', () => {
    expect(readWebhooks(null)).toEqual([]);
    expect(
      readWebhooks([
        {
          id: 'w1',
          url: 'https://x.example/h',
          eventTypes: ['artifact.*'],
          active: true,
          description: 'd',
        },
        { id: '', url: 'x' },
        'non',
      ]),
    ).toEqual([
      {
        id: 'w1',
        url: 'https://x.example/h',
        eventTypes: ['artifact.*'],
        active: true,
        description: 'd',
      },
    ]);
  });

  it('readDeliveries lit les livraisons (statut, tentatives, dernier code)', () => {
    expect(readDeliveries(undefined)).toEqual([]);
    expect(
      readDeliveries([
        {
          id: 'd1',
          eventType: 'artifact.created',
          status: 'failed',
          attempts: 6,
          lastStatus: 500,
          lastError: 'boom',
        },
        {
          id: 'd2',
          eventType: 'artifact.updated',
          status: 'delivered',
          attempts: 1,
          lastStatus: 200,
          lastError: null,
        },
      ]),
    ).toEqual([
      {
        id: 'd1',
        eventType: 'artifact.created',
        status: 'failed',
        attempts: 6,
        lastStatus: 500,
        lastError: 'boom',
      },
      {
        id: 'd2',
        eventType: 'artifact.updated',
        status: 'delivered',
        attempts: 1,
        lastStatus: 200,
        lastError: null,
      },
    ]);
  });

  it('parseEventTypes découpe, nettoie et dédoublonne', () => {
    expect(parseEventTypes(' artifact.created, artifact.*\nartifact.created ')).toEqual([
      'artifact.created',
      'artifact.*',
    ]);
  });

  it('webhookProblemsOf reprend les règles du service (HTTPS, sans identifiants, 1 à 50 types valides)', () => {
    expect(
      webhookProblemsOf(draftOf({ url: 'https://x.example/h', eventTypes: 'artifact.*' })),
    ).toEqual([]);
    expect(webhookProblemsOf(draftOf({ url: 'http://x.example/h', eventTypes: '*' }))).toContain(
      'https',
    );
    expect(
      webhookProblemsOf(draftOf({ url: 'https://u:p@x.example/h', eventTypes: '*' })),
    ).toContain('credentials');
    expect(webhookProblemsOf(draftOf({ url: 'pas-une-url', eventTypes: '*' }))).toContain('url');
    expect(webhookProblemsOf(draftOf({ url: 'https://x.example/h', eventTypes: '' }))).toContain(
      'eventTypesEmpty',
    );
    expect(
      webhookProblemsOf(draftOf({ url: 'https://x.example/h', eventTypes: 'Artifact.Created' })),
    ).toContain('eventTypesInvalid');
    expect(
      webhookProblemsOf(
        draftOf({
          url: 'https://x.example/h',
          eventTypes: Array.from({ length: 51 }, (_, i) => `a.b${i}`).join(','),
        }),
      ),
    ).toContain('eventTypesTooMany');
    expect(
      webhookProblemsOf(
        draftOf({ url: 'https://x.example/h', eventTypes: '*', description: 'x'.repeat(501) }),
      ),
    ).toContain('descriptionTooLong');
  });

  it('webhookBodyOf : corps strict, description et exportControlOk facultatifs', () => {
    expect(
      webhookBodyOf(
        draftOf({
          url: 'https://x.example/h',
          eventTypes: 'artifact.*, comment.created',
          description: ' ',
          exportControlOk: false,
        }),
      ),
    ).toEqual({
      url: 'https://x.example/h',
      eventTypes: ['artifact.*', 'comment.created'],
    });
    expect(
      webhookBodyOf(
        draftOf({
          url: 'https://x.example/h',
          eventTypes: '*',
          description: 'prod',
          exportControlOk: true,
        }),
      ),
    ).toEqual({
      url: 'https://x.example/h',
      eventTypes: ['*'],
      description: 'prod',
      exportControlOk: true,
    });
    expect(webhookBodyOf(draftOf({ url: 'http://x', eventTypes: '*' }))).toBeNull();
  });

  it('webhookImpactOf reflète le brouillon validé ; null si invalide', () => {
    expect(
      webhookImpactOf(
        draftOf({ url: 'https://x.example/h', eventTypes: 'artifact.*', exportControlOk: true }),
      ),
    ).toEqual({
      url: 'https://x.example/h',
      eventTypes: ['artifact.*'],
      description: '',
      exportControlOk: true,
    });
    expect(webhookImpactOf(draftOf({ url: '', eventTypes: '' }))).toBeNull();
  });

  it('readWebhookCreated lit { endpoint, secret } ; null si le secret manque', () => {
    const raw = {
      endpoint: {
        id: 'w1',
        url: 'https://x.example/h',
        eventTypes: ['*'],
        active: true,
        description: '',
      },
      secret: 'whsec_abc',
    };
    expect(readWebhookCreated(raw)).toEqual({
      endpoint: {
        id: 'w1',
        url: 'https://x.example/h',
        eventTypes: ['*'],
        active: true,
        description: '',
      },
      secret: 'whsec_abc',
    });
    expect(readWebhookCreated({ endpoint: raw.endpoint, secret: '' })).toBeNull();
  });

  it('replayImpactOf et deliveryToneOf', () => {
    const d = {
      id: 'd1',
      eventType: 'artifact.created',
      status: 'failed',
      attempts: 6,
      lastStatus: 500,
      lastError: 'x',
    };
    expect(replayImpactOf(d)).toEqual({
      id: 'd1',
      eventType: 'artifact.created',
      from: 'failed',
      attempts: 6,
    });
    expect(deliveryToneOf('delivered')).toBe('green');
    expect(deliveryToneOf('failed')).toBe('red');
    expect(deliveryToneOf('pending')).toBe('yellow');
  });
});

describe('plugins', () => {
  it('readPlugins lit la liste (id, version, état, permissions, nom du manifeste)', () => {
    expect(readPlugins('non')).toEqual([]);
    expect(
      readPlugins([
        {
          id: 'com.exemple.couleurs',
          version: '1.2.0',
          enabled: false,
          permissions: ['storage'],
          name: 'Couleurs',
        },
      ]),
    ).toEqual([
      {
        id: 'com.exemple.couleurs',
        version: '1.2.0',
        enabled: false,
        permissions: ['storage'],
        name: 'Couleurs',
      },
    ]);
  });

  it('readManifestOf valide les champs requis du manifeste', () => {
    expect(readManifestOf(MANIFEST)?.id).toBe('com.exemple.couleurs');
    expect(readManifestOf({ ...MANIFEST, id: 'Invalide' })).toBeNull();
    expect(readManifestOf({ ...MANIFEST, version: '1.2' })).toBeNull();
    expect(readManifestOf({ ...MANIFEST, publisher: 'Mauvais_Editeur' })).toBeNull();
    expect(readManifestOf('non')).toBeNull();
  });

  it('pluginInstallProblemsOf : JSON, tailles, manifeste, permissions accordées ⊆ déclarées', () => {
    expect(pluginInstallProblemsOf(pluginDraftOf({ raw: PACKAGE, granted: ['storage'] }))).toEqual(
      [],
    );
    expect(pluginInstallProblemsOf(pluginDraftOf({ raw: '{', granted: [] }))).toEqual(['json']);
    expect(
      pluginInstallProblemsOf(
        pluginDraftOf({ raw: PACKAGE, granted: ['artifacts:read', 'storage'] }),
      ),
    ).toEqual([]);
    const notDeclared = JSON.stringify({
      package: { manifest: { ...MANIFEST, permissions: ['storage'] }, code: 'x', signature: 's' },
    });
    expect(
      pluginInstallProblemsOf(pluginDraftOf({ raw: notDeclared, granted: ['artifacts:read'] })),
    ).toContain('grantedNotDeclared');
    const tooLong = JSON.stringify({
      package: { manifest: MANIFEST, code: 'x'.repeat(300_001), signature: 's' },
    });
    expect(pluginInstallProblemsOf(pluginDraftOf({ raw: tooLong }))).toContain('codeTooLong');
  });

  it('pluginInstallBodyOf et pluginInstallImpactOf', () => {
    const body = pluginInstallBodyOf(pluginDraftOf({ raw: PACKAGE, granted: ['storage'] }));
    expect(body).toEqual({
      package: {
        manifest: MANIFEST,
        code: 'athena.registerFieldType("hex-color", x)',
        signature: 'sig',
      },
      granted: ['storage'],
    });
    const impact = pluginInstallImpactOf(pluginDraftOf({ raw: PACKAGE, granted: ['storage'] }));
    expect(impact?.manifest.id).toBe('com.exemple.couleurs');
    expect(impact?.manifest.contributes.fieldTypes).toEqual(['hex-color']);
    expect(impact?.granted).toEqual(['storage']);
    expect(pluginInstallImpactOf(pluginDraftOf({ raw: '{' }))).toBeNull();
  });

  it('toggle/uninstall impacts et readPluginInstalled', () => {
    const p = {
      id: 'com.exemple.couleurs',
      version: '1.2.0',
      enabled: true,
      permissions: ['storage'],
      name: 'Couleurs',
    };
    expect(pluginToggleImpactOf(p, false)).toEqual({ id: p.id, name: 'Couleurs', enable: false });
    expect(pluginUninstallImpactOf(p, true)).toEqual({
      id: p.id,
      name: 'Couleurs',
      keepData: true,
    });
    expect(readPluginInstalled({ id: p.id, version: '1.3.0' })).toEqual({
      id: p.id,
      version: '1.3.0',
    });
    expect(readPluginInstalled({ id: '', version: '1' })).toBeNull();
  });
});

describe('types de champ', () => {
  it('readFieldTypes et fieldTypeOriginOf (huit natifs, le reste « · plugin »)', () => {
    expect(readFieldTypes(['text', 'hex-color'])).toEqual(['text', 'hex-color']);
    expect(fieldTypeOriginOf('user')).toBe('native');
    expect(fieldTypeOriginOf('hex-color')).toBe('plugin');
  });
});

describe('état de la plateforme', () => {
  it('readPlatformStatus lit les compteurs, forme illisible = zéros', () => {
    expect(readPlatformStatus(null).webhooks.failed).toBe(0);
    expect(
      readPlatformStatus({
        history: { pending: 3, oldestMinutes: 42, reconcileErrors: 1 },
        webhooks: { failed: 2, late: 5 },
        plugins: { installed: 4, disabled: 1 },
        tokens: { expiring: 2 },
      }),
    ).toEqual({
      history: { pending: 3, oldestMinutes: 42, reconcileErrors: 1 },
      webhooks: { failed: 2, late: 5 },
      plugins: { installed: 4, disabled: 1 },
      tokens: { expiring: 2 },
    });
  });

  it('platformHealthOf : alert sur échecs, warn sur retards, ok sinon', () => {
    const base = readPlatformStatus(null);
    expect(platformHealthOf(base)).toBe('ok');
    expect(platformHealthOf({ ...base, webhooks: { failed: 1, late: 0 } })).toBe('alert');
    expect(
      platformHealthOf({ ...base, history: { pending: 2, oldestMinutes: 9, reconcileErrors: 1 } }),
    ).toBe('alert');
    expect(platformHealthOf({ ...base, tokens: { expiring: 1 } })).toBe('warn');
    expect(platformHealthOf({ ...base, plugins: { installed: 2, disabled: 1 } })).toBe('warn');
  });
});

describe('RGPD', () => {
  it('eraseBodyOf exige le mot littéral « effacer »', () => {
    expect(ERASE_CONFIRM_WORD).toBe('effacer');
    expect(eraseBodyOf('effacer')).toEqual({ confirm: 'effacer' });
    expect(eraseBodyOf('  effacer ')).toEqual({ confirm: 'effacer' });
    expect(eraseBodyOf('erase')).toBeNull();
    expect(eraseBodyOf('')).toBeNull();
  });

  it('dataExportUrlOf encode le sujet', () => {
    expect(dataExportUrlOf('sub ject')).toBe('/v1/admin/users/sub%20ject/data-export');
  });

  it('eraseImpactOf et readEraseResult', () => {
    expect(eraseImpactOf({ subject: 's1', username: 'jean', displayName: 'Jean' })).toEqual({
      subject: 's1',
      username: 'jean',
      displayName: 'Jean',
    });
    expect(
      readEraseResult({ pseudonym: 'effacé-abc', deleted: { user_pin: 2 }, tokensRevoked: 3 }),
    ).toEqual({
      pseudonym: 'effacé-abc',
      deleted: { user_pin: 2 },
      tokensRevoked: 3,
    });
    expect(readEraseResult({ pseudonym: '' })).toBeNull();
  });
});
