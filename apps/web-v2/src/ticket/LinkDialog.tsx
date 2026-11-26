import { useEffect, useRef, useState } from 'react';
import { Button, Modal, Select, TextField } from '@athena/ui-v2';
import { ApiError, api, errorMessage } from '@athena/web-core';
import { useT } from '../i18n';
import { useTicketSearch } from '../shell/bar/palette-data';
import { projectOf } from '../shell/drawer/ticket-param';
import { notify } from '../shell/toasts';

/**
 * « Lier » : ajoute un lien typé de ce ticket vers un autre du même projet (`Core_link`, `POST …/artifacts/:clé/links`). Le type vient
 * des types de lien du projet (`GET …/link-types`, ceux du projet et ceux de l'organisation) ; le ticket cible se cherche comme dans la
 * palette (clé ou mot du titre) ou se saisit en clé entière. Les droits sont ceux du serveur (403, 404, 422 : cycle, paire interdite) :
 * il dit pourquoi, la fenêtre le répète et reste ouverte. Le résultat est annoncé par un toast.
 */
interface LinkType {
  key: string;
  outwardLabel: string;
  inwardLabel: string;
}

export interface LinkDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  project: string;
  ticket: string;
  /** Le ticket vient d'être lié : la fiche relit ce qu'elle doit (liens, onglet Liens). */
  onLinked?: () => void;
}

/** Une clé de ticket entière : `PROJET-TRACKER-0042`. */
const FULL_KEY = /^[A-Za-z][A-Za-z0-9]{1,9}-[A-Za-z][A-Za-z0-9]{1,9}-\d+$/;

export function LinkDialog({ isOpen, onOpenChange, project, ticket, onLinked }: LinkDialogProps) {
  const t = useT().ticket.link;
  const [types, setTypes] = useState<LinkType[] | null>(null);
  const [typesFailed, setTypesFailed] = useState(false);
  const [type, setType] = useState('');
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const sending = useRef(false);
  const targetBox = useRef<HTMLDivElement | null>(null);

  // Les types de lien se lisent à l'ouverture ; la fenêtre repart de zéro à chaque ouverture.
  useEffect(() => {
    if (!isOpen) return undefined;
    setQuery('');
    setChosen(null);
    setFailure(null);
    setPending(false);
    sending.current = false;
    let live = true;
    api<LinkType[]>('GET', `/v1/projects/${encodeURIComponent(project)}/link-types`).then(
      (list) => {
        if (!live) return;
        const known = Array.isArray(list) ? list : [];
        setTypes(known);
        setTypesFailed(false);
        setType((current) =>
          known.some((k) => k.key === current) ? current : (known[0]?.key ?? ''),
        );
      },
      () => live && setTypesFailed(true),
    );
    return () => {
      live = false;
    };
  }, [isOpen, project]);

  const search = useTicketSearch(isOpen, query, chosen === null);
  const candidates = search.hits
    .filter((hit) => hit.key !== ticket && (hit.project ?? projectOf(hit.key)) === project)
    .slice(0, 6);
  const typed = FULL_KEY.test(query.trim()) ? query.trim().toUpperCase() : null;
  const target = chosen ?? (typed !== ticket ? typed : null);
  const selected = types?.find((k) => k.key === type);

  const submit = async () => {
    if (sending.current || !target || !selected) return;
    sending.current = true;
    setPending(true);
    setFailure(null);
    try {
      await api(
        'POST',
        `/v1/projects/${encodeURIComponent(project)}/artifacts/${encodeURIComponent(ticket)}/links`,
        { to: target, type: selected.key },
      );
      notify({ message: t.added(ticket, selected.outwardLabel, target) });
      onLinked?.();
      onOpenChange(false);
    } catch (error) {
      setFailure(t.failed(error instanceof ApiError ? error.readable : errorMessage(error)));
      sending.current = false;
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      size="sm"
      title={t.title(ticket)}
      description={t.description}
      closeLabel={t.close}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {t.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={!target || !selected}
            onPress={() => void submit()}
          >
            {pending ? t.adding : t.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-ticket__link-form">
        {typesFailed ? (
          <p role="alert" className="ath-ticket__field-error">
            {t.typesFailed}
          </p>
        ) : types !== null && types.length === 0 ? (
          <p className="ath-ticket__hint">{t.noTypes}</p>
        ) : (
          <Select
            label={t.type}
            options={(types ?? []).map((k) => ({ id: k.key, label: k.outwardLabel }))}
            value={type}
            onChange={setType}
          />
        )}
        <div ref={targetBox}>
          <TextField
            label={t.target}
            hint={t.hint}
            value={chosen ?? query}
            onChange={(next) => {
              setChosen(null);
              setQuery(next);
            }}
            mono
          />
        </div>
        {chosen === null && query.trim() !== '' ? (
          <ul className="ath-ticket__candidates" aria-label={t.results}>
            {candidates.map((hit) => (
              <li key={hit.key}>
                <button
                  type="button"
                  className="ath-ticket__candidate"
                  onClick={() => {
                    setChosen(hit.key);
                    // La liste disparaît avec le choix : le focus revient au champ, qui montre le ticket choisi.
                    requestAnimationFrame(() => targetBox.current?.querySelector('input')?.focus());
                  }}
                >
                  <span translate="no" className="ath-ticket__candidate-key">
                    {hit.key}
                  </span>
                  <span>{hit.title ?? hit.statusName}</span>
                </button>
              </li>
            ))}
            {candidates.length === 0 && !search.busy ? (
              <li className="ath-ticket__empty">{search.failed ? t.searchFailed : t.none}</li>
            ) : null}
          </ul>
        ) : null}
        {selected && target ? (
          <p className="ath-ticket__link-preview" role="status">
            {t.preview(ticket, selected.outwardLabel, target)}
          </p>
        ) : null}
        {failure ? (
          <p role="alert" className="ath-ticket__field-error">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
