/// <reference lib="webworker" />
// Распознавание речи Whisper прямо в браузере (отдельный поток, страница не зависает).
// Модель скачивается один раз и дальше берётся из кэша браузера.

import { pipeline, type ProgressInfo } from "@huggingface/transformers";

const MODEL = "onnx-community/whisper-base";

type Transcriber = (
  audio: Float32Array,
  options: Record<string, unknown>,
) => Promise<{ text: string; chunks?: { text: string; timestamp: [number, number | null] }[] }>;

let transcriberPromise: Promise<Transcriber> | null = null;

async function hasWebGpu() {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  return !!gpu && !!(await gpu.requestAdapter().catch(() => null));
}

function getTranscriber() {
  transcriberPromise ??= (async () => {
    const webgpu = await hasWebGpu();
    const t = await pipeline("automatic-speech-recognition", MODEL, {
      device: webgpu ? "webgpu" : "wasm",
      dtype: webgpu ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8",
      progress_callback: (p: ProgressInfo) => {
        if (p.status === "progress_total") postMessage({ type: "download", progress: p.progress });
      },
    });
    return t as unknown as Transcriber;
  })();
  return transcriberPromise;
}

self.onmessage = async (e: MessageEvent<{ audio: Float32Array; language: string }>) => {
  try {
    const transcriber = await getTranscriber();
    postMessage({ type: "transcribing" });
    const out = await transcriber(e.data.audio, {
      language: e.data.language,
      task: "transcribe",
      return_timestamps: true,
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    postMessage({ type: "result", chunks: out.chunks ?? [{ text: out.text, timestamp: [0, null] }] });
  } catch (err) {
    transcriberPromise = null;
    postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
