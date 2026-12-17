// The player behind the coach's voice holds one clip at a time (ROADMAP Stage 5 53j). Each of expo-audio's players is a whole
// player of the phone's own (Android's ExoPlayer, with a decoder, a sound track and a media session, read 2026-12-17), and a
// phone gives an app only so many: kept for every clip heard, as until 53j, a member's day of many wordings would hold dozens
// for as long as the app was open. So a clip's player is made as it is said, and freed as it ends or is stopped. Pure but for
// the players, which the phone, or a test, hands in.

import type { ClipFile } from "../camera/voice";

export interface ClipPlayer {
  play(): void;
  pause(): void;
  /** Given back to the phone: never used again. */
  free(): void;
}

export class OneClip {
  private player: ClipPlayer | null = null;

  /** `make`: a player of this file, which calls `ended` when its clip has played to its end. */
  constructor(private readonly make: (file: ClipFile, ended: () => void) => ClipPlayer) {}

  /** Plays the file, in place of any clip before it. `ended` is called once, and only while this is still the clip. */
  play(file: ClipFile, ended: () => void): void {
    this.stop();
    const player: ClipPlayer = this.make(file, () => {
      if (this.player !== player) return;
      this.player = null;
      player.free();
      ended();
    });
    this.player = player;
    player.play();
  }

  stop(): void {
    const player = this.player;
    this.player = null;
    if (player === null) return;
    player.pause();
    player.free();
  }
}
