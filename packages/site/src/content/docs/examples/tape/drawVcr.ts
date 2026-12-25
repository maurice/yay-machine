import type { TapeState } from "@yay-machine/example-machines";
import { frameCount } from "./deck";
import seaside from "./seaside.webp";
import vcr from "./vcr.png";

const load = async (src: string) => {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
};

export const loadArtwork = () =>
  Promise.all([load(vcr.src), load(seaside.src)]);

const modes = {
  stopped: { label: "STOP", icon: "#", key: 3 },
  playing: { label: "PLAY", icon: ">", key: 1 },
  paused: { label: "PAUSE", icon: "|", key: 2 },
};

export const drawVcr = (
  canvas: HTMLCanvasElement,
  [deck, film]: Awaited<ReturnType<typeof loadArtwork>>,
  state: TapeState,
  frame: number,
  headEngaged: boolean,
) => {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("The tape demo requires a 2D canvas");
  }
  ctx.imageSmoothingEnabled = false;

  // Each film cell holds a 192x144 picture with its two 22x22 reels underneath.
  const cell = Math.min(frame, frameCount - 1);
  const x = (cell % 10) * 192;
  const y = Math.floor(cell / 10) * 166;
  const wide = state.aspectRatio === "16x9";
  ctx.fillStyle = headEngaged ? "#151526" : "#2842b7";
  ctx.fillRect(34, 19, 192, 144);
  if (headEngaged) {
    const top = wide ? 37 : 19;
    ctx.drawImage(film, x, y, 192, 144, 34, top, 192, wide ? 108 : 144);
    if (state.name === "scrubbing") {
      // Shift two strips of the picture like VHS tracking noise.
      for (const offset of [0, 48]) {
        const row = top + 4 + ((frame * 7 + offset) % 96);
        ctx.drawImage(canvas, 34, row, 184, 4, 42, row, 184, 4);
        ctx.fillStyle = "#ffffff88";
        ctx.fillRect(34, row, 192, 1);
      }
    }
  }
  ctx.drawImage(deck, 0, 0, 284, 268, 0, 0, 284, 268);
  ctx.drawImage(film, x, y + 144, 22, 22, 23, 193, 22, 22);
  ctx.drawImage(film, x + 22, y + 144, 22, 22, 123, 193, 22, 22);

  // The rows below the console are the 5x6 pixel font in each display colour.
  const text = (
    s: string,
    left: number,
    top: number,
    row: number,
    scale = 2,
  ) => {
    let cursor = left;
    for (const char of s) {
      const index = "0123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ > <#|".indexOf(char);
      ctx.drawImage(
        deck,
        index * 5,
        268 + row * 6,
        5,
        6,
        cursor,
        top,
        5 * scale,
        6 * scale,
      );
      cursor += (char === ":" || char === " " ? 3 : 5) * scale;
    }
  };

  const { label, icon, key } =
    state.name === "scrubbing"
      ? {
          label: `${state.speed > 0 ? "FF" : "REW"} ${Math.abs(state.speed)}X`,
          icon: state.speed > 0 ? ">>" : "<<",
          key: state.speed > 0 ? 4 : 0,
        }
      : modes[state.name];
  const caption = (s: string, left: number, top: number) => {
    text(s, left + 2, top + 2, 1);
    text(s, left, top, 0);
  };
  caption(`${label} ${icon}`, 46, 30);
  if (frame === frameCount) {
    caption("END OF TAPE", 79, 80);
    caption("<< REW", 102, 100);
  }
  text(wide ? "16:9" : "4:3", wide ? 238 : 240, 125, 3, 1);
  // Unlike ">", "<" has two blank columns on the left (4 pixels at 2x).
  const scrubLeft = icon === "<<" ? 155 : 159;
  text(icon, icon.length === 1 ? 166 : scrubLeft, 195, 2);
  const seconds = String(Math.abs(state.position)).padStart(2, "0");
  if (state.position < 0) {
    ctx.fillStyle = "#7dffad";
    ctx.fillRect(180, 201, 6, 2);
    text(`00:${seconds}`, 195, 196, 2);
  } else {
    text(`0:00:${seconds}`, 179, 196, 2);
  }
  const progress = Math.round((frame / frameCount) * 93);
  ctx.fillStyle = "#275652";
  ctx.fillRect(166, 211, 94, 2);
  ctx.fillStyle = "#7dffad";
  ctx.fillRect(166, 211, progress, 2);
  ctx.fillRect(165 + progress, 210, 3, 4);
  ctx.fillStyle = state.name === "stopped" ? "#ff9364" : "#56f1ab";
  ctx.fillRect(20 + key * 50, 247, 43, 2);
};
