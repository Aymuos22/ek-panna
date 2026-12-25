export const canRecord = () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

/** The microphone, or why we can't have it, in words for the visitor. */
export async function openMic(): Promise<MediaStream | string> {
  try { return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) {
    switch ((e as DOMException).name) {
      case "NotAllowedError": return "Your browser is blocking the microphone. Allow it for this site and try again.";
      case "NotFoundError": return "We couldn't find a microphone.";
      case "NotReadableError": return "Another app is using the microphone. Close it and try again.";
      default: return "We couldn't use the microphone.";
    }
  }
}
export const closeMic = (mic: MediaStream) => { for (const t of mic.getTracks()) t.stop(); };
