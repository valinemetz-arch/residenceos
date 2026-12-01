// pdfjs-dist's default build assumes a browser Worker and, when it can't
// spawn one in a Node serverless function, falls back to a "fake worker"
// that tries to require pdf.worker.mjs as a module - a file Vercel's build
// doesn't bundle, causing a crash. The "legacy" Node build runs PDF parsing
// entirely on the main thread instead, so no worker file is ever needed.
// (Same import used by the existing text-extraction routes.)
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { createCanvas, Canvas, SKRSContext2D, DOMMatrix, Path2D } from "@napi-rs/canvas";

// pdfjs-dist's page.render() needs DOMMatrix/Path2D, which only exist in a
// browser. Node has neither, so pdfjs falls back to a no-op polyfill and
// warns "rendering may be broken" - @napi-rs/canvas ships real
// implementations of both, so wire them up globally before rendering.
if (!(globalThis as Record<string, unknown>).DOMMatrix) {
  (globalThis as Record<string, unknown>).DOMMatrix = DOMMatrix;
}
if (!(globalThis as Record<string, unknown>).Path2D) {
  (globalThis as Record<string, unknown>).Path2D = Path2D;
}

export interface RenderedPage {
  pageNumber: number;
  pngBuffer: Buffer;
  width: number;
  height: number;
}

// pdfjs needs its own canvas factory for auxiliary canvases it creates
// internally (e.g. compositing an embedded raster image XObject on a page -
// common for scanned/photographed plan sheets). Its built-in NodeCanvasFactory
// expects the classic `canvas` package to be globally registered; this
// implements the same { create, reset, destroy } contract with @napi-rs/canvas
// instead, matching pdfjs's BaseCanvasFactory shape.
interface PdfjsCanvasAndContext {
  canvas: Canvas | null;
  context: SKRSContext2D | null;
}

const napiCanvasFactory = {
  create(width: number, height: number): PdfjsCanvasAndContext {
    const canvas = createCanvas(width, height);
    return { canvas, context: canvas.getContext("2d") };
  },
  reset(canvasAndContext: PdfjsCanvasAndContext, width: number, height: number) {
    if (!canvasAndContext.canvas) throw new Error("Canvas is not specified");
    canvasAndContext.canvas.width = width;
    canvasAndContext.canvas.height = height;
  },
  destroy(canvasAndContext: PdfjsCanvasAndContext) {
    if (!canvasAndContext.canvas) throw new Error("Canvas is not specified");
    canvasAndContext.canvas.width = 0;
    canvasAndContext.canvas.height = 0;
    canvasAndContext.canvas = null;
    canvasAndContext.context = null;
  },
};

// Renders every page of a PDF to a PNG image, for feeding to a vision model
// (pdfjs's text-layer extraction alone is blind to anything conveyed
// graphically - wall layout, door/window symbols, room shapes).
//
// Large-format architectural sheets (ARCH D/E, 24x36" or bigger) can be
// 2500-3000pt on the long side. At a flat scale=2 that's a 5000-6000px
// canvas per page - for a 40+ page full submittal set, rendering those
// synchronously in one serverless invocation risks exceeding both the
// function's memory limit and (with no page-count cap) its time limit.
// maxDimension caps the rendered resolution for oversized sheets; it's
// still comfortably enough detail for AI takeoff extraction to read
// dimensions and notes, while keeping per-page memory/CPU bounded
// regardless of the source sheet size.
export async function renderPdfToPngPages(
  pdfBuffer: Buffer,
  scale = 2,
  maxDimension = 3000
): Promise<RenderedPage[]> {
  return (await renderPdfPageRange(pdfBuffer, 1, Infinity, scale, maxDimension)).pages;
}

// Renders pages fromPage..toPage (1-based, inclusive, clamped to the PDF's
// page count). Lets a large plan set be rendered a few sheets per request
// (see /api/plan-sets/[id]/render) instead of all at once.
export async function renderPdfPageRange(
  pdfBuffer: Buffer,
  fromPage: number,
  toPage: number,
  scale = 2,
  maxDimension = 3000
): Promise<{ numPages: number; pages: RenderedPage[] }> {
  // pdfjs-dist rejects Node's Buffer even though it's a Uint8Array subclass;
  // convert explicitly to a plain Uint8Array.
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(pdfBuffer),
    canvasFactory: napiCanvasFactory,
  }).promise;

  const pages: RenderedPage[] = [];
  const last = Math.min(toPage, pdf.numPages);

  for (let pageNumber = Math.max(1, fromPage); pageNumber <= last; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const longSide = Math.max(baseViewport.width, baseViewport.height);
    const effectiveScale = longSide * scale > maxDimension ? maxDimension / longSide : scale;
    const viewport = page.getViewport({ scale: effectiveScale });

    const width = Math.ceil(viewport.width);
    const height = Math.ceil(viewport.height);
    const canvas = createCanvas(width, height);
    const context = canvas.getContext("2d");

    // @ts-expect-error - pdfjs's RenderParameters type expects a browser
    // CanvasRenderingContext2D; @napi-rs/canvas's implementation is
    // functionally compatible for the drawing calls pdfjs makes.
    await page.render({ canvasContext: context, viewport }).promise;

    pages.push({
      pageNumber,
      pngBuffer: canvas.toBuffer("image/png"),
      width,
      height,
    });
    page.cleanup();
  }

  const numPages = pdf.numPages;
  await pdf.destroy();
  return { numPages, pages };
}
