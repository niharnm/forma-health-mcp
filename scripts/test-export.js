import assert from "node:assert/strict";
import { BlobWriter, ZipWriter, TextReader } from "@zip.js/zip.js";
import { readExport } from "../health-export.js";
const date = "2026-05-10";
const sample = (kind, unit, value, source = "phone") =>
  `<Record type="HKQuantityTypeIdentifier${kind}" unit="${unit}" value="${value}" sourceName="${source}" startDate="${date} 22:45:00 -0700"/>`;
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE HealthData [<!ELEMENT HealthData ANY>]>
<HealthData>
${sample("StepCount", "count", 100)}
${sample("StepCount", "count", 80)}
${sample("StepCount", "count", 150, "watch")}
${sample("BodyMass", "lb", 100)}
${sample("HeartRateVariabilitySDNN", "ms", 31)}
${sample("HeartRateVariabilitySDNN", "ms", 33)}
${sample("BloodGlucose", "mg/dL", 100)}
<Record type="HKCategoryTypeIdentifierSleepAnalysis" value="HKCategoryValueSleepAnalysisAsleepCore" startDate="2026-05-09 23:00:00 -0700" endDate="2026-05-10 05:00:00 -0700"/>
<Record type="HKCategoryTypeIdentifierSleepAnalysis" value="HKCategoryValueSleepAnalysisAsleep" startDate="2026-05-09 23:00:00 -0700" endDate="2026-05-10 06:00:00 -0700"/>
</HealthData>`;
const zip = new ZipWriter(new BlobWriter());
await zip.add("apple_health_export/export_cda.xml", new TextReader("ignored"));
await zip.add("apple_health_export/export.xml", new TextReader(xml));
const archive = new File([await zip.close()], "export.zip");
for (const file of [new File([xml], "export.xml"), archive]) {
  assert.deepEqual(await readExport(file, date, 7), [
    { date, steps: 180, weight: 45.3592, hrv: 32, sleep: 7 },
  ]);
  assert.deepEqual(await readExport(file, "2026-06-01", 7), []);
}
await assert.rejects(
  readExport(new File(["<HealthData>"], "partial.xml"), date, 7),
);
console.log(
  "Apple Health ZIP, XML, privacy filtering, local dates, overlap and units passed.",
);
