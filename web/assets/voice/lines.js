// The voices (SlopVox presets) and every line as hand-written phonemes.
// Phoneme format: gen/voice/slopvox.js (ARPAbet, stress digits, ^ shouts, _ and , pause).
//
// The Dungeon narrates: deep, smug, a little tired, an old mentor who has seen a thousand
// heroes come and go. It never explains what it really is.

export const VOICES = {
  // The Dungeon: low, slow, an octave-down double underneath, a stone hall.
  dungeon: {
    pitch: 78, rate: 0.78, shift: 0.88, robot: 0.06, excite: 0.55, fall: 0.25, tilt: 0.3, presence: 0.45, seed: 3,
    layers: [{ pitch: 1, gain: 1 }, { pitch: 0.5, gain: 0.45 }],
    drive: 0.2, fxMix: 0.3, reverb: { seconds: 2.4, decay: 2.6, wet: 0.2 },
  },
  // A hero, indignant: higher, quicker, small and close.
  hero: {
    pitch: 170, rate: 1.15, shift: 1.12, robot: 0.05, excite: 1.3, fall: 0.1, tilt: 0.25, presence: 0.7, seed: 5,
    layers: [{ pitch: 1, gain: 1 }],
    fxMix: 0, reverb: { seconds: 0.8, decay: 4, wet: 0.08 },
  },
};

// id -> { text, ph, voice? (default "dungeon") }
export const LINES = {
  welcome: { text: "I am the Dungeon. Let's get to work.", ph: "AY1 AE1 M DH AH0 D AH1 N JH AH0 N , L EH1 T S G EH1 T T UW0 W ER1 K" },
  firstDig: { text: "Ah. Digging. Finally.", ph: "AA1 , D IH1 G IH0 NG , F AY1 N AH0 L IY0" },

  vein1: { text: "Gold. They can smell it, you know.", ph: "G OW1 L D , DH EY1 K AE1 N S M EH1 L IH0 T _ Y UW1 N OW1" },
  vein2: { text: "Ah. Bait.", ph: "AA1 , B EY1 T" },

  // Relics: uneasy, evasive. Never explain them.
  artifact1: { text: "Hm. Put that back. No. Keep it. Whatever.", ph: "HH M , P UH1 T DH AE1 T B AE1 K , N OW1 _ K IY1 P IH0 T , W AH0 T EH1 V ER0" },
  artifact2: { text: "That is... old. Never mind.", ph: "DH AE1 T IH1 Z , OW1 L D , N EH1 V ER0 M AY1 N D" },
  artifact3: { text: "We don't talk about that one.", ph: "W IY1 D OW1 N T T AO1 K AH0 B AW1 T DH AE1 T W AH1 N" },

  arrive1: { text: "Ah. Fresh customers.", ph: "AA1 , F R EH1 SH K AH1 S T AH0 M ER0 Z" },
  arrive2: { text: "Another hero. Wonderful.", ph: "AH0 N AH1 DH ER0 HH IH1 R OW0 , W AH1 N D ER0 F AH0 L" },
  arrive3: { text: "Welcome, welcome. Mind the spikes.", ph: "W EH1 L K AH0 M _ W EH1 L K AH0 M , M AY1 N D DH AH0 S P AY1 K S" },

  complete1: { text: "Good effort. Delicious.", ph: "G UH1 D EH1 F ER0 T , D IH0 L IH1 SH AH0 S" },
  complete2: { text: "Yes. Sweat for me.", ph: "Y EH1 S , S W EH1 T F AO1 R M IY1" },
  complete3: { text: "Mm. Experience.", ph: "M M , IH0 K S P IH1 R IY0 AH0 N S" },

  flee1: { text: "Run along. Come back stronger.", ph: "R AH1 N AH0 L AO1 NG , K AH1 M B AE1 K S T R AO1 NG G ER0" },
  flee2: { text: "They always come back.", ph: "DH EY1 AO1 L W EY2 Z K AH1 M B AE1 K" },

  death1: { text: "Oops. Too much.", ph: "UW1 P S , T UW1 M AH1 CH" },
  death2: { text: "That one was not supposed to break.", ph: "DH AE1 T W AH1 N W AA1 Z N AA1 T S AH0 P OW1 Z D T UW0 B R EY1 K" },
  death3: { text: "The surface will talk about this.", ph: "DH AH0 S ER1 F AH0 S W IH1 L T AO1 K AH0 B AW1 T DH IH1 S" },

  resurrect1: { text: "Back you come. You owe me.", ph: "B AE1 K Y UW1 K AH1 M , Y UW1 OW1 M IY1" },
  resurrect2: { text: "Not finished with you yet.", ph: "N AA1 T F IH1 N IH0 SH T W IH1 DH Y UW1 Y EH1 T" },
  gone1: { text: "Gone. Such a waste of potential.", ph: "G AO1 N , S AH1 CH AH0 W EY1 S T AH1 V P AH0 T EH1 N SH AH0 L" },

  levelup1: { text: "Look at them grow.", ph: "L UH1 K AE1 T DH EH1 M G R OW1" },
  levelup2: { text: "Level up. I taught them that.", ph: "L EH1 V AH0 L AH1 P , AY1 T AO1 T DH EH1 M DH AE1 T" },

  loot1: { text: "Take it. There's more where that came from.", ph: "T EY1 K IH0 T , DH EH1 R Z M AO1 R W EH1 R DH AE1 T K EY1 M F R AH1 M" },
  loot2: { text: "Shiny. They love shiny.", ph: "SH AY1 N IY0 , DH EY1 L AH1 V SH AY1 N IY0" },

  leave1: { text: "Come again. Tell your friends.", ph: "K AH1 M AH0 G EH1 N , T EH1 L Y AO1 R F R EH1 N D Z" },

  error1: { text: "No.", ph: "N OW1" },
  error2: { text: "I think not.", ph: "AY1 TH IH1 NG K N AA1 T" },
  broke: { text: "We can't afford that.", ph: "W IY1 K AE1 N T AH0 F AO1 R D DH AE1 T" },

  dropTeach: { text: "There. Learn something.", ph: "DH EH1 R , L ER1 N S AH1 M TH IH0 NG" },

  heroHey: { text: "Hey!", ph: "HH ^EY1", voice: "hero" },
  heroRude: { text: "Rude.", ph: "R UW1 D", voice: "hero" },
  heroOw: { text: "Ow!", ph: "^AW1 W", voice: "hero" },
};
