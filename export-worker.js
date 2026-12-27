import { readExport } from "./health-export.js";
self.onmessage = async ({ data: { file, end, span } }) => {
  try {
    const days = await readExport(file, end, span, (percent) =>
      self.postMessage({ percent }),
    );
    self.postMessage({ days });
  } catch {
    self.postMessage({
      error:
        "Couldn’t read this file. Choose Apple’s original export.zip or the export.xml inside it (up to 2 GB uncompressed).",
    });
  }
};
