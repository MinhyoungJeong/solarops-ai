# SolarOps AI model package (E0 + conformal Top-2)

## 확정 내용
- 모델: Swin-Tiny (timm `swin_tiny_patch4_window7_224`, ImageNet 사전학습 후 파인튜닝), 시드 42 체크포인트 `E0_best.pt`
- 최종 모델 근거: Phase B (E0 vs PH, 시드 3개, TEST 1회) -> E0 선택. TEST Accuracy 0.838 ± 0.002, Macro-F1 0.718 ± 0.002 (시드 3개)
- 입력: 흑백 24x40 (배열 shape [40, 24]) -> /255 -> 224x224 bilinear -> 3채널 복제 -> ImageNet 정규화. 전처리 없음
- 클래스 순서: Cell, Cell-Multi, Cracking, Diode, Diode-Multi, Hot-Spot, Hot-Spot-Multi, No-Anomaly, Offline-Module, Shadowing, Soiling, Vegetation

## Conformal (Top-2 후보)
- temperature T = 1.3898, alpha = 0.1, qhat = 0.7618 -> 확률 >= 0.2382인 클래스 + 1순위를 후보로 제시
- 보정 데이터: val 2,996장
- 표시 규칙: 후보 1개 = 단일 진단 / 2개 = Top-2 안내 / 3개 이상 = 상위 2개 + 판단 보류(현장 확인)

## 검증 수치 (시드 42)
| | val 반반 검증 (100회 평균) | TEST (1회) |
|---|---|---|
| coverage (정답이 후보에 포함) | 0.902 | 0.895 |
| coverage (표시되는 최대 2개 기준) | 0.900 | 0.893 |
| 평균 후보 수 | 1.18 | 1.16 |
| 후보 1개 비율 / 그때 정확도 | 82.8% / 0.908 | 84.1% / 0.900 |
| 후보 2개 / 3개 이상 비율 | 16.4% / 0.8% | 15.3% / 0.6% |

TEST coverage 시드 42, 43, 44 평균: 0.890

## 사용 규칙
1. 모델을 재학습하지 않는다.
2. temperature·qhat을 다시 계산하지 않는다 (특히 TEST로 계산 금지).
3. 시연 이미지는 `splits.json`의 TEST에서 고르고, TEST 결과를 보고 규칙·임계값을 조정하지 않는다.
4. `priority_raptormaps`는 RaptorMaps 기본 우선순위 중 확인된 것만 들어 있다 (None = 미확인, 규칙 DB에서 결정).

## 파일
- `solarops_infer.py`: `SolarOpsPredictor(pkg_dir).predict(images)` -> top1, 후보 집합, 표시 모드, 안내 문구, 확률
- `example_predict.py`: `python example_predict.py` (동봉된 시연 이미지로 예측)
- `demo_images/`, `demo_manifest.csv`: TEST에서 고른 시연용 원본 이미지와 정답·예측·후보 집합 (ISM 원본 전체는 필요 없음). demo_category: single_correct / top2_truth_in_set / uncertain_3plus / missed_truth_not_in_set
- `conformal_config.json`, `splits.json`, `requirements.txt` (torch/timm 버전은 이 패키지를 만든 환경 기준)
