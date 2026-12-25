import { mkdirSync, copyFileSync, readdirSync } from "node:fs";
const path = "public/ocr/";
mkdirSync(path, { recursive: true });
copyFileSync("node_modules/tesseract.js/dist/worker.min.js", path + "worker.min.js");
for (const file of readdirSync("node_modules/tesseract.js-core").filter((f) =>
  f.endsWith("-lstm.wasm.js"),
))
  copyFileSync("node_modules/tesseract.js-core/" + file, path + file);
for (const lang of ["fra", "eng", "ara"]) {
  const name = lang + ".traineddata.gz";
  copyFileSync("node_modules/@tesseract.js-data/" + lang + "/4.0.0_best_int/" + name, path + name);
}
