import { button, h, panel, tagline, title } from '../components.ts';

export interface AccountScreen {
  /** Which tab opens first. */
  mode: 'login' | 'register';
  /** Pre-filled pseudo (the one used as a guest). */
  name: string;
  /** Sends the form; rejects with the message to show (pseudo taken, wrong password…). */
  onSubmit: (mode: 'login' | 'register', name: string, password: string) => Promise<void>;
  onBack: () => void;
}

const field = (label: string, input: HTMLInputElement, hint?: string) =>
  h('label', 'field', h('span', 'field-label', label), input, ...(hint ? [h('span', 'hint', hint)] : []));

/** Sign in, or create an account: pseudo and password, nothing else. */
export const accountScreen = (screen: AccountScreen) => {
  let mode = screen.mode;
  const name = h('input', 'text-input');
  Object.assign(name, {
    value: screen.name,
    placeholder: 'Ton pseudo',
    maxLength: 16,
    spellcheck: false,
    autocomplete: 'username',
  });
  const password = h('input', 'text-input');
  Object.assign(password, { type: 'password', placeholder: 'Mot de passe', maxLength: 128 });
  const confirm = h('input', 'text-input');
  Object.assign(confirm, { type: 'password', placeholder: 'Encore une fois', maxLength: 128 });
  const error = h('p', 'error hidden');
  const heading = title('');
  const sub = tagline('');
  const confirmField = field('Confirme le mot de passe', confirm);
  const submit = button('', () => void send());
  const switchMode = button('', () => show(mode === 'login' ? 'register' : 'login'), 'secondary');

  const show = (next: 'login' | 'register') => {
    mode = next;
    const register = mode === 'register';
    heading.textContent = register ? 'Créer un compte' : 'Connexion';
    sub.textContent = register
      ? 'Garde ton niveau, ton XP et tes stats, sur tous tes appareils'
      : 'Content de te revoir !';
    password.autocomplete = register ? 'new-password' : 'current-password';
    confirmField.classList.toggle('hidden', !register);
    submit.textContent = register ? 'Créer mon compte' : 'Se connecter';
    switchMode.textContent = register ? 'J’ai déjà un compte' : 'Pas de compte ? En créer un';
    error.classList.add('hidden');
  };

  const send = async () => {
    if (mode === 'register' && password.value !== confirm.value) {
      error.textContent = 'Les deux mots de passe ne sont pas pareils.';
      error.classList.remove('hidden');
      return;
    }
    submit.disabled = true;
    submit.textContent = '…';
    try {
      await screen.onSubmit(mode, name.value, password.value);
    } catch (e) {
      error.textContent = (e as Error).message;
      error.classList.remove('hidden');
      show(mode);
      error.classList.remove('hidden');
    } finally {
      submit.disabled = false;
    }
  };

  for (const input of [name, password, confirm])
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') void send();
    });

  show(mode);
  const root = panel(
    heading,
    sub,
    error,
    field('Pseudo', name, 'De 3 à 16 caractères : lettres, chiffres, - _ .'),
    field('Mot de passe', password, 'Au moins 6 caractères.'),
    confirmField,
    h('div', 'menu', submit, switchMode, button('Retour', screen.onBack, 'secondary')),
  );
  root.classList.add('wide', 'columns', 'account');
  return root;
};
