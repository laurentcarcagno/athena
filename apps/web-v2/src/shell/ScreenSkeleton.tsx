import { ButtonLink } from '@athena/ui-v2';
import { useT } from '../i18n';
import type { ScreenId } from './routes';

/**
 * Squelette d'une route dont l'écran n'est pas encore livré : le nom de l'écran et ce qui se passe. Il n'a aucune entrée dans le
 * rail (règle 7). Un lot qui livre un écran le remplace ici et ajoute son identifiant à `DELIVERED_SCREENS`.
 */
export function ScreenSkeleton({ screen }: { screen: ScreenId }) {
  const t = useT();
  return (
    <div className="ath-page">
      <h1 className="ath-page__title">{t.shell.screens[screen]}</h1>
      <p className="ath-page__lead">{t.shell.skeleton.body}</p>
    </div>
  );
}

/** Écran « Page introuvable » : lien de retour vers Mon travail. */
export function NotFound() {
  const t = useT();
  return (
    <div className="ath-page">
      <h1 className="ath-page__title">{t.shell.screens.notFound}</h1>
      <p className="ath-page__lead">{t.shell.notFound.body}</p>
      <div className="ath-page__actions">
        <ButtonLink href="/" variant="primary">
          {t.shell.notFound.back}
        </ButtonLink>
      </div>
    </div>
  );
}
