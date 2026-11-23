import { useState } from 'react';
import {
  AddFilterChip,
  Avatar,
  Button,
  ButtonLink,
  Checkbox,
  Counter,
  FilterChip,
  ICON_NAMES,
  Icon,
  IconButton,
  Kbd,
  KeyChip,
  Logo,
  Radio,
  RadioGroup,
  Select,
  STATUS_TONES,
  StatePill,
  StatusPill,
  Switch,
  TextArea,
  TextField,
  Tooltip,
  type SelectOption,
} from '@athena/ui-v2';
import { resolved } from '@athena/tokens-v2';
import { useLocale, useT } from '../i18n';
import { usePreferences } from '../preferences/provider';
import { SAMPLE_KEY, STATES } from './tokens';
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

function Pills({ m }: { m: Messages['pills'] }) {
  return (
    <div className="gal__stack">
      <div className="gal__row" role="group" aria-label={m.tones}>
        {STATUS_TONES.map((tone) => (
          <StatusPill key={tone} tone={tone} label={m.tone[tone]} />
        ))}
      </div>
      <div className="gal__row" role="group" aria-label={m.states}>
        {STATES.map(([key, dictionaryKey]) => (
          <StatePill key={key} state={key} label={m.state[dictionaryKey]} />
        ))}
      </div>
      <div className="gal__row" role="group" aria-label={m.dot}>
        {(['blue', 'orange', 'green', 'gray'] as const).map((tone) => (
          <StatusPill key={tone} tone={tone} label={m.tone[tone]} appearance="dot" />
        ))}
      </div>
      <div className="gal__row" role="group" aria-label={m.workflow}>
        <StatusPill tone="gray" label={m.draft} count={34} />
        <StatusPill tone="orange" label={m.review} count={66} />
        <StatusPill tone="green" label={m.validated} count={255} />
        <StatusPill tone="slate" label={m.obsolete} count={57} />
      </div>
    </div>
  );
}

function Counters({ m }: { m: Messages['counters'] }) {
  return (
    <div className="gal__stack">
      <div className="gal__row" role="group" aria-label={m.counters}>
        <Button>
          {m.inbox} <Counter value={5} label={m.unread(5)} />
        </Button>
        <Button>
          {m.inbox} <Counter value={120} label={m.overflow} />
        </Button>
        <span className="gal__row gal__row--tight">
          {m.todo} <Counter value={4} tone="quiet" label={m.todoCount} />
        </span>
      </div>
      <div className="gal__row" role="group" aria-label={m.keys}>
        <KeyChip>{m.keyTicket}</KeyChip>
        <KeyChip size="sm" quiet>
          {m.keyCard}
        </KeyChip>
        <KeyChip variant="boxed">{m.keyProject}</KeyChip>
      </div>
      <div className="gal__row" role="group" aria-label={m.avatars}>
        <Avatar name={m.me} tone="strong" />
        {m.others.map((name) => (
          <Avatar key={name} name={name} />
        ))}
        <Avatar name={m.others[0] ?? m.me} size="sm" />
        <Avatar name={m.others[1] ?? m.me} size="lg" />
        <span className="gal__row gal__row--tight">
          <Avatar name={m.others[2] ?? m.me} decorative /> {m.others[2]}
        </span>
      </div>
    </div>
  );
}

function Chips({ m }: { m: Messages['chips'] }) {
  const pool = [m.state, m.assignee];
  const [active, setActive] = useState<string[]>(pool);
  const missing = pool.find((label) => !active.includes(label));
  return (
    <div className="gal__row">
      {active.map((label) => (
        <FilterChip
          key={label}
          label={label}
          removeLabel={m.remove(label)}
          onPress={() => undefined}
          onRemove={() => setActive((list) => list.filter((x) => x !== label))}
        />
      ))}
      <FilterChip
        label={m.priority}
        removeLabel={m.remove(m.priority)}
        onRemove={() => undefined}
      />
      <AddFilterChip
        onPress={() => {
          if (missing) setActive((list) => [...list, missing]);
        }}
      >
        {m.add}
      </AddFilterChip>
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
        <KeyChip>{SAMPLE_KEY}</KeyChip>
        <StatusPill tone="orange" label={m.sample.status} />
        <Avatar name={m.sample.person} size="sm" />
      </div>
      <div className="gal__row">
        <Checkbox defaultSelected>{m.choices.option}</Checkbox>
        <Switch defaultSelected>{m.choices.toggle}</Switch>
      </div>
    </>
  );
}

/** Les composants de L10 et L11a, une section par famille, puis les deux densités côte à côte. */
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
      <Section id="gal-components-pills" title={m.sections.pills} note={m.notes.pills}>
        <Pills m={m.pills} />
      </Section>
      <Section id="gal-components-counters" title={m.sections.counters} note={m.notes.counters}>
        <Counters m={m.counters} />
      </Section>
      <Section id="gal-components-chips" title={m.sections.chips} note={m.notes.chips}>
        <Chips m={m.chips} />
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
