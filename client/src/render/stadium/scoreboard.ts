import * as THREE from 'three';

export interface ScoreboardContent {
  score: readonly [number, number];
  colors: readonly [string, string];
  clock: string;
  /** Replaces the score for a moment ("BUT !"). */
  message: string | null;
}

/** The giant screens behind both goals: the live score, and the big moments. */
export class Scoreboard {
  readonly group = new THREE.Group();
  private readonly canvas = document.createElement('canvas');
  private readonly texture: THREE.CanvasTexture;
  private shown = '';

  constructor(distance: number) {
    this.canvas.width = 768;
    this.canvas.height = 288;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.MeshBasicMaterial({ map: this.texture });
    const frame = new THREE.MeshLambertMaterial({ color: '#262044' });
    const leg = new THREE.MeshLambertMaterial({ color: '#8e97ad' });
    for (const side of [-1, 1]) {
      const board = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(11.4, 4.6, 0.6), frame);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 4.05), screen);
      face.position.z = 0.31;
      board.add(box, face);
      for (const x of [-4.2, 4.2]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 5.6, 10), leg);
        post.position.set(x, -4.6, -0.1);
        board.add(post);
      }
      board.position.set(side * distance, 7.4, 0);
      board.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      this.group.add(board);
    }
    this.show({ score: [0, 0], colors: ['#3d7bff', '#ff4d5e'], clock: '', message: 'CRAZY STRIKERZ' });
  }

  show(content: ScoreboardContent): void {
    const key = JSON.stringify(content);
    if (key === this.shown) return;
    this.shown = key;
    const ctx = this.canvas.getContext('2d')!;
    const { width, height } = this.canvas;
    ctx.fillStyle = '#100c26';
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const font = (size: number) => (ctx.font = `900 ${size}px 'Epi Rounded', 'Arial Black', sans-serif`);
    if (content.message) {
      ctx.fillStyle = '#ffcf3f';
      font(130);
      ctx.fillText(content.message, width / 2, height / 2 + 6, width - 60);
    } else {
      content.colors.forEach((color, i) => {
        ctx.fillStyle = color;
        ctx.fillRect(i === 0 ? 0 : width - 250, 0, 250, height);
        ctx.fillStyle = '#ffffff';
        font(190);
        ctx.fillText(String(content.score[i as 0 | 1]), i === 0 ? 125 : width - 125, height / 2 + 8);
      });
      ctx.fillStyle = '#ffcf3f';
      font(82);
      ctx.fillText(content.clock, width / 2, height / 2 + 6);
    }
    // The dots of the screen.
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    for (let y = 0; y < height; y += 5) ctx.fillRect(0, y, width, 1.6);
    this.texture.needsUpdate = true;
  }
}
