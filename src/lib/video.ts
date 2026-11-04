import "server-only";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";

const CONVERT_TIMEOUT_MS = 4 * 60_000;

// Перекодирует видео (webm из видеостудии) в MP4 H.264 + AAC — его принимают все соцсети.
export async function toMp4(input: Blob): Promise<Blob> {
  if (!ffmpegPath) throw new Error("ffmpeg не найден");
  const id = randomUUID();
  const src = join(tmpdir(), `tirazh-${id}.webm`);
  const out = join(tmpdir(), `tirazh-${id}.mp4`);
  try {
    await writeFile(src, Buffer.from(await input.arrayBuffer()));
    await run(ffmpegPath, [
      "-y", "-i", src,
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
      // Ширина и высота у H.264 должны быть чётными.
      "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
      "-c:a", "aac", "-b:a", "128k",
      "-movflags", "+faststart",
      out,
    ]);
    return new Blob([new Uint8Array(await readFile(out))], { type: "video/mp4" });
  } finally {
    await Promise.all([rm(src, { force: true }), rm(out, { force: true })]);
  }
}

function run(cmd: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-2000)));
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("перекодировка видео заняла слишком много времени"));
    }, CONVERT_TIMEOUT_MS);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg завершился с кодом ${code}: ${stderr.trim().split("\n").pop()}`));
    });
  });
}
