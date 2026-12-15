type Claim = 'playback' | 'play-and-record';

/** Safari's Audio Session API (iOS 17+); undefined elsewhere. */
function session(): { type: string } | undefined {
  return typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
}

/**
 * Tells iOS how the page uses sound. Without "playback" the ring/silent switch mutes Web Audio.
 * A running recording ("play-and-record") is never downgraded: that would cut off the microphone.
 */
export function claimAudioSession(type: Claim) {
  const s = session();
  if (s && !(type === 'playback' && s.type === 'play-and-record')) s.type = type;
}

/** Gives the session back if it is still the one claimed as `type`. */
export function releaseAudioSession(type: Claim) {
  const s = session();
  if (s?.type === type) s.type = 'auto';
}
