import { useMemo, useState } from 'react';
import {
  AddFilterChip,
  Avatar,
  Button,
  ButtonLink,
  Checkbox,
  Counter,
  CoverageRing,
  FilterChip,
  Gauge,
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
  StackedBar,
  StackedBarLegend,
  StatePill,
  StatusPill,
  Switch,
  TextArea,
  TextField,
  ToastRegion,
  Tooltip,
  createToastQueue,
  showToast,
  type GaugeTone,
  type MeasureTone,
  type SelectOption,
} from '@athena/ui-v2';
import { resolved } from '@athena/tokens-v2';
import { useLocale, useT } from '../i18n';
import { usePreferences } from '../preferences/provider';
import { SAMPLE_KEY, STATES } from './tokens';
import { CardsDemo, ViewStatesDemo } from './Cards';
import { ChartsDemo } from './Charts';
import { CommandDemo } from './Command';
import { DatesDemo, TimerDemo } from './DateTime';
import { EditorDemo, GraphDemo } from './Editor';
import { BreadcrumbsDemo, DrawerDemo, ModalDemo, ViewBarDemo } from './Layers';
import { Menus, SectionNavDemo, TabsDemo, Toggles } from './Navigation';
import { Section } from './parts';
import { TableDemo } from './Tables';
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
        <IconButton
          icon="search"
          label={m.iconSearch}
          shortcut="Ctrl K"
          keyShortcuts="Control+K"
          variant="secondary"
        />
        <IconButton icon="plus" label={m.iconAdd} shortcut="N" keyShortcuts="N" variant="primary" />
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
      <IconButton
        icon="search"
        label={m.search}
        shortcut="Ctrl K"
        keyShortcuts="Control+K"
        variant="secondary"
      />
      <IconButton icon="layout-grid" label={m.palette} shortcut="Ctrl K" keyShortcuts="Control+K" />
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
        <StatusPill tone="gray" label={m.draft} count={34} countLabel={m.tickets(34)} />
        <StatusPill tone="orange" label={m.review} count={66} countLabel={m.tickets(66)} />
        <StatusPill tone="green" label={m.validated} count={255} countLabel={m.tickets(255)} />
        <StatusPill tone="slate" label={m.obsolete} count={57} countLabel={m.tickets(57)} />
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
  const pool = [m.state, m.assignee, m.priority];
  const [active, setActive] = useState<string[]>(pool);
  const missing = pool.find((label) => !active.includes(label));
  return (
    <div className="gal__row">
      {active.map((label) => (
        <FilterChip
          key={label}
          label={label}
          editLabel={m.edit(label)}
          removeLabel={m.remove(label)}
          onPress={() => undefined}
          onRemove={() => setActive((list) => list.filter((x) => x !== label))}
        />
      ))}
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

/** Les parts de chaque tracker de la planche Main : validé, en cours, en revue, à faire. */
const TRACKERS = [
  ['requirements', [255, 58, 66, 33]],
  ['interfaces', [46, 21, 12, 17]],
  ['tasks', [131, 60, 14, 33]],
  ['tests', [123, 57, 30, 91]],
  ['anomalies', [40, 10, 2, 5]],
] as const;

/** Teintes de statut des quatre parts de la planche Main : Validé (vert), En cours (bleu), En revue (orange), À faire (gris). */
const PART_TONES: readonly MeasureTone[] = ['green', 'blue', 'orange', 'gray'];

/** Un tracker à sept états : au-delà de quatre parts, les couleurs forcées répètent leurs rangs (la cinquième reprend la première). */
const SEVEN: readonly (readonly [number, MeasureTone])[] = [
  [120, 'green'],
  [58, 'blue'],
  [30, 'orange'],
  [41, 'gray'],
  [12, 'purple'],
  [9, 'red'],
  [17, 'slate'],
];

function Measures({ m }: { m: Messages['measures'] }) {
  const locale = useLocale();
  const percent = (n: number) =>
    new Intl.NumberFormat(locale, { style: 'percent' }).format(n / 100);
  const rules: readonly [string, number, GaugeTone, string][] = [
    [m.ruleVerified, 91, 'validated', m.stateOk],
    [m.ruleRefines, 98, 'validated', m.stateOk],
    [m.ruleFixes, 67, 'at-risk', m.stateRisk],
    [m.ruleRid, 44, 'blocking', m.stateBlocking],
  ];
  const legend = [
    { key: 'done', label: m.done },
    { key: 'doing', label: m.doing },
    { key: 'review', label: m.review },
    { key: 'todo', label: m.todo },
  ].map((item, index) => ({ ...item, tone: PART_TONES[index] ?? 'neutral' }));
  const sevenLabels = [m.done, m.doing, m.review, m.todo, m.arbitrate, m.blocked, m.deferred];
  const seven = SEVEN.map(([value, tone], index) => ({
    key: `seven-${index}`,
    label: sevenLabels[index] ?? '',
    value,
    tone,
  }));
  return (
    <div className="gal__stack gal__stack--fill">
      <ul className="gal__measure-list" aria-label={m.rules}>
        {rules.map(([label, value, state, stateLabel]) => (
          <li key={label}>
            <Gauge
              layout="inline"
              label={label}
              value={value}
              valueText={percent(value)}
              state={state}
              stateLabel={stateLabel}
            />
          </li>
        ))}
      </ul>
      <div className="gal__measure-sizes" role="group" aria-label={m.sizes}>
        {(
          [
            ['sm', m.sizeSmall],
            ['md', m.sizeMedium],
            ['lg', m.sizeLarge],
          ] as const
        ).map(([size, label]) => (
          <Gauge key={size} size={size} label={label} value={67} valueText={percent(67)} />
        ))}
      </div>
      <div className="gal__measure-cards">
        <div className="gal__sample gal__sample--kpi">
          <h3 className="gal__card-title">{m.kpi}</h3>
          <span className="gal__kpi">{percent(87)}</span>
          <Gauge
            size="sm"
            label={m.kpi}
            showLabel={false}
            showValue={false}
            value={87}
            valueText={percent(87)}
          />
          <span className="gal__value">{m.kpiGoal}</span>
        </div>
        <div className="gal__sample gal__sample--ring">
          <CoverageRing
            label={m.ring}
            value={87}
            valueText={percent(87)}
            state="at-risk"
            stateLabel={m.ringState}
          />
          <div className="gal__ring-text">
            <h3 className="gal__card-title">{m.ring}</h3>
            <span className="gal__value">{m.ringState}</span>
            <span className="gal__value">{m.ringGoal}</span>
          </div>
        </div>
      </div>
      <div className="gal__sample gal__sample--wide">
        <h3 className="gal__card-title">{m.trackers}</h3>
        <ul className="gal__trackers">
          {TRACKERS.map(([key, values]) => {
            const label = m[key];
            const total = values.reduce((sum, n) => sum + n, 0);
            return (
              <li className="gal__tracker" key={key}>
                <span>{label}</span>
                <StackedBar
                  label={label}
                  parts={legend.map((item, index) => ({
                    key: item.key,
                    label: item.label,
                    value: values[index] ?? 0,
                    tone: item.tone,
                  }))}
                />
                <span className="gal__value">{total}</span>
              </li>
            );
          })}
        </ul>
        <StackedBarLegend items={legend} label={m.legend} />
      </div>
      <div className="gal__sample gal__sample--wide">
        <h3 className="gal__card-title">{m.sevenTitle}</h3>
        <StackedBar label={m.sevenBar} parts={seven} />
        <StackedBarLegend
          items={seven.map(({ key, label, tone }) => ({ key, label, tone }))}
          label={m.sevenLegend}
        />
      </div>
    </div>
  );
}

function Toasts({ m }: { m: Messages['toast'] }) {
  const queue = useMemo(() => createToastQueue(), []);
  return (
    <>
      <div className="gal__row">
        <Button
          onPress={() =>
            showToast(queue, {
              message: m.message,
              actionLabel: m.action,
              onAction: () => showToast(queue, { message: m.undone }),
            })
          }
        >
          {m.trigger}
        </Button>
        <Button
          variant="ghost"
          onPress={() => showToast(queue, { message: m.persistent }, { persistent: true })}
        >
          {m.persistentTrigger}
        </Button>
      </div>
      <ToastRegion queue={queue} label={m.region} closeLabel={m.close} />
    </>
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

/** Les composants de L10 à L13b, une section par famille, puis les deux densités côte à côte. */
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
      <Section id="gal-components-measures" title={m.sections.measures} note={m.notes.measures}>
        <Measures m={m.measures} />
      </Section>
      <Section id="gal-components-toasts" title={m.sections.toasts} note={m.notes.toasts}>
        <Toasts m={m.toast} />
      </Section>
      <Section id="gal-components-menus" title={m.sections.menus} note={m.notes.menus}>
        <Menus m={m} />
      </Section>
      <Section id="gal-components-tabs" title={m.sections.tabs} note={m.notes.tabs}>
        <TabsDemo m={m} />
      </Section>
      <Section id="gal-components-toggles" title={m.sections.toggles} note={m.notes.toggles}>
        <Toggles m={m} />
      </Section>
      <Section
        id="gal-components-section-nav"
        title={m.sections.sectionNav}
        note={m.notes.sectionNav}
      >
        <SectionNavDemo m={m} />
      </Section>
      <Section
        id="gal-components-breadcrumbs"
        title={m.sections.breadcrumbs}
        note={m.notes.breadcrumbs}
      >
        <BreadcrumbsDemo m={m} />
      </Section>
      <Section id="gal-components-view-bar" title={m.sections.viewBar} note={m.notes.viewBar}>
        <ViewBarDemo m={m} />
      </Section>
      <Section id="gal-components-modal" title={m.sections.modal} note={m.notes.modal}>
        <ModalDemo m={m} />
      </Section>
      <Section id="gal-components-drawer" title={m.sections.drawer} note={m.notes.drawer}>
        <DrawerDemo m={m} />
      </Section>
      <Section id="gal-components-table" title={m.sections.table} note={m.notes.table}>
        <TableDemo m={m} />
      </Section>
      <Section id="gal-components-cards" title={m.sections.cards} note={m.notes.cards}>
        <CardsDemo m={m} />
      </Section>
      <Section
        id="gal-components-view-states"
        title={m.sections.viewStates}
        note={m.notes.viewStates}
      >
        <ViewStatesDemo m={m} />
      </Section>
      <Section id="gal-components-command" title={m.sections.command} note={m.notes.command}>
        <CommandDemo m={m} />
      </Section>
      <Section id="gal-components-dates" title={m.sections.dates} note={m.notes.dates}>
        <DatesDemo m={m} />
      </Section>
      <Section id="gal-components-timer" title={m.sections.timer} note={m.notes.timer}>
        <TimerDemo m={m} />
      </Section>
      <Section id="gal-components-editor" title={m.sections.editor} note={m.notes.editor}>
        <EditorDemo m={m} />
      </Section>
      <Section id="gal-components-graph" title={m.sections.graph} note={m.notes.graph}>
        <GraphDemo m={m} />
      </Section>
      <Section id="gal-components-chart" title={m.sections.chart} note={m.notes.chart}>
        <ChartsDemo m={m} />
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
