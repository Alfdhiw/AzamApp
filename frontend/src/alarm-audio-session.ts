import { discardCustomAlarmAudioDraft } from './custom-alarm-audio';
import { stopDzikir } from './dzikir-audio';

/** Form-owned tasks only. Expo owns and releases the player/recorder. */
export function createAlarmAudioSession() {
  let active = true;
  let preview = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const drafts = new Set<string>();
  const saved = new Set<string>();
  const writes = new Set<Promise<unknown>>();
  return {
    open() { active = true; },
    get active() { return active; },
    get previewVersion() { return preview; },
    get recordingBusy() { return writes.size > 0; },
    nextPreview() { return ++preview; },
    isCurrent(id: number) { return active && preview === id; },
    trackDraft(uri: string | null) { if (uri && !saved.has(uri)) drafts.add(uri); },
    keepSavedUri(uri: string) { saved.add(uri); drafts.delete(uri); },
    clearTimer() { if (timer) clearTimeout(timer); timer = null; },
    setTimer(callback: () => void) {
      this.clearTimer();
      timer = setTimeout(() => { timer = null; if (active) callback(); }, 30_000);
    },
    async run<T>(task: () => Promise<T>): Promise<T> {
      const promise = Promise.resolve().then(task);
      writes.add(promise);
      try { return await promise; }
      finally { writes.delete(promise); }
    },
    async discardDrafts() {
      // Do not delete a file while prepare/stop/copy is still using it.
      await Promise.allSettled([...writes]);
      await Promise.all([...drafts].map(uri => discardCustomAlarmAudioDraft(uri)));
      drafts.clear();
    },
    close() {
      active = false;
      preview++;
      this.clearTimer();
      // No native shared-object reads/calls here, even when it is already released.
      void stopDzikir().catch(() => {});
      void this.discardDrafts().catch(() => {});
    },
  };
}
