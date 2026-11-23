import { useState } from 'react';
import {
  Button,
  ButtonLink,
  Checkbox,
  ICON_NAMES,
  Icon,
  IconButton,
  Kbd,
  Logo,
  Radio,
  RadioGroup,
  Select,
  Switch,
  TextArea,
  TextField,
  Tooltip,
  type SelectOption,
} from '@athena/ui-v2';
import { resolved } from '@athena/tokens-v2';
import { useLocale, useT } from '../i18n';
import { usePreferences } from '../preferences/provider';
import { SAMPLE_KEY } from './tokens';
import { Section } from './parts';
import type { GalleryMessages } from './messages';

/**
 * Composants de `@athena/ui-v2` (lot L10) : actions et saisie. La galerie sert de référence aux captures et aux relectures ;
 * les textes sont ceux de la galerie, jamais ceux de l'application.
 */
type Messages = GalleryMessages['components'];

function Buttons({ m }: { m: Messages['buttons'] }) {
  return (
    <div className="gal__stack">
      {(['md', 'sm'] as const).map((size) => (
        <div className="gal__row" key={size}>
          <Button variant="primary" size={size}>
            {m.primary}
          </Button>
          <Button size={size}>{m.secondary}</Button>
          <Button variant="ghost" size={size}>
            {m.ghost}
          </Button>
          <Button variant="danger" size={size}>
            {m.danger}
          </Button>
          <Button variant="primary" size={size} isDisabled>
            {m.disabled}
          </Button>
          <Button size={size} isDisabled>
            {m.disabled}
          </Button>
          {size === 'md' ? (
            <Button variant="primary" keyShortcuts="N">
              {m.create} <Kbd>N</Kbd>
            </Button>
          ) : null}
        </div>
      ))}
      <div className="gal__row">
        <IconButton icon="search" label={m.iconSearch} shortcut="Ctrl K" variant="secondary" />
        <IconButton icon="plus" label={m.iconAdd} shortcut="N" variant="primary" />
        <IconButton icon="close" label={m.iconClose} />
        <IconButton icon="more" label={m.iconMore} size="sm" />
        <IconButton icon="trash" label={m.danger} variant="danger" />
        <ButtonLink href="#gal-components-buttons" variant="secondary">
          {m.link}
        </ButtonLink>
      </div>
    </div>
  );
}

function Icons({ m }: { m: Messages['icons'] }) {
  return (
    <div className="gal__stack">
      <div className="gal__row">
        <Logo label={m.logo} />
        <span className="gal__row gal__row--tight">
          <Icon name="alert-triangle" size="sm" label={m.alert} />
          <Icon name="alert-triangle" label={m.alert} />
          <Icon name="alert-triangle" size="lg" label={m.alert} />
          <span className="gal__value">{m.sizes}</span>
        </span>
      </div>
      <ul className="gal__icons">
        {ICON_NAMES.map((name) => (
          <li className="gal__icon" key={name}>
            <Icon name={name} size="lg" />
            <code className="gal__value">{name}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Fields({ m }: { m: Messages['fields'] }) {
  const [status, setStatus] = useState<string | null>(null);
  const options: SelectOption[] = [
    { id: 'todo', label: m.statusTodo },
    { id: 'doing', label: m.statusDoing },
    { id: 'review', label: m.statusReview },
    { id: 'done', label: m.statusDone },
  ];
  return (
    <div className="gal__fields">
      <TextField label={m.title} hint={m.titleHint} />
      <TextField label={m.key} mono defaultValue={m.keyValue} errorMessage={m.keyError} />
      <TextField label={m.locked} defaultValue={m.lockedValue} isReadOnly />
      <TextField label={m.search} type="search" placeholder={m.searchPlaceholder} />
      <TextArea label={m.description} hint={m.descriptionHint} rows={3} />
      <Select
        label={m.status}
        placeholder={m.statusPlaceholder}
        options={options}
        value={status}
        onChange={setStatus}
      />
      <Select
        label={m.priority}
        placeholder={m.priorityPlaceholder}
        errorMessage={m.priorityError}
        options={[
          { id: 'high', label: m.priorityHigh },
          { id: 'low', label: m.priorityLow },
        ]}
      />
    </div>
  );
}

function Choices({ m }: { m: Messages['choices'] }) {
  return (
    <div className="gal__fields">
      <div className="gal__stack">
        <Checkbox defaultSelected>{m.option}</Checkbox>
        <Checkbox isIndeterminate>{m.partial}</Checkbox>
        <Checkbox>{m.option}</Checkbox>
        <Checkbox isDisabled>{m.disabled}</Checkbox>
        <Checkbox aria-label={m.row} />
      </div>
      <RadioGroup label={m.scope} defaultValue="project">
        <Radio value="project">{m.scopeProject}</Radio>
        <Radio value="all">{m.scopeAll}</Radio>
        <Radio value="mine">{m.scopeMine}</Radio>
      </RadioGroup>
      <div className="gal__stack">
        <Switch defaultSelected>{m.toggle}</Switch>
        <Switch>{m.toggle}</Switch>
        <Switch isDisabled>{m.toggleLocked}</Switch>
      </div>
    </div>
  );
}

function Tooltips({ m }: { m: Messages['tooltip'] }) {
  return (
    <div className="gal__row">
      <Tooltip label={m.create} shortcut="N">
        <Button variant="primary" keyShortcuts="N">
          {m.create}
        </Button>
      </Tooltip>
      <IconButton icon="search" label={m.search} shortcut="Ctrl K" variant="secondary" />
      <IconButton icon="layout-grid" label={m.palette} shortcut="Ctrl K" />
    </div>
  );
}

function DensitySample({ m, row }: { m: Messages; row: string }) {
  return (
    <>
      <span className="gal__value">{row}</span>
      <div className="gal__row">
        <Button variant="primary">{m.buttons.create}</Button>
        <Button>{m.buttons.secondary}</Button>
        <Button variant="ghost">{m.buttons.ghost}</Button>
        <IconButton icon="search" label={m.buttons.iconSearch} tooltip={false} />
      </div>
      <TextField label={m.fields.key} mono defaultValue={SAMPLE_KEY} />
      <div className="gal__row">
        <Checkbox defaultSelected>{m.choices.option}</Checkbox>
        <Switch defaultSelected>{m.choices.toggle}</Switch>
      </div>
    </>
  );
}

/** Les composants de L10, une section par famille, puis les deux densités côte à côte. */
export function ComponentsSections({ g }: { g: GalleryMessages }) {
  const t = useT();
  const locale = useLocale();
  const { context } = usePreferences();
  const m = g.components;
  return (
    <div className="gal__group" id="gal-components">
      <Section id="gal-components-buttons" title={m.sections.buttons} note={m.notes.buttons}>
        <Buttons m={m.buttons} />
      </Section>
      <Section id="gal-components-icons" title={m.sections.icons} note={m.notes.icons}>
        <Icons m={m.icons} />
      </Section>
      <Section id="gal-components-fields" title={m.sections.fields} note={m.notes.fields}>
        <Fields m={m.fields} />
      </Section>
      <Section id="gal-components-choices" title={m.sections.choices} note={m.notes.choices}>
        <Choices m={m.choices} />
      </Section>
      <Section id="gal-components-tooltip" title={m.sections.tooltip} note={m.notes.tooltip}>
        <Tooltips m={m.tooltip} />
      </Section>
      <Section id="gal-components-densities" title={m.sections.densities} note={m.notes.densities}>
        <div className="gal__samples">
          {(['normal', 'compact'] as const).map((density) => (
            <div
              className="gal__sample"
              key={density}
              data-theme={context.theme}
              data-mode={context.mode}
              data-density={density}
            >
              <DensitySample
                m={m}
                row={m.density(
                  t.appearance.densities[density].toLocaleLowerCase(locale),
                  resolved[context.theme][context.mode][density]['--ath-size-row'],
                )}
              />
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}
