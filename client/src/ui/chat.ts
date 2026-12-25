import { CHAT_MAX_LENGTH, QUICK_CHAT, type ChatMessage } from '@crazy-strikerz/shared';
import { teamColor } from '../teams.ts';
import { h } from './components.ts';

/** Lines stay this long on screen during a match (seconds), then fade (the history stays in the box). */
const LINE_SECONDS = 8;
const MAX_LINES = 30;

/**
 * The chat, bottom left: what everybody says, the quick messages (keys 1 to 4, or the buttons in a lobby) and a
 * field to type. In a lobby it stays open; during a match it opens with the chat key and closes after sending.
 */
export class ChatBox {
  readonly element = h('div', 'chat hidden');
  private readonly lines = h('div', 'chat-lines');
  private readonly input = h('input', 'chat-input');
  private readonly quick = h('div', 'chat-quick');
  /** Sends a message: a typed one, or a quick one by its number. */
  onSend: ((message: { text: string } | { quick: number }) => void) | null = null;
  /** Called when the field closes during a match (to capture the mouse again). */
  onClose: (() => void) | null = null;
  private docked = false;

  constructor() {
    Object.assign(this.input, {
      maxLength: CHAT_MAX_LENGTH,
      placeholder: 'Écris un message… (Entrée pour envoyer)',
      spellcheck: false,
    });
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const text = this.input.value.trim();
        if (text) this.onSend?.({ text });
        this.input.value = '';
        if (!this.docked) this.close();
      } else if (e.key === 'Escape') {
        this.input.value = '';
        if (!this.docked) this.close();
      }
    });
    this.quick.append(
      ...QUICK_CHAT.map((text, i) => {
        const node = h('button', 'chat-quick-btn', h('kbd', '', String(i + 1)), text);
        node.addEventListener('click', () => this.onSend?.({ quick: i }));
        return node;
      }),
    );
    this.element.append(this.lines, this.quick, this.input);
  }

  /** Shown in a party, a quick match or a group; hidden against bots and in the menus. */
  setVisible(visible: boolean): void {
    this.element.classList.toggle('hidden', !visible);
  }

  /** Docked: in a lobby, the field and the quick buttons are always there. */
  setDocked(docked: boolean): void {
    if (this.docked === docked) return;
    this.docked = docked;
    this.element.classList.toggle('docked', docked);
    this.element.classList.toggle('open', docked);
  }

  get isOpen(): boolean {
    return this.element.classList.contains('open');
  }

  /** During a match: opens the field to type (the chat key). */
  open(): void {
    this.element.classList.add('open');
    // Focused after the key press that opened it, so the key itself is not typed in.
    setTimeout(() => this.input.focus(), 0);
  }

  close(): void {
    this.input.blur();
    this.element.classList.remove('open');
    this.onClose?.();
  }

  add(message: ChatMessage, mine = false): void {
    const name = h('span', 'chat-name', `${message.from} : `);
    if (message.section === 0 || message.section === 1) name.style.color = teamColor(message.section);
    const line = h(
      'div',
      `chat-line${message.quick ? ' quick' : ''}${mine ? ' mine' : ''}`,
      name,
      message.text,
    );
    this.lines.append(line);
    while (this.lines.childElementCount > MAX_LINES) this.lines.firstElementChild?.remove();
    this.lines.scrollTop = this.lines.scrollHeight;
    setTimeout(() => line.classList.add('old'), LINE_SECONDS * 1000);
  }

  clear(): void {
    this.lines.replaceChildren();
  }
}
