import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@athena/ui-v2';
import { api } from '@athena/web-core';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { snapshotTakeBodyOf, type ReviewView, type SnapshotView } from './portfolio-model';
import { ReviewDialog } from './RevuesView';

const enc = encodeURIComponent;

/**
 * Les actions de la maquette « Portefeuille » posées sur la section Santé (`/portefeuilles/:clé`, L55) pour les
 * rôles qui écrivent (admin, pmo) : « Figer un instantané » (`POST /v1/portfolios/:clé/snapshots`, kind `manual`)
 * ouvre l'instantané créé dans la section Instantanés (`?id=…`), et « Préparer la revue » ouvre la modale de
 * création (`POST …/reviews`) puis le dossier de la revue créée (`/portefeuilles/:clé/revues/:id`). L'export PDF
 * de la maquette est porté par le dossier de revue, la seule page imprimable du lot.
 */
export function SanteActions({ clé }: { clé: string }) {
  const t = useT();
  const A = t.portfolio.actions;
  const navigate = useNavigate();
  const [taking, setTaking] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

  const take = async () => {
    setTaking(true);
    try {
      const created = await api<SnapshotView>(
        'POST',
        `/v1/portfolios/${enc(clé)}/snapshots`,
        snapshotTakeBodyOf(''),
      );
      notify({ message: A.snapshotTaken });
      navigate(`/portefeuilles/${enc(clé)}/instantanes?id=${enc(created.id)}`);
    } catch (error) {
      notify({
        message: A.failed(error instanceof Error ? error.message : String(error)),
      });
    } finally {
      setTaking(false);
    }
  };

  return (
    <>
      <Button size="sm" variant="secondary" isPending={taking} onPress={() => void take()}>
        {A.takeSnapshot}
      </Button>
      <Button size="sm" variant="primary" onPress={() => setDialogOpen(true)}>
        {A.prepareReview}
      </Button>
      <ReviewDialog
        clé={clé}
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onCreated={(review: ReviewView) => {
          notify({ message: A.reviewPrepared });
          navigate(`/portefeuilles/${enc(clé)}/revues/${enc(review.id)}`);
        }}
      />
    </>
  );
}
