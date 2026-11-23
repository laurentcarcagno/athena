import { ButtonLink } from '@athena/ui-v2';
import { currentUser } from '@athena/web-core';
import { useT } from './i18n';

/**
 * Écran de démarrage provisoire : les écrans de la v2 arrivent à partir du lot L12 (coque). Il confirme la session et laisse
 * revenir à l'interface actuelle, servie à la racine pendant la refonte.
 */
export function Start() {
  const t = useT();
  const name = currentUser()?.name;
  return (
    <main className="ath-notice" id="content">
      <h1 className="ath-notice__title">{t.start.title}</h1>
      {name ? <p className="ath-notice__body">{t.start.signedInAs(name)}</p> : null}
      <p className="ath-notice__body">{t.start.body}</p>
      <ButtonLink variant="primary" href="/">
        {t.start.backToCurrent}
      </ButtonLink>
    </main>
  );
}
