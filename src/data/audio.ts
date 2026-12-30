export type SoundEffectId =
  | 'ui_click'
  | 'select'
  | 'order_move'
  | 'order_attack'
  | 'build_place'
  | 'build_complete'
  | 'train_complete'
  | 'error'
  | 'melee_hit'
  | 'arrow_shot'
  | 'under_attack'
  | 'age_up'
  | 'victory'
  | 'defeat';

export const AUDIO_CONFIG = {
  /** Default master volume [0..1]. */
  defaultVolume: 0.55,
  /** Persistence keys in localStorage. */
  volumeStorageKey: 'realm_of_ages_volume',
  mutedStorageKey: 'realm_of_ages_muted',
  /** Maximum active concurrent voices to keep audio crisp during 200-unit battles. */
  maxConcurrentVoices: 14,
  /** Minimum cooldown in milliseconds per sound type to prevent harsh audio stacking. */
  cooldownMs: {
    ui_click: 45,
    select: 60,
    order_move: 90,
    order_attack: 95,
    build_place: 110,
    build_complete: 220,
    train_complete: 250,
    error: 220,
    melee_hit: 95,
    arrow_shot: 85,
    under_attack: 4200,
    age_up: 1000,
    victory: 1500,
    defeat: 1500,
  } as Record<SoundEffectId, number>,
} as const;
