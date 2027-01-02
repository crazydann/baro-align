"""This manual pre-release job uses the existing reporting-only QA path."""
import json
import os
from pathlib import Path
from datetime import datetime
from tools import wave_probe as probe

measured = json.loads(Path(os.environ['COUNTS']).read_text())
expected = {
    'view_id_trialStart10': 4, 'view_id_trialStart30': 4,
    'action_id_trialStart10': 3, 'action_id_trialStart30': 1,
    'event_trial_completed': 4, 'reach_trial_to_workout': 4,
    'event_workout_started': 4, 'event_workout_completed': 2,
    'event_workout_save_failed': 2, 'event_workout_exit_selected': 1
}
if measured != expected or not all(type(v) is int for v in measured.values()):
    raise ValueError('Guest fixture failed, sending nothing')
now = datetime.now(probe.KST)
preview = probe.wave.build('baro', now.date(), measured, qa=True)
if len(preview) != 11 or not all(
        e['event_properties']['traffic_class'] == 'qa' and
        e['event_properties']['service'] == 'baro-align' and
        e['device_id'] == 'reporting-only-baro-align' and 'user_id' not in e
        for e in preview):
    raise ValueError('Unexpected data class, sending nothing')
if not os.getenv('GITHUB_RUN_ID') or os.environ.get('GITHUB_REF') != 'refs/heads/qa/v842-guest-receipts':
    raise ValueError('Use approved manual receipt job only')
probe.send_verified('baro', now.date(), measured, now)
print('::notice::v8.42 candidate traffic_class=qa, verified guest totals only. ' +
      ' '.join(f'{k}={v}' for k,v in measured.items()))
