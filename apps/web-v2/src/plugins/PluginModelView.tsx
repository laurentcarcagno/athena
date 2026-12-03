import { useT } from '../i18n';
import { scalarText, type PluginModel } from './plugin-model';
import './plugins.css';

/**
 * Le rendu d'un modèle de plugin (carte ou résultat d'action, L83) : tableau natif avec légende, liste de définitions, texte,
 * ou une phrase pour un modèle vide ou non pris en charge. Le plugin ne fournit que des données ; tout le texte est échappé.
 */
export function PluginModelView({ model, label }: { model: PluginModel; label: string }) {
  const t = useT();
  const P = t.plugins;
  switch (model.type) {
    case 'table':
      return model.rows.length === 0 ? (
        <p className="ath-plugin__note">{P.model.noRows}</p>
      ) : (
        <div className="ath-plugin__table-frame">
          <table className="ath-plugin__table">
            <caption>{model.title ?? label}</caption>
            <thead>
              <tr>
                {model.columns.map((c, i) => (
                  <th key={i} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {model.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, i) => (
                    <td key={i}>{scalarText(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'fields':
      return (
        <dl className="ath-plugin__fields" aria-label={model.title ?? label}>
          {model.fields.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{scalarText(f.value)}</dd>
            </div>
          ))}
        </dl>
      );
    case 'text':
      return <p className="ath-plugin__text">{model.text}</p>;
    case 'empty':
      return <p className="ath-plugin__note">{P.model.empty}</p>;
    case 'unsupported':
      return <p className="ath-plugin__note">{P.model.unsupported}</p>;
  }
}
