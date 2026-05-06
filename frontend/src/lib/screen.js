// Capture single screen frame using getDisplayMedia. Returns base64 PNG (no data URL prefix).
export async function captureScreenshot() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    throw new Error("Screen capture not supported in this browser");
  }
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: "monitor", frameRate: 1 },
    audio: false,
  });
  const track = stream.getVideoTracks()[0];
  const video = document.createElement("video");
  video.srcObject = stream;
  await video.play();
  // Wait one frame
  await new Promise((r) => setTimeout(r, 250));
  const canvas = document.createElement("canvas");
  const w = video.videoWidth || 1280;
  const h = video.videoHeight || 720;
  // Cap dimensions
  const maxW = 1600;
  const ratio = Math.min(1, maxW / w);
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  // Stop stream
  track.stop();
  stream.getTracks().forEach(t => t.stop());
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  const base64 = dataUrl.split(",")[1];
  return { dataUrl, base64 };
}
