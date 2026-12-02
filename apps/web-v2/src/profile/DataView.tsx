import { useT } from '../i18n';
import './profile.css';

/**
 * L'onglet « Mes données » de `/profil` (lot L70) : l'export de ses propres données (`GET /v1/me/data-export`,
 * droit d'accès) par un lien de téléchargement brut vers l'API — jamais un lien de routeur, qui préfixerait
 * le `basename` `/v2/` (même règle que l'export RGPD de l'administration, D-64). L'effacement d'un compte
 * relève de l'administrateur (section RGPD de `/admin/rgpd`) : seul un rappel est affiché ici.
 */
export function DataView() {
  const t = useT();
  const D = t.profile.donnees;
  return (
    <div className="ath-profile__block">
      <section className="ath-profile__section" aria-labelledby="ath-profile-data">
        <h2 className="ath-profile__title" id="ath-profile-data">
          {D.title}
        </h2>
        <p className="ath-profile__muted">{D.hint}</p>
        <div className="ath-profile__actions">
          {/* Lien brut vers l'API (téléchargement) : pas un lien de routeur, qui préfixerait le basename. */}
          <a
            className="ath-btn ath-btn--primary"
            href="/v1/me/data-export"
            download="athena-mes-donnees.json"
          >
            {D.export}
          </a>
        </div>
        <p className="ath-profile__muted">{D.exportHint}</p>
        <p className="ath-profile__muted">{D.adminNote}</p>
      </section>
    </div>
  );
}
