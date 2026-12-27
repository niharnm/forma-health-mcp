import assert from "node:assert/strict";
import { parseReadings as parse } from "../readings.js";
assert.deepEqual(
  parse(
    "8,245 steps, slept 7 hours 30 minutes and 150 pounds, resting heart rate 58, HRV 42 ms, 360 active calories.",
  ),
  {
    steps: 8245,
    sleep: 7.5,
    weight: 68.04,
    resting_hr: 58,
    hrv: 42,
    active_calories: 360,
  },
);
assert.deepEqual(
  parse(
    "Steps\n1,250 steps\nTime Asleep\n7hr 12min\nWeight\n69 kg\nActive Energy\n300 kcal\n12:32 PM",
  ),
  { steps: 1250, sleep: 7.2, weight: 69, active_calories: 300 },
);
assert.deepEqual(
  parse(
    "Weight 150, Steps 9:45, steps 80, steps 90, 5 hours, HRV 9 s, sleep 3h 61m, 500 kcal",
  ),
  {},
);
assert.deepEqual(parse("0 steps, sleep 0 hr, weight 0 kg, rhr 0, HRV 0"), {
  steps: 0,
  sleep: 0,
  hrv: 0,
});
