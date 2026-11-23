import type { ReactNode } from 'react';

export function Section({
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

export function Choice<V extends string>({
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
