import './ui/styles/main.css';
import { Game } from './game.ts';
import { loadModels } from './render/models.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

// The font too: the shirt numbers and the boards are drawn with it.
await Promise.all([loadModels(), document.fonts.load("900 40px 'Epi Rounded'")]);
const game = new Game(canvas, ui);
game.start();
// For the screenshots and manual tests, in development only.
if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;
