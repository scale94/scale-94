// perfumeSeedHue.js — the per-domain number the PERFUME CARD seeds its notes from.
//
// These are the hand-set hues the collider used before the hue wheel
// (domainHues.generated.js). The card builder does arithmetic on them (the
// secondary family bands, the deterministic note picker, the interference
// pick, the card id) and the Tesseract accord hash includes them, so they are
// part of every pair's scent identity, not a colour. Recolouring the chamber
// must not change what a pair smells of: DO NOT retune or regenerate this
// table. It is frozen on purpose, duplicates and all.
export const PERFUME_SEED_HUE = Object.freeze([
  280, // 0
  190, // 1
  30, // 2
  0, // 3
  120, // 4
  220, // 5
  45, // 6
  340, // 7
  170, // 8
  90, // 9
  260, // 10
  310, // 11
  15, // 12
  200, // 13
  140, // 14
  80, // 15
  55, // 16
  150, // 17
  210, // 18
  0, // 19
  230, // 20
  100, // 21
  50, // 22
  185, // 23
  295, // 24
  60, // 25
  330, // 26
  15, // 27
  25, // 28
  110, // 29
  240, // 30
  270, // 31
  275, // 32
  285, // 33
  300, // 34
  265, // 35
  180, // 36
  195, // 37
  175, // 38
  5, // 39
  35, // 40
  125, // 41
  160, // 42
  145, // 43
  115, // 44
  155, // 45
  335, // 46
  320, // 47
  290, // 48
  305, // 49
  315, // 50
  270, // 51
  40, // 52
  50, // 53
  200, // 54
  75, // 55
  350, // 56
  10, // 57
  0, // 58
  30, // 59
  340, // 60
  45, // 61
  55, // 62
  310, // 63
  200, // 64
  270, // 65
  350, // 66
  170, // 67
  15, // 68
  280, // 69
  45, // 70
  210, // 71
  30, // 72
  120, // 73
  220, // 74
  0, // 75
  25, // 76
  40, // 77
  180, // 78
  225, // 79
  270, // 80
]);
