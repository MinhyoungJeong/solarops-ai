# python example_predict.py            -> predicts the bundled demo images (demo_manifest.csv)
import os, csv
from solarops_infer import SolarOpsPredictor
here = os.path.dirname(os.path.abspath(__file__))
pred = SolarOpsPredictor(here)
rows = list(csv.DictReader(open(os.path.join(here, 'demo_manifest.csv'), encoding='utf-8-sig')))
res = pred.predict([os.path.join(here, r['file']) for r in rows])
for r, o in zip(rows, res):
    print(r['image_id'], '| true:', r['true_label'], '| top1:', o['top1'], f"({o['top1_prob']:.2f})", '| set:', o['candidate_set'], '|', o['message'])
