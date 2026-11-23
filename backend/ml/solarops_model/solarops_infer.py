# SolarOps AI inference module (E0 Swin-Tiny + split conformal)
# usage:
#   from solarops_infer import SolarOpsPredictor
#   pred = SolarOpsPredictor('solarops_model')          # folder with E0_best.pt + conformal_config.json
#   results = pred.predict(['path/to/12345.jpg', ...])  # file paths, PIL images or uint8 arrays (40, 24)
import os, json
import numpy as np
import torch, torch.nn as nn, torch.nn.functional as F
import timm
from PIL import Image

MESSAGES = {
    'single': '{a} (확률 {pa:.0%})',
    'top2': '{a} 또는 {b} 중 하나일 가능성이 높습니다. 현장 확인이 필요합니다.',
    'uncertain': '판단 보류: {a} 또는 {b} 등 여러 유형이 가능합니다. 현장 확인을 권장합니다.',
}

class SwinWithFeat(nn.Module):
    # same structure as training (backbone + linear head) so the checkpoint keys match
    def __init__(self, model_name, num_classes, drop_path):
        super().__init__()
        self.backbone = timm.create_model(model_name, pretrained=False, num_classes=0, drop_path_rate=drop_path)
        self.head = nn.Linear(self.backbone.num_features, num_classes)
    def forward(self, x):
        f = self.backbone(x); return dict(fine=self.head(f), feat=f)

class SolarOpsPredictor:
    def __init__(self, pkg_dir, device=None):
        self.cfg = json.load(open(os.path.join(pkg_dir, 'conformal_config.json'), encoding='utf-8'))
        m = self.cfg['model']; self.classes = self.cfg['classes']
        self.device = device or ('cuda' if torch.cuda.is_available() else 'cpu')
        name = m['arch'].split()[1]
        self.model = SwinWithFeat(name, m['num_classes'], m['drop_path']).to(self.device)
        sd = torch.load(os.path.join(pkg_dir, m['checkpoint']), map_location=self.device)
        self.model.load_state_dict(sd); self.model.eval()
        self.size = m['img_size']; self.hw = tuple(m['expected_hw'])
        self.mean = torch.tensor(m['mean'], device=self.device).view(1, 3, 1, 1); self.std = torch.tensor(m['std'], device=self.device).view(1, 3, 1, 1)
        c = self.cfg['conformal']; self.T = float(c['temperature']); self.qhat = float(c['qhat'])
        self.priority = self.cfg.get('priority_raptormaps', {})

    def _to_array(self, img):
        if isinstance(img, str): img = Image.open(img)
        if isinstance(img, Image.Image): img = np.array(img.convert('L'))
        a = np.asarray(img)
        if a.ndim == 3: a = np.array(Image.fromarray(a.astype(np.uint8)).convert('L'))
        if a.shape != self.hw:  # unexpected size: resize to the training size (H, W)
            a = np.array(Image.fromarray(a.astype(np.uint8)).resize((self.hw[1], self.hw[0]), Image.BILINEAR))
        return a.astype(np.float32)

    def _prep(self, arrs):
        x = torch.from_numpy(np.stack(arrs) / 255.0).float()[:, None].to(self.device)
        x = F.interpolate(x, size=(self.size, self.size), mode='bilinear', align_corners=False)
        return (x.repeat(1, 3, 1, 1) - self.mean) / self.std

    @torch.no_grad()
    def logits(self, images, batch_size=128):
        arrs = [self._to_array(i) for i in images]; out = []
        for i in range(0, len(arrs), batch_size):
            out.append(self.model(self._prep(arrs[i:i + batch_size]))['fine'].float().cpu())
        return torch.cat(out).numpy()

    def predict(self, images, batch_size=128):
        z = self.logits(images, batch_size) / self.T
        z = z - z.max(1, keepdims=True); p = np.exp(z); p = p / p.sum(1, keepdims=True)
        res = []
        for pi in p:
            order = np.argsort(-pi); top1 = int(order[0])
            cand = [int(k) for k in order if pi[k] >= 1 - self.qhat]
            if top1 not in cand: cand = [top1] + cand
            n = len(cand); mode = 'single' if n == 1 else ('top2' if n == 2 else 'uncertain')
            shown = cand[:1] if n == 1 else [int(order[0]), int(order[1])]
            a = self.classes[shown[0]]; b = self.classes[shown[1]] if len(shown) > 1 else None
            res.append(dict(top1=self.classes[top1], top1_prob=float(pi[top1]),
                            candidate_set=[self.classes[k] for k in cand], set_size=n, display=mode,
                            shown_candidates=[self.classes[k] for k in shown],
                            message=MESSAGES[mode].format(a=a, b=b, pa=float(pi[top1])),
                            priority={self.classes[k]: self.priority.get(self.classes[k]) for k in shown},
                            probs={self.classes[k]: float(pi[k]) for k in order}))
        return res
