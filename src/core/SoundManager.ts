const SOUND_PATHS = {
  move: "/sounds/move.wav",
  capture: "/sounds/capture.wav",
  check: "/sounds/check.wav",
  move2: "/sounds/move2.wav",
  capture2: "/sounds/capture2.wav",
  check2: "/sounds/check2.wav",
  illegal: "/sounds/illegal.wav",
  win: "/sounds/win.wav",
  loss: "/sounds/loss.wav",
  draw: "/sounds/draw.wav",
  click: "/sounds/click.wav",
} as const;

export type SoundKey = keyof typeof SOUND_PATHS;

export class SoundManager {
  private enabled: boolean = true;
  private audioCache: Map<SoundKey, HTMLAudioElement> = new Map();

  constructor(enabled: boolean) {
    this.enabled = enabled;
  }

  private getAudio(key: SoundKey): HTMLAudioElement {
    let audio = this.audioCache.get(key);
    if (!audio) {
      audio = new Audio(SOUND_PATHS[key]);
      audio.preload = "auto";
      this.audioCache.set(key, audio);
    }
    return audio;
  }

  play(key: SoundKey): void {
    if (this.enabled) {
      const audio = this.getAudio(key);
      audio.currentTime = 0;
      audio.play().catch(() => {});
    }
  }

  playMove(): void { this.play("move"); }
  playCapture(): void { this.play("capture"); }
  playCheck(): void { this.play("check"); }
  playMove2(): void { this.play("move2"); }
  playCapture2(): void { this.play("capture2"); }
  playCheck2(): void { this.play("check2"); }
  playIllegal(): void { this.play("illegal"); }
  playWin(): void { this.play("win"); }
  playLoss(): void { this.play("loss"); }
  playDraw(): void { this.play("draw"); }
  playClick(): void { this.play("click"); }

  setEnabled(enabled: boolean): void { this.enabled = enabled; }
  isEnabled(): boolean { return this.enabled; }
}
