import { Platform } from 'react-native';
import { blocker } from './blocker';

/** Reads the selected dhikr aloud without pretending every phrase has its own recording. */
export async function speakDzikir(text: string) {
  const phrase = text.trim();
  if (!phrase) return false;
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return false;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(phrase);
    utterance.lang = 'id-ID';
    utterance.rate = 0.82;
    window.speechSynthesis.speak(utterance);
    return true;
  }
  return blocker.speakDzikir(phrase);
}

export async function stopDzikir() {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    return true;
  }
  return blocker.stopDzikir();
}

export async function getDzikirSpeechStatus() {
  if (Platform.OS === 'web') {
    const speech = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
    return { active: !!speech && (speech.speaking || speech.pending), speaking: !!speech?.speaking };
  }
  return blocker.getDzikirSpeechStatus();
}
