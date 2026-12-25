import { useState, useRef, useEffect } from "react";
import { Camera, Images, RotateCw, Trash2 } from "lucide-react";
import { Button, Select, Bar } from "./shared";
import type { Worker } from "tesseract.js";

type Photo = {
  id: string;
  src: string;
  ratio: number;
  rotation: number;
  top: number;
  right: number;
  bottom: number;
  left: number;
};
function load(url: string) {
  const img = new Image();
  img.src = url;
  return img.decode().then(() => img);
}
function canvas(w: number, h: number) {
  const surface = document.createElement("canvas");
  surface.width = Math.max(1, Math.round(w));
  surface.height = Math.max(1, Math.round(h));
  const ctx = surface.getContext("2d");
  if (!ctx) throw Error("Image too large");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, surface.width, surface.height);
  return ctx;
}
async function thumbnail(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = await load(url);
    const ratio = Math.min(1, 320 / Math.max(img.width, img.height));
    const ctx = canvas(img.width * ratio, img.height * ratio);
    ctx.drawImage(img, 0, 0, ctx.canvas.width, ctx.canvas.height);
    return { src: ctx.canvas.toDataURL("image/jpeg", 0.85), ratio: img.width / img.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function prepare(page: Photo, file: File) {
  const src = URL.createObjectURL(file);
  try {
    const image = await load(src);
    const swap = page.rotation % 180 !== 0;
    const w = swap ? image.height : image.width,
      h = swap ? image.width : image.height;
    const width = (w * (100 - page.left - page.right)) / 100,
      height = (h * (100 - page.bottom - page.top)) / 100;
    const scale = Math.min(1650 / width, 3500 / height, 2);
    const c = canvas(width * scale, height * scale);
    c.scale(scale, scale);
    c.translate(w * (0.5 - page.left / 100), h * (0.5 - page.top / 100));
    c.rotate((page.rotation * Math.PI) / 180);
    c.drawImage(image, -image.width / 2, -image.height / 2);
    const data = c.getImageData(0, 0, c.canvas.width, c.canvas.height);
    for (let i = 0; i < data.data.length; i += 4) {
      const gray =
        (data.data[i] * 0.3 + data.data[i + 1] * 0.59 + data.data[i + 2] * 0.11 - 125) * 1.32 + 125;
      data.data[i] = data.data[i + 1] = data.data[i + 2] = gray;
    }
    c.putImageData(data, 0, 0);
    return c.canvas;
  } finally {
    URL.revokeObjectURL(src);
  }
}
export function Capture({
  onResult,
}: {
  onResult: (pages: { text: string; confidence: number }[]) => void;
}) {
  const [pages, set] = useState<Photo[]>([]),
    files = useRef(new Map<string, File>()),
    [status, message] = useState(""),
    [progress, update] = useState(0),
    [language, lang] = useState("fra"),
    [reading, start] = useState(false);
  const worker = useRef<Worker | null>(null),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      void worker.current?.terminate();
    };
  }, []);
  async function add(list: File[]) {
    message("");
    for (const file of list) {
      if (files.current.size >= 10) {
        message("Scan up to 10 photos at a time.");
        break;
      }
      try {
        const { src, ratio } = await thumbnail(file),
          id = crypto.randomUUID();
        files.current.set(id, file);
        set((p) => [...p, { id, src, ratio, rotation: 0, top: 0, right: 0, bottom: 0, left: 0 }]);
      } catch {
        message("Cannot open this photo. Try a JPEG or PNG, or enter the lines manually.");
      }
    }
  }
  function patch(id: string, values: Partial<Photo>) {
    set((p) => p.map((v) => (v.id === id ? { ...v, ...values } : v)));
  }
  async function recognize() {
    start(true);
    update(0);
    message("Loading language data…");
    let n = 0;
    try {
      const { createWorker, PSM } = await import("tesseract.js");
      const base = location.origin + "/ocr";
      const engine = await createWorker(language, 1, {
        workerPath: base + "/worker.min.js",
        corePath: base,
        langPath: base,
        workerBlobURL: false,
        logger: (e) => {
          if (e.status === "recognizing text") update((n + e.progress) / pages.length);
        },
        errorHandler: () => message("Recognition failed. Try another photo or manual entry."),
      });
      worker.current = engine;
      if (!alive.current) return;
      await engine.setParameters({
        tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
        preserve_interword_spaces: "1",
        user_defined_dpi: "300",
      });
      const output = [];
      for (const p of pages) {
        message("Reading photo " + (n + 1) + " of " + pages.length);
        const c = await prepare(p, files.current.get(p.id)!);
        try {
          const { data } = await engine.recognize(c, {}, { text: true, tsv: true });
          const uncertainNumber = data.tsv?.split("\n").some((row) => {
            const fields = row.split("\t");
            return fields[0] === "5" && Number(fields[10]) < 65 && /\d/.test(fields[11]);
          });
          output.push({
            text: data.text,
            confidence: uncertainNumber ? Math.min(65, data.confidence) : data.confidence,
          });
        } finally {
          c.width = 1;
          c.height = 1;
        }
        n++;
      }
      onResult(output);
      message("Scan complete. Verify quantities, prices and totals below.");
    } catch {
      message("Unable to read the receipt. Try another photo or enter the lines manually.");
    } finally {
      await worker.current?.terminate();
      worker.current = null;
      start(false);
    }
  }
  return (
    <div className="stack">
      <p>
        Images and OCR text stay on this device until you close the scanner. Use non-overlapping
        photos in order.
      </p>
      <div className="pair">
        {["Take photo", "Upload images"].map((v, i) => (
          <label className="capture-btn" key={v}>
            {i ? <Images /> : <Camera />}
            {v}
            <input
              aria-label={v}
              disabled={reading}
              type="file"
              accept="image/*"
              capture={i ? undefined : "environment"}
              multiple={!!i}
              onChange={(e) => {
                void add(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
          </label>
        ))}
      </div>
      {pages.length > 0 && (
        <>
          <div className="photos">
            {pages.map((p, i) => (
              <div key={p.id}>
                <div
                  className="scan-frame"
                  style={{ aspectRatio: p.rotation % 180 ? 1 / p.ratio : p.ratio }}
                >
                  <div
                    className="scan-preview"
                    style={{
                      backgroundImage: "url(" + p.src + ")",
                      width: (p.rotation % 180 ? p.ratio : 1) * 100 + "%",
                      height: (p.rotation % 180 ? 1 / p.ratio : 1) * 100 + "%",
                      transform: "translate(-50%,-50%) rotate(" + p.rotation + "deg)",
                    }}
                  />
                  <div
                    className="crop-window"
                    style={{
                      inset: [p.top, p.right, p.bottom, p.left].map((v) => v + "%").join(" "),
                    }}
                  />
                </div>
                <div className="row">
                  <b>Photo {i + 1}</b>
                  <Button
                    aria-label="Rotate"
                    variant="ghost"
                    size="icon"
                    disabled={reading}
                    onClick={() =>
                      patch(p.id, {
                        rotation: (p.rotation + 90) % 360,
                        top: 0,
                        right: 0,
                        bottom: 0,
                        left: 0,
                      })
                    }
                  >
                    <RotateCw />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Remove photo"
                    disabled={reading}
                    onClick={() => {
                      files.current.delete(p.id);
                      set(pages.filter((x) => x !== p));
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
                <details>
                  <summary>Crop edges</summary>
                  {(["top", "right", "bottom", "left"] as const).map((edge) => (
                    <label key={edge}>
                      {edge} · {p[edge]}%
                      <input
                        type="range"
                        min="0"
                        max="48"
                        disabled={reading}
                        value={p[edge]}
                        onChange={(e) => patch(p.id, { [edge]: +e.target.value })}
                      />
                    </label>
                  ))}
                </details>
              </div>
            ))}
          </div>
          <Select title="Receipt language" value={language} onChange={(e) => lang(e.target.value)}>
            <option value="fra">French</option>
            <option value="eng">English</option>
            <option value="ara">Arabic</option>
          </Select>
          <Button disabled={reading} onClick={recognize}>
            {reading ? "Reading…" : "Read receipt"}
          </Button>
          {reading && <Bar value={progress} max={1} />}
        </>
      )}
      {status && <p role="status">{status}</p>}
    </div>
  );
}
