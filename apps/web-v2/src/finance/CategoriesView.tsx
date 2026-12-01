import { useEffect, useState } from 'react';
import {
  Button,
  ErrorState,
  KeyChip,
  Modal,
  Select,
  Skeleton,
  TextField,
  type SelectOption,
} from '@athena/ui-v2';
import { api } from '@athena/web-core';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf, useCategories } from './use-finance';
import {
  CATEGORY_KINDS,
  categoryBodyOf,
  type CategoryKind,
  type CategoryView,
} from './finance-model';
import './finance.css';

/**
 * L'onglet « Catégories » de l'écran Finances (`/finances?onglet=categories`, lot L60) : la liste des
 * catégories de coût (`GET /v1/finance/categories` — clé, nom, sorte) et, comme l'API (`PUT` réservé à
 * admin, pmo, finance, les rôles mêmes de la section), la création et la modification par `PUT
 * /v1/finance/categories` (upsert par clé, clé en minuscules). Une 404 dit « module inactif ».
 */
export function CategoriesView() {
  const t = useT();
  const C = t.finances.categories;
  const cats = useCategories();
  const list = cats.state.status === 'ready' ? cats.state.value : null;

  return (
    <div className="ath-finance__block">
      <div className="ath-finance__head">
        <h2 className="ath-finance__title">{C.title}</h2>
        {cats.state.status === 'ready' ? <CreateCategoryButton onChanged={cats.reload} /> : null}
      </div>
      {cats.state.status === 'loading' ? (
        <Skeleton label={t.finances.loading} lines={4} />
      ) : cats.state.status === 'error' ? (
        <ErrorState
          title={t.finances.loadError.title}
          retry={{ label: t.finances.loadError.retry, onPress: cats.reload }}
          headingLevel={3}
        />
      ) : cats.state.status === 'off' ? (
        <p className="ath-finance__empty">{t.finances.moduleOff}</p>
      ) : cats.state.status === 'forbidden' ? (
        <p className="ath-finance__empty">{t.finances.reserved.body}</p>
      ) : list === null || list.length === 0 ? (
        <p className="ath-finance__empty">{C.empty}</p>
      ) : (
        <CategoriesTable list={list} onChanged={cats.reload} />
      )}
    </div>
  );
}

/** La table des catégories : clé en `KeyChip`, nom, sorte nommée, et « Modifier » par ligne. */
function CategoriesTable({
  list,
  onChanged,
}: {
  list: readonly CategoryView[];
  onChanged: () => void;
}) {
  const t = useT();
  const C = t.finances.categories;
  const [editing, setEditing] = useState<CategoryView | null>(null);
  return (
    <>
      <div className="ath-finance__table">
        <table>
          <caption>{C.table.caption}</caption>
          <thead>
            <tr>
              <th scope="col">{C.table.columns.key}</th>
              <th scope="col">{C.table.columns.name}</th>
              <th scope="col">{C.table.columns.kind}</th>
              <th scope="col">{C.table.columns.actions}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.key}>
                <td>
                  <KeyChip variant="boxed" size="sm">
                    {c.key}
                  </KeyChip>
                </td>
                <td>{c.name}</td>
                <td>{C.kinds[c.kind]}</td>
                <td>
                  <Button variant="ghost" size="sm" onPress={() => setEditing(c)}>
                    {C.table.edit}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <EditCategoryDialog
        category={editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        onSaved={() => {
          onChanged();
          notify({ message: t.finances.categories.updated });
        }}
      />
    </>
  );
}

/** `PUT /v1/finance/categories` : création d'une catégorie (clé en minuscules). */
function CreateCategoryButton({ onChanged }: { onChanged: () => void }) {
  const t = useT();
  const C = t.finances.categories;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="primary" size="sm" onPress={() => setOpen(true)}>
        {C.create}
      </Button>
      <CategoryDialog
        open={open}
        onOpenChange={setOpen}
        initial={null}
        onSaved={(name) => {
          onChanged();
          notify({ message: C.created(name) });
        }}
      />
    </>
  );
}

/** `PUT /v1/finance/categories` : modification d'une catégorie (la clé ne change pas). */
function EditCategoryDialog({
  category,
  onOpenChange,
  onSaved,
}: {
  category: CategoryView | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  return (
    <CategoryDialog
      open={category !== null}
      onOpenChange={onOpenChange}
      initial={category}
      onSaved={onSaved}
    />
  );
}

/** La modale commune de création/édition : `PUT /v1/finance/categories` (upsert par clé). */
function CategoryDialog({
  open,
  onOpenChange,
  initial,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: CategoryView | null;
  onSaved: (name: string) => void;
}) {
  const t = useT();
  const C = t.finances.categories;
  const D = initial === null ? C.dialogs.create : C.dialogs.edit;
  const [form, setForm] = useState({ key: '', name: '', kind: 'internal' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    if (open)
      setForm(
        initial === null
          ? { key: '', name: '', kind: 'internal' }
          : { key: initial.key, name: initial.name, kind: initial.kind },
      );
  }, [open, initial]);
  const kindOptions: SelectOption[] = CATEGORY_KINDS.map((kind) => ({
    id: kind,
    label: C.kinds[kind],
  }));
  const submit = async () => {
    const body = categoryBodyOf(form);
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api('PUT', '/v1/finance/categories', body);
      onOpenChange(false);
      onSaved(body.name);
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };
  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) {
          onOpenChange(false);
          setFailure(null);
        }
      }}
      size="sm"
      title={D.title}
      {...(initial !== null ? { description: initial.name } : {})}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        {initial === null ? (
          <TextField
            label={D.key}
            hint={D.keyHint}
            mono
            value={form.key}
            maxLength={30}
            onChange={(v) => setForm((f) => ({ ...f, key: v }))}
          />
        ) : (
          <p className="ath-finance__dialog-key">
            <KeyChip variant="boxed" size="sm">
              {initial.key}
            </KeyChip>
          </p>
        )}
        <TextField
          label={D.name}
          value={form.name}
          maxLength={100}
          onChange={(v) => setForm((f) => ({ ...f, name: v }))}
        />
        <Select
          label={D.kind}
          options={kindOptions}
          value={form.kind}
          onChange={(v) => setForm((f) => ({ ...f, kind: v }))}
        />
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/** Le type de sorte d'une catégorie, pour le typage du dictionnaire. */
export type { CategoryKind };
