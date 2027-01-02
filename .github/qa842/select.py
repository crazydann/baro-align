"""Use the pinned isolated trial flow. Only numeric guest counters leave the browser test."""
from pathlib import Path

test = Path("tests/e2e/usage.js").read_text()
start = test.index("(async () => {\n  const executablePath")
run = test.index("    await verifyDirectGuest(browser);", start)
end = test.index("  } finally { await browser.close(); }", run)
test = test[:run]+"""    await verifyTrialWorkout(browser);
    await verifyDeadClick(browser);
    fs.writeFileSync(process.env.COUNTS, JSON.stringify(counts), {flag: 'wx'});
"""+test[end:]
assert test.count("await tap('#trialStart' + minutes);") == 1
test = test.replace("await tap('#trialStart' + minutes);", "await delay(850); await tap('#trialStart' + minutes);")
anchor = "      console.log('ok   qa · trial_result'"
assert test.count(anchor) == 1
test = test.replace(anchor, """      for (const key of Object.keys(counts)) counts[key] += totals.guestCounters.get(key) || 0;
"""+anchor)
keys = """
const counts = {
  view_id_trialStart10: 0, view_id_trialStart30: 0,
  action_id_trialStart10: 0, action_id_trialStart30: 0,
  event_trial_completed: 0, event_workout_started: 0,
  event_workout_completed: 0, event_workout_save_failed: 0,
  event_workout_exit_selected: 0, reach_trial_to_workout: 0
};
"""
Path("tests/e2e/receipt-qa.js").write_text(test.replace("'use strict';","'use strict';"+keys,1))
