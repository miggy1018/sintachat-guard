// The word list, in three tiers, copied as written from "SintaChat Profanity Filter Tiers".
// Spellings given with symbols (T@nga, tang1na, d3d3) are covered by the filter's look-alike
// swap, so every entry also catches the same substitutions. Matching is case-blind.

export const LOW: readonly string[] = [
  // "shit", "shet", "bano", "nyeta" is left off on purpose (aky 2026-10-05)
  "bullshit", "horseshit",
  "inshit", "vulshit", "dipshit", "damnit", "god damn",
  "god dammit", "goddammit", "christ on bike", "christ on a cracker", "piss", "bollocks", "bugger", "frigger",
  "arsehead", "dumbass", "dumb ass", "jack-ass", "gyatt", "boboka", "boboamp",
  "bonak", "butaw", "T@nga", "punyemas",
  "naglo-lo na", "walwal",
];

export const MEDIUM: readonly string[] = [
  // "fuck" is left off on purpose (aky 2026-10-05)
  "foccing", "goodfuckingshit", "pakeningshit", "fakyou",
  "ekup", "mother fucker", "mother-fucker", "motherfucker", "father-fucker", "fatherfucker",
  "brotherfucker", "asshole", "bastard", "bitch", "vitch", "son of a whore", "son a bitch", "dick",
  "dick-head", "dickhead", "prick", "wanker",
  "tang1nang", "futanginamo",
  "onanay",
  "gagoamp", "mangkanor",
];

export const HIGH: readonly string[] = [
  // "sex" is left off on purpose (aky, 2026-10-01): too many ordinary questions use it.
  // gae, vakla is left on purpose (aky 2026-10-05)
  "nigger", "nigga", "niger", "nigra", "kike",
  "seggs", "zex", "zeggs", "cock", "cocksucker", "cunt", "twat", "pussy",
  "jizz", "milf", "slut", "pigfucker", "sisterfuck", "sisterfucker", "sibling fucker", "kantot",
  "k@ntot", "kantutan", "kantotan", "cantotan", "jakol", "jakolero", "jabol", "jabolero",
  "kipay", "puke", "pepe", "tite", "dede", "d3d3", "laspag", "laspagin",
  "fubu", "lf fubu", // aky, 2026-10-05
  // aky, 2026-10-13. Every capitalisation (fBu, FwB...) is covered: matching is case-blind.
  "fbu", "fwb",
  // aky, 2026-10-15: content-selling offers and "horny" with its short spellings. Leet (h0rny) and
  // stretched letters (hornyyy) are already covered by normalize() and tokenPattern().
  "selling my contents", "selling my content", "selling contents", "selling content",
  "sell my contents", "sell my content", "sellin my contents", "sellin my content",
  "horny", "horni", "hornie", "hrny", "hrni",
];

