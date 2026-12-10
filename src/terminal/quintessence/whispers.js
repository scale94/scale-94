// src/terminal/quintessence/whispers.js — which house each piece lives in (spec §5.8).
// Pure data, no React: the house tables and the riddle pool. The whisper
// picker lives in observerStore (it reads the session trail).

// Piece id → the INTERNAL tab id that houses it ('manifesto' is /ACCRETION).
export const PIECE_TAB = {
  'mercury.flick': 'mercury', 'bsky.trend': 'bsky', 'accretion.collide': 'manifesto',
  'lunar.phase': 'lunar', 'scent.collide': 'scaling', 'chaos.pick': 'art',
  'sol.release': 'sol', 'crypto.seal': 'cryptography', 'ledger.write': 'ledger',
  'transmission.mark': 'transmission', 'ecocide.growth': 'ecocide',
  'surveillance.privacy': 'surveillance', 'kernel.run': 'kernel', 'altar.ignite': 'mercury',
};

// The inverse: tab → every piece it houses, in PIECE_TAB order.
export const TAB_PIECES = Object.entries(PIECE_TAB).reduce((acc, [piece, tab]) => {
  (acc[tab] ||= []).push(piece);
  return acc;
}, {});

// The riddle pool (spec Appendix A, verbatim; the author tunes it). Each piece's
// lines in order; a whisper id is `${piece}:${index}`. Voice: lower-case, `·`
// separators, no verbs aimed at UI. Idle whispers reuse the target's lines.
export const RIDDLES = {
  'mercury.flick': [
    'give it a spin · the crust caves in',
    'a twist of the wrist melts stone into mist',
    'quick hands make quicksilver',
  ],
  'bsky.trend': [
    "the sky won't stop saying one word · catch it",
    'pin a rumour to the wind',
    'the crowd hums a name',
  ],
  'accretion.collide': [
    'two minds fall faster together',
    'two minds collide · follow their stride',
    'thought gathers mass in collision',
  ],
  'lunar.phase': [
    'the moon wears a perfume per phase',
    'mark the moon to bend the loom',
    'dryness is a calendar · choose a light to ignite your night',
  ],
  'scent.collide': [
    'let scent be your accent',
    'two notes · one collision · a new accord, can you afford?',
    'the nose knows what the mind collides',
  ],
  'chaos.pick': [
    'the sphere speaks louder in pairs',
    'order is a rumour · fork it',
    'pick two and the chaos orders you',
  ],
  'sol.release': [
    'the sun fuses your confusion',
    'snap the star · something leaves for you',
    'light takes eight minutes to forgive',
  ],
  'crypto.seal': [
    'a secret kept is a secret sealed',
    'a small lock outlives the locksmith',
    "hide it in noise · the lattice won't tell",
  ],
  'ledger.write': [
    'the tide signs whatever you confess',
    'water keeps the books',
    'write it down and the sea will witness',
  ],
  'transmission.mark': [
    'some signals ask to be kept',
    'not every packet is lost · mark one',
    'the dead letter wants a reader',
  ],
  'ecocide.growth': [
    'the green line climbs · the green dies',
    'every notch up is a river down',
    'the soil remembers every loan',
  ],
  'surveillance.privacy': [
    'someone reads over your shoulder · read back',
    'privacy is a drawer · it opens both ways',
    'the watcher has a watchdog',
  ],
  'kernel.run': [
    'the cursor blinks · the pupil shrinks',
    'nothing executes until you do',
    'an idle kernel is a loaded silence',
  ],
  'altar.ignite': [
    'four bones aligned · the altar is listening',
    'four is a body · five is a soul',
    'the fifth element waits beneath the mercury',
  ],
};
