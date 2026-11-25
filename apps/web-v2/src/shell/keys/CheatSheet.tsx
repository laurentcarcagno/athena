import { useRef, useState } from 'react';
import { Button, Kbd, Modal, Switch, type ButtonProps } from '@athena/ui-v2';
import { useT } from '../../i18n';
import {
  checkKey,
  DEFAULT_SETTINGS,
  displayKey,
  keyOf,
  SCOPES,
  SHORTCUTS,
  typedKey,
  withKey,
  type FixedKeyId,
  type ShortcutId,
  type ShortcutSettings,
} from './model';
import type { GoTarget } from './registry';
import './keys.css';

/**
 * L'aide-mémoire (`?`) et le réglage des raccourcis : ce que fait chaque touche, ce qui est possible sur l'écran où l'on se trouve,
 * un interrupteur pour tous les raccourcis à une touche et, par raccourci, « Modifier » pour lui donner une autre touche (WCAG 2.1.4).
 * Les touches fixes (`Ctrl K`, `Entrée`, `Échap`) sont dites, sans réglage. Le même réglage s'inscrira dans le Profil (L70).
 */
export interface CheatSheetProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  settings: ShortcutSettings;
  onChange: (next: ShortcutSettings) => void;
  /** Ce que l'écran sait faire à l'ouverture : les raccourcis et touches fixes qui ont une action. */
  available: ReadonlySet<ShortcutId | FixedKeyId>;
  goTargets: readonly GoTarget[];
}

/** L'événement clavier de React Aria : il ne remonte pas, sauf si on le demande (`continuePropagation`). */
type AriaKeyEvent = Parameters<NonNullable<ButtonProps['onKeyDown']>>[0];

const MODIFIER_ONLY = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Dead']);

export function CheatSheet({
  isOpen,
  onOpenChange,
  settings,
  onChange,
  available,
  goTargets,
}: CheatSheetProps) {
  const t = useT().shell.keys;
  const [capturing, setCapturing] = useState<ShortcutId | null>(null);
  const [feedback, setFeedback] = useState('');
  const [problem, setProblem] = useState('');
  const buttons = useRef(new Map<ShortcutId, HTMLButtonElement>());

  const stopCapture = () => setCapturing(null);

  const onCaptureKey = (id: ShortcutId) => (event: AriaKeyEvent) => {
    if (capturing !== id || MODIFIER_ONLY.has(event.key) || event.key === 'Tab') {
      event.continuePropagation();
      return;
    }
    // La frappe est pour le réglage : ni la fenêtre (`Échap`) ni le registre n'en font autre chose.
    event.preventDefault();
    if (event.key === 'Escape') {
      setFeedback(t.cancelled);
      stopCapture();
      return;
    }
    // Maj + lettre n'est pas la lettre (`typedKey`) : « Maj E » ne s'enregistre pas « e », il est refusé comme les commandes.
    const check =
      event.ctrlKey || event.metaKey || event.altKey || typedKey(event) === null
        ? ({ ok: false, reason: 'invalid' } as const)
        : checkKey(settings, id, event.key);
    if (check.ok) {
      onChange(withKey(settings, id, check.key));
      setProblem('');
      setFeedback(t.changed(t.names[id], displayKey(check.key)));
      stopCapture();
    } else {
      setProblem(
        check.reason === 'taken' ? t.taken(displayKey(event.key), t.names[check.by]) : t.invalid,
      );
    }
  };

  const reset = () => {
    onChange(DEFAULT_SETTINGS);
    setProblem('');
    setFeedback(t.resetDone);
    stopCapture();
  };

  const isAvailable = (id: ShortcutId | FixedKeyId) => available.has(id);
  const customised = !settings.enabled || Object.keys(settings.keys).length > 0;

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          stopCapture();
          setProblem('');
          setFeedback('');
        }
        onOpenChange(open);
      }}
      title={t.title}
      description={t.description}
      closeLabel={t.close}
      footer={
        <Button variant="secondary" onPress={reset} isDisabled={!customised}>
          {t.reset}
        </Button>
      }
    >
      <div className="ath-keys">
        <Switch
          isSelected={settings.enabled}
          onChange={(enabled) => onChange({ ...settings, enabled })}
        >
          {t.enable}
        </Switch>
        {settings.enabled ? null : <p className="ath-keys__note">{t.off}</p>}
        {/* Deux zones, chacune de son rôle pour toute sa vie : l'instruction et le résultat sont polis, le refus est une alerte. */}
        <p role="status" className="ath-keys__feedback">
          {capturing && !problem ? t.press(t.names[capturing]) : problem ? '' : feedback}
        </p>
        <p role="alert" className="ath-keys__feedback">
          {problem}
        </p>

        {SCOPES.map((scope) => (
          <section key={scope} className="ath-keys__group" aria-labelledby={`ath-keys-${scope}`}>
            <h3 id={`ath-keys-${scope}`} className="ath-keys__heading">
              {t.scopes[scope]}
            </h3>
            <ul className="ath-keys__list">
              {scope === 'global' ? (
                <FixedRow id="palette" ready />
              ) : scope === 'list' ? (
                <>
                  <FixedRow id="open" ready={isAvailable('open')} />
                  <FixedRow id="close" ready={isAvailable('close')} />
                </>
              ) : null}
              {SHORTCUTS.filter((s) => s.scope === scope).map((spec) => {
                const ready = spec.id === 'go' ? goTargets.length > 0 : isAvailable(spec.id);
                const name = t.names[spec.id];
                const key = displayKey(keyOf(settings, spec.id));
                return (
                  <li key={spec.id} className="ath-keys__row">
                    <span className="ath-keys__name">{name}</span>
                    {settings.enabled && !ready ? (
                      <span className="ath-keys__quiet">{t.unavailable}</span>
                    ) : null}
                    <Kbd {...(settings.enabled ? {} : { className: 'ath-keys__off' })}>{key}</Kbd>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={capturing === spec.id ? t.pressing(name) : t.change(name)}
                      ref={(node) => {
                        if (node) buttons.current.set(spec.id, node);
                        else buttons.current.delete(spec.id);
                      }}
                      onPress={() => {
                        setProblem('');
                        setFeedback('');
                        setCapturing(capturing === spec.id ? null : spec.id);
                      }}
                      onKeyDown={onCaptureKey(spec.id)}
                      onBlur={() => {
                        if (capturing === spec.id) stopCapture();
                      }}
                    >
                      {capturing === spec.id ? t.pressShort : t.edit}
                    </Button>
                    {spec.id === 'go' && goTargets.length > 0 ? (
                      <ul className="ath-keys__go" aria-label={t.names.go}>
                        {goTargets.map((target) => (
                          <li key={target.letter} className="ath-keys__row">
                            <span className="ath-keys__name">{target.label}</span>
                            <span className="ath-keys__chord">
                              <Kbd>{displayKey(keyOf(settings, 'go'))}</Kbd>
                              <span className="ath-keys__then">{t.then}</span>
                              <Kbd>{displayKey(target.letter)}</Kbd>
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );

  function FixedRow({ id, ready }: { id: FixedKeyId; ready: boolean }) {
    return (
      <li className="ath-keys__row">
        <span className="ath-keys__name">{t.fixed[id]}</span>
        {!ready ? <span className="ath-keys__quiet">{t.unavailable}</span> : null}
        <Kbd>{t.fixedKeys[id]}</Kbd>
      </li>
    );
  }
}
