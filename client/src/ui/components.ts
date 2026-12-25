/** Tiny DOM helpers shared by every screen: no UI framework needed for a handful of menus. */

export const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
};

export const button = (label: string, onClick: () => void, variant: 'primary' | 'secondary' = 'primary') => {
  const node = h('button', `btn ${variant}`, label);
  node.addEventListener('click', onClick);
  return node;
};

export const panel = (...children: (Node | string)[]) => h('div', 'panel', ...children);

export const title = (text: string) => h('h1', '', text);

export const tagline = (text: string) => h('p', 'tagline', text);

/** A row of buttons where exactly one is selected (difficulty, duration, quality…). */
export const choice = <T>(
  label: string,
  options: readonly { value: T; label: string }[],
  initial: T,
  onChange: (value: T) => void,
) => {
  const row = h('div', 'choice');
  const buttons = options.map((option) => {
    const node = h('button', 'choice-option', option.label);
    node.classList.toggle('selected', option.value === initial);
    node.addEventListener('click', () => {
      buttons.forEach((b) => b.classList.remove('selected'));
      node.classList.add('selected');
      onChange(option.value);
    });
    return node;
  });
  row.append(...buttons);
  return h('div', 'field', h('span', 'field-label', label), row);
};

export const slider = (
  label: string,
  { min, max, step, value }: { min: number; max: number; step: number; value: number },
  format: (value: number) => string,
  onChange: (value: number) => void,
) => {
  const output = h('span', 'field-value', format(value));
  const input = h('input', '');
  Object.assign(input, {
    type: 'range',
    min: String(min),
    max: String(max),
    step: String(step),
    value: String(value),
  });
  input.addEventListener('input', () => {
    output.textContent = format(Number(input.value));
    onChange(Number(input.value));
  });
  return h('label', 'field', h('span', 'field-label', label, output), input);
};
