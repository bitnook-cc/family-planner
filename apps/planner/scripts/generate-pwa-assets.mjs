import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(projectRoot, "public", "homebase-mark.svg");

await Promise.all([
  ["homebase-192.png", 192],
  ["homebase-512.png", 512],
  ["apple-touch-icon.png", 180],
].map(([filename, size]) => sharp(source)
  .resize(Number(size), Number(size))
  .png()
  .toFile(path.join(projectRoot, "public", String(filename)))));

console.log("Generated Homebase PWA icons.");
