// Optional analysis of a user-provided file. No audio is generated or played.
export async function inspectAudio(file) {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context || file.size > 30 * 1024 * 1024) return {};
  let context;
  try {
    context = new Context();
    const buffer = await context.decodeAudioData(await file.arrayBuffer());
    const data = buffer.getChannelData(0), bins = 96;
    const peaks = Array.from({ length: bins }, (_, i) => {
      const start = Math.floor(i * data.length / bins), end = Math.floor((i + 1) * data.length / bins);
      let peak = 0;
      for (let n = start; n < end; n += 16) peak = Math.max(peak, Math.abs(data[n]));
      return Math.round(peak * 1000) / 1000;
    });
    return { peaks, duration: buffer.duration };
  } catch { return {}; }
  finally { if (context) await context.close().catch(() => {}); }
}
