// The app's one sound player (ROADMAP Stage 5 64a-vi, 53b-i; spec Part 2 §13.6: "Sound in a workout uses one player,
// shared with job 53"): expo-audio playing short files kept in the app. A beep mixes with the person's own music, never
// pausing it: in "mixWithOthers" expo-audio asks Android for no audio focus (its AudioModule.requestAudioFocus, read
// 2026-11-23), where its default would pause the music for every beep. The coach's voice (53b-i) lowers the music while
// it speaks and lets it back up after (spec §11.8): for each clip the player asks for "duckOthers", in which expo-audio
// asks Android for focus that lets other sound go quieter (AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK) and gives it back once
// nothing plays (read 2026-11-27), and goes back to mixing when the clip ends. A copy of the app built before expo-audio
// has no player, so it plays nothing and never fails; nor do the tests, which hand in their own (test/screens/setup.js).
import { requireOptionalNativeModule } from "expo";
import { AppState } from "react-native";
import type * as ExpoAudio from "expo-audio";
import type { AudioMode, AudioPlayer } from "expo-audio";
import count from "../../assets/sounds/count.wav";
import go from "../../assets/sounds/go.wav";
import rep from "../../assets/sounds/rep.wav";
import setEnd from "../../assets/sounds/set-end.wav";
import { fileOf, type Clip, type ClipFile } from "../camera/voice";
import { VOICE_CLIPS } from "../camera/voiceClips";
import { OneClip } from "./oneClip";
import { VoiceQueue, type Waits } from "./voiceQueue";

export type SoundName = "rep" | "setEnd" | "count" | "go";

export interface SoundNative {
  play(name: SoundName): void;
  /** One of the coach's clips: the music lowered while it speaks. A clip asked for while another speaks waits for it to
   *  end, and a newer one takes the waiting one's place, so lines never talk over each other or pile up. One that waited
   *  too long is dropped, unless it is true whenever it is heard (`Waits`; "now" by default). Several clips are said one after
   *  the other ("Set complete." "Rest.", 53j). `told`: told of each clip once, heard to its end or not. */
  speak(clips: Clip | readonly Clip[], waits?: Waits, told?: (clip: Clip, heard: boolean) => void): void;
  /** The coach falls silent: what waits is dropped and what speaks is stopped (Sound off, Pause, the count by hand, the
   *  screen closed). */
  hush(): void;
  /** Whether the voice is saying something, or has something to say: the set-up's lines wait until it has not (53l). */
  speaking(): boolean;
}

const FILES: Record<SoundName, number> = { rep, setEnd, count, go };

const MIX: Partial<AudioMode> = { interruptionMode: "mixWithOthers", playsInSilentMode: true, shouldPlayInBackground: false, allowsRecording: false };
const DUCK: Partial<AudioMode> = { ...MIX, interruptionMode: "duckOthers" };

type Audio = typeof ExpoAudio;

function phonePlayer(): SoundNative | null {
  if (requireOptionalNativeModule("ExpoAudio") === null) return null;
  // Loaded only where the phone has it, and set to mix before anything plays.
  const ready = import("expo-audio").then(async (audio) => {
    await audio.setAudioModeAsync(MIX);
    return audio;
  });
  const players = new Map<SoundName, AudioPlayer>();
  let audio: Audio | null = null;
  // The coach's clips, each with a player of its own only while it is said (oneClip.ts).
  const voice = new OneClip((file, ended) => {
    if (audio === null) throw new Error("the sound package is not loaded");
    const player = audio.createAudioPlayer(file);
    player.addListener("playbackStatusUpdate", (status) => {
      if (status.didJustFinish) ended();
    });
    return {
      play: () => {
        player.play();
      },
      pause: () => {
        player.pause();
      },
      free: () => {
        player.remove();
        player.release();
      },
    };
  });
  // One clip at a time (voiceQueue.ts); the clip's own end, or its time running out, lets the next one speak.
  const queue: VoiceQueue = new VoiceQueue(
    {
      play: async (file, current) => {
        if (audio === null) return;
        await audio.setAudioModeAsync(DUCK);
        // Hushed or replaced while it was starting up: it never plays (the re-check's A).
        if (!current()) return;
        voice.play(file, () => {
          queue.ended();
        });
      },
      stop: () => {
        voice.stop();
      },
      rest: () => {
        void audio?.setAudioModeAsync(MIX).catch(() => undefined);
      },
    },
    (then, ms) => setTimeout(then, ms),
    (timer) => {
      clearTimeout(timer);
    },
    () => Date.now(),
  );
  queue.hushWhenAway((listener) => AppState.addEventListener("change", listener));
  // Asked for, and not yet in the queue: the sound package is still loading.
  let coming = 0;

  return {
    // Each play on its own, never behind the one before: a seek that never settled would otherwise silence every sound
    // after it (round one, L2).
    play: (name) => {
      void ready
        .then(async (loaded) => {
          const made = players.get(name);
          // A new player is at its start already; one played before goes back to it.
          if (made !== undefined) await made.seekTo(0);
          const player = made ?? loaded.createAudioPlayer(FILES[name]);
          players.set(name, player);
          player.play();
        })
        .catch(() => undefined);
    },
    speak: (clips, waits = "now", told) => {
      const byFile = new Map<ClipFile, Clip>();
      for (const clip of [clips].flat()) {
        const file = fileOf(clip, VOICE_CLIPS);
        if (file === undefined) told?.(clip, false);
        else byFile.set(file, clip);
      }
      if (byFile.size === 0) return;
      coming += 1;
      void ready
        .finally(() => {
          coming -= 1;
        })
        .then((loaded) => {
          audio = loaded;
          queue.speak([...byFile.keys()], waits, (file, heard) => {
            const clip = byFile.get(file);
            if (clip !== undefined) told?.(clip, heard);
          });
        })
        .catch(() => undefined);
    },
    hush: () => {
      queue.hush();
    },
    speaking: () => coming > 0 || queue.busy,
  };
}

export const soundNative: SoundNative | null = phonePlayer();
