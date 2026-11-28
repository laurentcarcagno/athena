import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { targetOf, type Created } from '@athena/web-core';
import { useT } from '../i18n';
import { searchWith } from '../shell/drawer/ticket-param';
import { notify } from '../shell/toasts';
import { CreateDialog } from './CreateDialog';

/**
 * La création contextuelle (L30) montée une fois dans la coque : « Créer » (`N`) et le bouton de la barre haute appellent
 * `useCreate().open()` ; la fenêtre reçoit la cible déduite de l'adresse courante (`targetOf`). Après la création, on reste
 * sur la page et un toast annonce le ticket créé avec l'action « Ouvrir <clé> », qui ouvre le tiroir (`?ticket=`).
 */
export interface CreateApi {
  open: () => void;
}

const CreateContext = createContext<CreateApi>({ open: () => undefined });

export const useCreate = (): CreateApi => useContext(CreateContext);

export function CreateProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const t = useT().create;
  const api = useMemo<CreateApi>(() => ({ open: () => setOpen(true) }), []);
  return (
    <CreateContext.Provider value={api}>
      {children}
      <CreateDialog
        isOpen={open}
        onOpenChange={setOpen}
        target={targetOf(pathname)}
        onCreated={(created: Created) =>
          notify({
            message: t.created(created.key),
            actionLabel: t.open(created.key),
            onAction: () => navigate({ pathname, search: searchWith(search, created.key) }),
          })
        }
      />
    </CreateContext.Provider>
  );
}
