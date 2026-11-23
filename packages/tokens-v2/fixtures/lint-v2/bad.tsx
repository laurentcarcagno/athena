// Fichier fautif : chaque ligne enfreint une règle de lint-v2.
import { primitive } from '@athena/tokens-v2/tokens/primitives/color.json';

export function Bad({ width }: { width: number }) {
  const el = document.body;
  el.style.width = '12px';
  el.setAttribute('style', 'color: red');
  return (
    <div style={{ width, '--ok': 1 }}>
      <span style="color: red" />
      <i style={styles} />
      <svg fill="red" stroke="#123456" />
      <b className={css('1.5rem')}>{primitive}</b>
      <u data-var="var(--ath-core-color-neutral-0)" />
    </div>
  );
}
