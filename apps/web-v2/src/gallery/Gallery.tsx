import type { CSSProperties, ReactNode } from 'react';
import { cssVar, resolved, type TokenName } from '@athena/tokens-v2';
import { useLocale, useT } from '../i18n';
import { LOCALES, MODE_SETTINGS, isLocale, isModeSetting, isTheme } from '../preferences/model';
import { usePreferences } from '../preferences/provider';
import { GALLERY_MESSAGES } from './messages';
import './gallery.css';
import {
  BORDERS,
  DATA_SERIES,
  ELEVATIONS,
  GAPS,
  HUES,
  MOTION,
  RADII,
  SAMPLE_KEY,
  SHELL,
  STATES,
  SURFACES,
  TEXTS,
  TYPOGRAPHY,
  border,
  data,
  elevation,
  gap,
  hue,
  motion,
  radius,
  shell,
  state,
  stem,
  surface,
  text,
  typography,
} from './tokens';

/**
 * Galerie des jetons (développement seulement). Elle montre chaque jeton dans le contexte courant (thème, mode, densité), en
 * s'appuyant sur le CSS généré, et affiche la valeur finale tirée de la table du générateur. Les composants viennent aux lots
 * L10 et suivants : cette page n'en montre aucun.
 */

function Section({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <section className="gal__section" aria-labelledby={id}>
      <h2 className="gal__section-title" id={id}>
        {title}
      </h2>
      <p className="gal__note">{note}</p>
      {children}
    </section>
  );
}

function Choice<V extends string>({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  legend: string;
  name: string;
  value: V;
  /** `lang` : langue du libellé quand elle diffère de celle de la page (WCAG 3.1.2), pour les noms de langue. */
  options: readonly { value: V; label: string; lang?: string }[];
  onChange: (next: V) => void;
}) {
  return (
    <fieldset className="gal__choice">
      <legend className="gal__legend">{legend}</legend>
      {options.map((o) => (
        <label className="gal__option" key={o.value}>
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
          />
          <span lang={o.lang}>{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

export default function Gallery() {
  const t = useT();
  const { setting, context, overridden, override, clearOverride } = usePreferences();
  const locale = useLocale();
  const g = GALLERY_MESSAGES[locale];
  const values = resolved[context.theme][context.mode][context.density];
  const value = (name: TokenName): string => values[name];
  const themeOptions = Object.keys(t.appearance.themes).filter(isTheme);

  return (
    <main className="gal" id="content">
      <header className="gal__header">
        <h1 className="gal__title">{g.title}</h1>
        <p className="gal__intro">{g.intro}</p>
        <div className="gal__controls" role="group" aria-label={g.controls}>
          <Choice
            legend={t.appearance.theme}
            name="gallery-theme"
            value={setting.family}
            options={themeOptions.map((id) => ({ value: id, label: t.appearance.themes[id] }))}
            onChange={(family) => override({ family })}
          />
          <Choice
            legend={t.appearance.mode}
            name="gallery-mode"
            value={setting.mode}
            options={MODE_SETTINGS.map((m) => ({ value: m, label: t.appearance.modes[m] }))}
            onChange={(mode) => isModeSetting(mode) && override({ mode })}
          />
          <Choice
            legend={t.appearance.density}
            name="gallery-density"
            value={setting.density}
            options={(['normal', 'compact'] as const).map((d) => ({
              value: d,
              label: t.appearance.densities[d],
            }))}
            onChange={(density) => override({ density })}
          />
          <Choice
            legend={t.appearance.language}
            name="gallery-language"
            value={setting.locale}
            options={LOCALES.map((l) => ({ value: l, label: t.appearance.languages[l], lang: l }))}
            onChange={(locale) => isLocale(locale) && override({ locale })}
          />
        </div>
        <p className="gal__status" role="status">
          {g.applied(
            t.appearance.themes[context.theme],
            t.appearance.modes[context.mode].toLocaleLowerCase(locale),
            t.appearance.densities[context.density].toLocaleLowerCase(locale),
          )}{' '}
          {overridden ? g.overridden : null}
        </p>
        {overridden ? (
          <button type="button" className="ath-button" onClick={clearOverride}>
            {g.reset}
          </button>
        ) : null}
      </header>

      <Section id="gal-surfaces" title={g.sections.surfaces} note={g.notes.surfaces}>
        <ul className="gal__grid">
          {SURFACES.map((key) => (
            <li className="gal__swatch" key={key}>
              <span
                className="gal__chip"
                aria-hidden="true"
                style={{ '--gal-sample': cssVar(surface(key)) } as CSSProperties}
              />
              <span className="gal__label">{g.surfaces[key]}</span>
              <code className="gal__name">{stem(surface(key))}</code>
              <code className="gal__value">{value(surface(key))}</code>
            </li>
          ))}
          {BORDERS.map((key) => (
            <li className="gal__swatch" key={key}>
              <span
                className="gal__chip gal__chip--border"
                aria-hidden="true"
                style={{ '--gal-sample': cssVar(border(key)) } as CSSProperties}
              />
              <span className="gal__label">{g.borders[key]}</span>
              <code className="gal__name">{stem(border(key))}</code>
              <code className="gal__value">{value(border(key))}</code>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="gal-text" title={g.sections.text} note={g.notes.text}>
        <ul className="gal__list">
          {TEXTS.map((key) => (
            <li className="gal__text-row" key={key}>
              <span
                className="gal__text-sample"
                style={{ '--gal-sample': cssVar(text(key)) } as CSSProperties}
              >
                {g.text[key]}
              </span>
              <code className="gal__name">{stem(text(key))}</code>
              <code className="gal__value">{value(text(key))}</code>
            </li>
          ))}
          <li className="gal__text-row">
            <span className="gal__action">{g.text.action}</span>
            <code className="gal__name">{stem('--ath-color-action-bg')}</code>
            <code className="gal__value">
              {value('--ath-color-action-bg')} / {value('--ath-color-action-fg')}
            </code>
          </li>
        </ul>
      </Section>

      <Section id="gal-states" title={g.sections.states} note={g.notes.states}>
        <ul className="gal__grid gal__grid--wide">
          {STATES.map(([key, label]) => (
            <li className="gal__swatch" key={key}>
              <span
                className="gal__pill"
                style={
                  {
                    '--gal-bg': cssVar(state(key, 'bg')),
                    '--gal-fg': cssVar(state(key, 'fg')),
                    '--gal-border': cssVar(state(key, 'border')),
                    '--gal-solid': cssVar(state(key, 'solid')),
                  } as CSSProperties
                }
              >
                <span className="gal__dot" aria-hidden="true" />
                {g.states[label]}
              </span>
              <code className="gal__name">{stem(state(key, 'bg'))}</code>
              <code className="gal__value">
                {value(state(key, 'bg'))} / {value(state(key, 'fg'))}
              </code>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="gal-hues" title={g.sections.hues} note={g.notes.hues}>
        <ul className="gal__grid gal__grid--wide">
          {HUES.map((key) => (
            <li className="gal__swatch" key={key}>
              <span
                className="gal__pill"
                style={
                  {
                    '--gal-bg': cssVar(hue(key, 'bg')),
                    '--gal-fg': cssVar(hue(key, 'fg')),
                    '--gal-border': cssVar(hue(key, 'border')),
                    '--gal-solid': cssVar(hue(key, 'solid')),
                  } as CSSProperties
                }
              >
                <span className="gal__dot" aria-hidden="true" />
                {g.hues[key]}
              </span>
              <code className="gal__name">{stem(hue(key, 'bg'))}</code>
              <code className="gal__value">
                {value(hue(key, 'bg'))} / {value(hue(key, 'fg'))}
              </code>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="gal-data" title={g.sections.data} note={g.notes.data}>
        <ul className="gal__grid">
          {DATA_SERIES.map((n) => (
            <li className="gal__swatch" key={n}>
              <span
                className="gal__chip"
                aria-hidden="true"
                style={{ '--gal-sample': cssVar(data(n)) } as CSSProperties}
              />
              <span className="gal__label">{g.labels.dataSeries(n)}</span>
              <code className="gal__name">{stem(data(n))}</code>
              <code className="gal__value">{value(data(n))}</code>
            </li>
          ))}
          <li className="gal__swatch">
            <span
              className="gal__chip"
              aria-hidden="true"
              style={{ '--gal-sample': cssVar('--ath-color-data-neutral') } as CSSProperties}
            />
            <span className="gal__label">{g.labels.dataNeutral}</span>
            <code className="gal__name">{stem('--ath-color-data-neutral')}</code>
            <code className="gal__value">{value('--ath-color-data-neutral')}</code>
          </li>
        </ul>
      </Section>

      <Section id="gal-type" title={g.sections.typography} note={g.notes.typography}>
        <ul className="gal__list">
          {TYPOGRAPHY.map((key) => (
            <li className="gal__type-row" key={key}>
              <span
                className="gal__type-sample"
                style={
                  {
                    '--gal-family': cssVar(typography(key, 'family')),
                    '--gal-size': cssVar(typography(key, 'size')),
                    '--gal-weight': cssVar(typography(key, 'weight')),
                    '--gal-spacing': cssVar(typography(key, 'letter-spacing')),
                    '--gal-leading': cssVar(typography(key, 'line-height')),
                  } as CSSProperties
                }
              >
                {g.typography[key]}
              </span>
              <code className="gal__name">{stem(typography(key, 'size'))}</code>
              <code className="gal__value">
                {value(typography(key, 'size'))} / {value(typography(key, 'weight'))}
              </code>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="gal-scale" title={g.sections.scale} note={g.notes.scale}>
        <h3 className="gal__subtitle">{g.scale.gaps}</h3>
        <ul className="gal__list">
          {GAPS.map((key) => (
            <li className="gal__bar-row" key={key}>
              <span
                className="gal__bar"
                aria-hidden="true"
                style={{ '--gal-size': cssVar(gap(key)) } as CSSProperties}
              />
              <code className="gal__name">{stem(gap(key))}</code>
              <code className="gal__value">{value(gap(key))}</code>
            </li>
          ))}
        </ul>
        <h3 className="gal__subtitle">{g.scale.radii}</h3>
        <ul className="gal__grid">
          {RADII.map((key) => (
            <li className="gal__swatch" key={key}>
              <span
                className="gal__chip gal__chip--radius"
                aria-hidden="true"
                style={{ '--gal-radius': cssVar(radius(key)) } as CSSProperties}
              />
              <code className="gal__name">{stem(radius(key))}</code>
              <code className="gal__value">{value(radius(key))}</code>
            </li>
          ))}
        </ul>
        <h3 className="gal__subtitle">{g.scale.elevations}</h3>
        <ul className="gal__grid gal__grid--wide">
          {ELEVATIONS.map((key) => (
            <li className="gal__swatch" key={key}>
              <span
                className="gal__chip gal__chip--raised"
                aria-hidden="true"
                style={{ '--gal-shadow': cssVar(elevation(key)) } as CSSProperties}
              />
              <code className="gal__name">{stem(elevation(key))}</code>
              <code className="gal__value">{value(elevation(key))}</code>
            </li>
          ))}
        </ul>
        <h3 className="gal__subtitle">{g.scale.motion}</h3>
        <ul className="gal__grid">
          {MOTION.map((key) => (
            <li className="gal__swatch" key={key}>
              <code className="gal__name">{stem(motion(key))}</code>
              <code className="gal__value">{value(motion(key))}</code>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="gal-densities" title={g.sections.densities} note={g.notes.densities}>
        <div className="gal__densities">
          {(['normal', 'compact'] as const).map((density) => (
            <div
              className="gal__table"
              key={density}
              data-theme={context.theme}
              data-mode={context.mode}
              data-density={density}
            >
              <div className="gal__table-head">
                {g.labels.row(
                  t.appearance.densities[density].toLocaleLowerCase(locale),
                  resolved[context.theme][context.mode][density]['--ath-size-row'],
                )}
              </div>
              <div className="gal__table-row">
                <span className="gal__table-id">{SAMPLE_KEY}</span>
                <span>{g.labels.sampleBody}</span>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section id="gal-shell" title={g.sections.shell} note={g.notes.shell}>
        <div className="gal__scroll" role="group" aria-label={g.shellScroll} tabIndex={0}>
          <ul className="gal__scale">
            {SHELL.map((key) => (
              <li className="gal__scale-row" key={key}>
                <span className="gal__label">{g.shell[key]}</span>
                <code className="gal__name">{stem(shell(key))}</code>
                <code className="gal__value">{value(shell(key))}</code>
                <span
                  className="gal__bar gal__bar--shell"
                  aria-hidden="true"
                  style={{ '--gal-size': cssVar(shell(key)) } as CSSProperties}
                />
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section id="gal-marking" title={g.sections.marking} note={g.notes.marking}>
        <div className="gal__marking">
          <div className="gal__marking-band">{g.labels.markingText}</div>
          <p className="gal__marking-body">{g.labels.markingBody}</p>
          <div className="gal__marking-band">{g.labels.markingText}</div>
        </div>
      </Section>

      <Section id="gal-focus" title={g.sections.focus} note={g.notes.focus}>
        <div className="gal__actions">
          <button type="button" className="ath-button">
            {g.labels.focusAction}
          </button>
          <button type="button" className="ath-button">
            {g.labels.touchAction}
          </button>
          <code className="gal__value">
            {stem('--ath-size-target-min')} {value('--ath-size-target-min')},{' '}
            {stem('--ath-focus-width')} {value('--ath-focus-width')}
          </code>
        </div>
      </Section>
    </main>
  );
}
