// The one place that knows how an emotion looks: its label in both languages, its tone
// and its icon (#238). Which emotions exist, and which need follow-up, come from the
// server with the review list, so a model with more emotions (#247) needs no redesign:
// an emotion this map does not know yet shows with the fallback below.
//
// Tones are families, not one colour per emotion: they reuse the review screens'
// status colours (reviewModerationTheme.css), which dark mode already covers.

import {
  Angry, Annoyed, CircleDashed, Frown, Meh, ShieldAlert, Smile, Sparkles,
} from 'lucide-react';

/** The tones an emotion can take; ReviewAnalysis.module.css styles each `data-tone`. */
export const EMOTION_TONES = ['danger', 'purple', 'info', 'warning', 'gold', 'success', 'neutral'];

/** «محايد»: an analysed review with no emotion above its threshold. */
export const NEUTRAL = 'neutral';

const EMOTIONS = {
  anger: { ar: 'غضب', en: 'Anger', tone: 'danger', icon: Angry },
  disgust: { ar: 'نفور', en: 'Disgust', tone: 'purple', icon: Annoyed },
  sadness: { ar: 'حزن', en: 'Sadness', tone: 'info', icon: Frown },
  fear: { ar: 'قلق', en: 'Fear', tone: 'warning', icon: ShieldAlert },
  surprise: { ar: 'مفاجأة', en: 'Surprise', tone: 'gold', icon: Sparkles },
  joy: { ar: 'سعادة', en: 'Joy', tone: 'success', icon: Smile },
  [NEUTRAL]: { ar: 'محايد', en: 'Neutral', tone: 'neutral', icon: Meh },
};

/** «sensory_pleasure» → «Sensory pleasure»: the key itself, readable, until the map learns it. */
function readableKey(key) {
  const words = String(key ?? '').replace(/[_-]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : '';
}

/** How one emotion looks: `{ key, label, tone, icon, known }`. */
export function emotionLook(key, english) {
  const known = EMOTIONS[key];
  if (!known) {
    return { key, label: readableKey(key), tone: 'neutral', icon: CircleDashed, known: false };
  }
  return { key, label: english ? known.en : known.ar, tone: known.tone, icon: known.icon, known: true };
}
