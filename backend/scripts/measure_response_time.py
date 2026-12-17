"""Measure E0 inference and the local panel API. Does not change application code.

The only HTTP endpoint that runs E0 on a thermal image is
GET /api/panels/{panel_id}. It returns top-1, the conformal candidate set,
Single/Top-2/Uncertain, and the guidance message. It does not return the
12-class probability vector or a safety grade. Those probabilities stay inside
SolarOpsPredictor. Safety grade is served by GET /api/safety/scenarios/{id}
from a stored scenario, without running the image model again.

GET /api/panels/{panel_id} also keeps an in-process cache, so repeats after the
first call for the same panel skip the model. Section (c) starts a second
server in this process and clears that cache before every request. Application
source is not modified.
"""

from __future__ import annotations

import json
import platform
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

import uvicorn

import numpy as np
import torch

ROOT = Path(__file__).resolve().parents[2]
PKG = ROOT / "backend" / "ml" / "solarops_model"
IMAGE = PKG / "demo_images" / "1471.jpg"
API_URL = "http://127.0.0.1:8000/api/panels/PV-1471"
UNCACHE_PORT = 8765
WARMUP = 5
REPEATS = 100
BATCH_SIZE = 1

sys.path.insert(0, str(PKG))
from solarops_infer import SolarOpsPredictor  # noqa: E402


def device_name(device: str) -> str:
    if device == "cuda" and torch.cuda.is_available():
        return torch.cuda.get_device_name(0)
    for key in ("machdep.cpu.brand_string", "hw.model"):
        try:
            name = subprocess.check_output(["sysctl", "-n", key], text=True).strip()
        except (OSError, subprocess.CalledProcessError):
            continue
        if name:
            return name
    return platform.processor() or platform.machine()


def summarize(samples: list[float]) -> dict[str, float]:
    values = np.asarray(samples, dtype=np.float64)
    return {
        "mean": float(values.mean()),
        "median": float(np.median(values)),
        "p95": float(np.percentile(values, 95)),
        "max": float(values.max()),
    }


def within_one_second(stats: dict[str, float]) -> str:
    slow = [name for name, value in stats.items() if value >= 1000]
    if not slow:
        return "평균, 중앙값, p95, 최대값 모두 1000ms 이내"
    shown = ", ".join(f"{name} {stats[name]:.1f}ms" for name in slow)
    return f"1000ms를 넘는 항목: {shown}"


def probabilities(predictor: SolarOpsPredictor) -> np.ndarray:
    logits = predictor.logits([str(IMAGE)], batch_size=BATCH_SIZE)
    scaled = logits / predictor.T
    scaled = scaled - scaled.max(axis=1, keepdims=True)
    probs = np.exp(scaled)
    return probs / probs.sum(axis=1, keepdims=True)


def time_call(fn) -> float:
    if torch.cuda.is_available():
        torch.cuda.synchronize()
    started = time.perf_counter()
    fn()
    if torch.cuda.is_available():
        torch.cuda.synchronize()
    return (time.perf_counter() - started) * 1000


def measure(fn) -> list[float]:
    for _ in range(WARMUP):
        fn()
    return [time_call(fn) for _ in range(REPEATS)]


def fetch_json(url: str) -> dict:
    with urllib.request.urlopen(url, timeout=60) as response:
        body = json.load(response)
    required = ("top1_prob", "candidate_set", "display", "message")
    missing = [key for key in required if key not in body]
    if missing:
        raise SystemExit(f"패널 응답에 없는 항목: {missing}")
    return body


def fetch_panel() -> dict:
    return fetch_json(API_URL)


class _QuietServer(uvicorn.Server):
    def install_signal_handlers(self) -> None:
        return None


def start_uncached_server():
    sys.path.insert(0, str(ROOT / "backend"))
    from app.main import app
    from app.mock_data import PANEL_META, _INFERENCE_CACHE

    server = _QuietServer(
        uvicorn.Config(app, host="127.0.0.1", port=UNCACHE_PORT, log_level="error", access_log=False)
    )
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.perf_counter() + 30
    while time.perf_counter() < deadline:
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{UNCACHE_PORT}/", timeout=1).read()
            break
        except (urllib.error.URLError, TimeoutError):
            time.sleep(0.1)
    else:
        raise SystemExit("캐시 없는 측정용 서버가 시작되지 않았습니다.")
    return [row["id"] for row in PANEL_META], _INFERENCE_CACHE


def measure_uncached(panel_ids: list[str], cache: dict) -> list[float]:
    samples: list[float] = []
    calls = WARMUP + REPEATS
    for index in range(calls):
        panel_id = panel_ids[index % len(panel_ids)]
        cache.clear()
        url = f"http://127.0.0.1:{UNCACHE_PORT}/api/panels/{panel_id}"

        def request(url: str = url) -> dict:
            body = fetch_json(url)
            if body.get("inference_source") != "torch":
                raise SystemExit(f"{url} 이 모델을 다시 실행하지 않았습니다: {body.get('inference_source')}")
            if body.get("display") not in {"single", "top2", "uncertain"}:
                raise SystemExit(f"판정 값이 없습니다: {body.get('display')}")
            return body

        elapsed = time_call(request)
        if index >= WARMUP:
            samples.append(elapsed)
    return samples


def print_stats(title: str, stats: dict[str, float]) -> None:
    print(title)
    print(f"  평균   {stats['mean']:.1f} ms")
    print(f"  중앙값 {stats['median']:.1f} ms")
    print(f"  p95    {stats['p95']:.1f} ms")
    print(f"  최대   {stats['max']:.1f} ms")
    print(f"  판정   {within_one_second(stats)}")


def main() -> None:
    if not IMAGE.is_file():
        raise SystemExit(f"측정 이미지가 없습니다: {IMAGE}")
    predictor = SolarOpsPredictor(str(PKG))
    probe = probabilities(predictor)
    if probe.shape != (BATCH_SIZE, 12):
        raise SystemExit(f"확률 벡터 크기가 12가 아닙니다: {probe.shape}")

    print("엔드포인트")
    print("  모델 추론 API: GET /api/panels/PV-1471")
    print("  이 응답에는 후보 집합, Single/Top-2/Uncertain, 안내 문구가 있습니다.")
    print("  12클래스 확률 전체와 안전 등급은 이 응답에 없습니다.")
    print("  같은 패널은 프로세스 메모리에 캐시되어 첫 요청 이후 모델을 다시 돌리지 않습니다.")
    print("환경")
    print(f"  장치       {predictor.device}: {device_name(predictor.device)}")
    print(f"  torch      {torch.__version__}")
    print(f"  배치 크기  {BATCH_SIZE}")
    print(f"  이미지     {IMAGE.name}")
    print(f"  반복       워밍업 {WARMUP}회 제외, 측정 {REPEATS}회")

    model_stats = summarize(measure(lambda: probabilities(predictor)))
    print_stats("(a) 모델 추론: 이미지 1장 → 12클래스 확률", model_stats)

    try:
        fetch_panel()
    except (urllib.error.URLError, TimeoutError) as exc:
        print("(b) API 전체: 서버에 연결하지 못했습니다.")
        print(f"  {exc}")
    else:
        api_stats = summarize(measure(fetch_panel))
        print_stats("(b) API 전체: GET /api/panels/PV-1471 (캐시된 반복)", api_stats)

    panel_ids, cache = start_uncached_server()
    print("  (c)는 8000번 서버와 별도로 이 스크립트 안에서 띄운 서버입니다.")
    print("  시연 패널은 14개라, 매 요청 전에 그 서버의 결과 캐시를 비우고 패널을 순환합니다.")
    uncached_stats = summarize(measure_uncached(panel_ids, cache))
    print_stats("(c) 캐시 없음: GET /api/panels/{id} (이미지 로드→추론→conformal→응답)", uncached_stats)


if __name__ == "__main__":
    main()
