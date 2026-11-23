# Phase 3-B 시나리오 설계

**문서 목적:** 열화상(Swin + CP), PV-Fault-DS226 전기 계측, DC 아크 실험 창을 **가상 결합**해 안전 우선 점검 시나리오를 정의한다.  
**기준 시점:** 2026-11-23  
**이번 단계에서 한 일:** `backend/ml/scenarios/arc_windows_5.json` 추출, 본 설계 문서 작성.  
**이번 단계에서 하지 않은 일:** 안전 평가 코드, 새 API, UI, 모델 교체, knapsack 변경.

시나리오 JSON/문서에 **안전 등급을 입력값으로 넣지 않는다.** 등급은 이후 구현할 평가 함수가 입력으로부터 계산한다. 본 문서의 `expected_safety_grade`는 **검증 테스트 기대값**이다.

---

## 1. 목적과 제약

운영자가 한 화면에서 보려는 질문은 다음이다.

1. 지금 **긴급 안전 확인**이 필요한가 (아크·절연·지락).
2. 열화상 AI와 전기 계측이 **서로 다른 이야기**를 하는가.
3. 출력 저하를 **근거가 있을 때만** 숫자로 말할 수 있는가.
4. 정보가 부족하면 정상으로 처리하지 않고 **빈칸으로 남기는가**.

유지하는 원칙:

- 이미지 모델과 안전·성능·우선순위 알고리즘을 분리한다.
- ISM 열화상, DS226 전기, 아크 CSV는 **같은 설비의 동시 측정이 아니다.** 결합은 `virtual_bind`로만 표시한다.
- 화재 발생 확률을 계산하지 않는다.
- 아크 `Target=1`은 실험실 **정답 레이블**이며, 학습된 아크 탐지기의 출력이 아니다.
- 회로 단위 아크를 특정 패널의 화재 원인으로 단정하지 않는다.
- 발전 손실률은 같은 자산·같은 계측 체계에서 기준 대비를 만들 수 있을 때만 계산한다. 불가하면 `null`.
- RaptorMaps Production Affected %를 패널 손실률로 쓰지 않는다.
- 기존 knapsack(문헌 kW, 180분)은 유지하고, 안전 계층 정렬과 섞지 않는다.

변경 금지:

- `E0_best.pt`, `conformal_config.json`의 T / qhat / 전처리
- `SolarOpsPredictor` / `solarops_infer.py`
- 기존 `infer_image()` 응답 형태와 기존 UI
- 원본 `Combined_I1_4K.csv` 삭제·이동

---

## 2. 데이터 출처

| 출처 코드 | 의미 | 예 |
|---|---|---|
| `measured` | 해당 자산에서 실제로 측정된 값 | ISM 데모 jpg, DS226 I/V/Irr/T |
| `lab_label` | 실험 장치의 정답 레이블 | 아크 CSV `Target` |
| `virtual_bind` | 서로 다른 데이터셋을 시연용으로 묶음 | 패널 열화상 + 다른 회로 아크 |
| `simulated` | 원본에 없는 센서를 시나리오용으로 합성 | 절연 불합격 플래그 |

원본 위치 (레포 밖, 이동하지 않음):

| 데이터 | 경로 | 비고 |
|---|---|---|
| 아크 원본 | `/Users/jeongminhyeong/Desktop/Data_Publish/03_CombinedProcessedData_csv/Combined_I1_4K.csv` | 89,251행, 754열, ~1 GB |
| 아크 경량 창 | `backend/ml/scenarios/arc_windows_5.json` | 아래 5행만 복사 |
| DS226 | `Desktop/학교/4학년 2학기/컴퓨터비전/기말프로젝트/데이터/무제 폴더/PV_Diagnostic_Final_Labels.csv` | 세미콜론, S1/S2 라벨 포함 |
| 열화상 데모 | `backend/ml/solarops_model/demo_images/` + `demo_manifest.csv` | 기존 14장, Swin+CP 고정 |

아크 JSON에 넣은 행 (헤더 제외 1부터, 원본과 바이트 단위로 재확인함):

| window_id | 행 | Group | Target | Median_i_dc | Median_v_dut |
|---|---:|---|---:|---:|---:|
| `arc_42434_I1_600V_9A_10uF_target0` | 42434 | `I1_600V_9A_10uF` | 0 | 8.908388671875 | 602.347607421875 |
| `arc_41770_I1_600V_9A_10uF_target1` | 41770 | `I1_600V_9A_10uF` | 1 | 8.9118896484375 | 601.86533203125 |
| `arc_75036_I1_600V_3Ato15A_10uF_target0` | 75036 | `I1_600V_3Ato15A_10uF` | 0 | 2.9300537109375 | 724.064208984375 |
| `arc_43735_I1_600V_9A_150nF_target1` | 43735 | `I1_600V_9A_150nF` | 1 | 8.933759765625 | 601.79560546875 |
| `arc_58574_I1_800V_6A_10uF_target1` | 58574 | `I1_800V_6A_10uF` | 1 | 5.8819189453125 | 808.66474609375 |

`Median_*`는 CSV 컬럼을 그대로 복사한 값이다. 창 250점의 중앙값과 다를 수 있다. 예: 행 75036의 `Median_i_dc`는 2.93인데 창 평균 `i_dc`는 약 8.60이다. 창 통계는 JSON의 `window_stats`를 쓴다.

---

## 3. 자산 모델

기존 API의 `panel_id`만으로는 회로 아크와 패널 열화상을 구분할 수 없다. 이후 안전 API는 아래를 쓴다. **기존 `/api/panels`는 변경하지 않는다.**

```text
asset_id: string          # 예: "panel:PV-6957", "circuit:I1-600V-9A-10uF", "string:S-B57H"
asset_type: "panel" | "string" | "circuit"
related_assets: [
  { asset_id, relation, provenance }
]
```

`relation` 예:

| relation | 의미 |
|---|---|
| `thermal_of` | 이 자산의 열화상 프레임 |
| `electrically_upstream` | 패널이 속한 스트링/회로 |
| `virtual_bind` | 시연용 이종 데이터 결합. 동일 시각·동일 설비가 아님 |

범위 규칙:

- 열화상 예측은 `asset_type=panel`에만 붙인다.
- 아크 창은 `asset_type=circuit`에만 붙인다. 관련 패널이 있어도 그 패널의 `arc.status`를 `positive`로 복사하지 않는다.
- DS226 I/V는 해당 측정 대상(S1 또는 S2) 자산에만 붙인다.

---

## 4. 신호 상태 어휘

아크·절연·지락은 부울이 아니다. 미수신을 `negative`(정상)로 넣지 않는다.

| status | 의미 |
|---|---|
| `positive` | 해당 채널에서 이상/발생이 확인됨 |
| `negative` | 해당 채널을 측정했고 이상이 없음 |
| `not_measured` | 센서 없음, 미설치, 시나리오가 값을 제공하지 않음 |
| `unknown` | 측정은 시도했으나 품질 부족·타임아웃·파싱 실패 |

아크 창 매핑:

- `Target == 1` → `arc.status = positive`, `provenance = lab_label`
- `Target == 0` → `arc.status = negative`, `provenance = lab_label`
- 창 없음 → `arc.status = not_measured` (정상이 아님)

절연·지락은 DS226/아크 CSV에 컬럼이 없다. 기본값은 `not_measured`. S7만 `simulated`로 `positive`를 넣는다.

전기 패턴 (`electrical.pattern`):

| pattern | DS226 `Label_S1` 예 | 비고 |
|---|---|---|
| `not_measured` | 입력 없음 | |
| `normal` | Normal | |
| `open_circuit` | Open Circuit | |
| `short_circuit` | Short Circuit | 전류 클립(7.75 A) 있음. 손실률 산정에 쓰지 말 것 |
| `shading` | Shading | |
| `degradation` | Degradation | |
| `unknown` | 라벨 불명 | |

CP 불확실성은 안전 등급이 아니라 `uncertainty_status` / `info_gap`이다.

| `uncertainty_status` | 현재 Swin `display` | 안전 쪽 취급 |
|---|---|---|
| `single` | `single` | 열화상 입력을 확정 후보 1개로 사용 |
| `top2` | `top2` | 열화상 이상은 인정하되, 유형은 후보 2개. 위험 점수 가산 없음 |
| `uncertain` | `uncertain` | 열화상만으로 이상을 확정하지 않음. `info_gap`에 `thermal_uncertain` |

---

## 5. 안전 등급 판단 규칙

구현 함수 가칭: `evaluate_safety(asset_snapshot) -> SafetyAssessment`.  
시나리오 파일은 이 함수의 **입력**만 제공한다.

### 5.1 출력

```text
safety_grade: "A" | "B" | "C" | null
info_gap: string[]          # 비어 있으면 정보 공백 없음
rationale: string[]         # 어떤 입력 때문에 이 등급이 나왔는지
recommended_inspections: Inspection[]
power_loss_ratio: number | null
```

- `A` 긴급 확인, `B` 우선 점검, `C` 일반 점검.
- `info_gap`은 등급과 독립이다. A여도 절연이 미측정이면 목록에 남긴다.
- 근거가 부족해 A/B/C 중 하나를 고를 수 없으면 `safety_grade = null`. 이 경우 임의 등급을 넣지 않는다.

### 5.2 A / B 트리거 (사전 조건: 모델 텐서 비사용)

안전 모듈은 logits, `SwinWithFeat`, T, qhat을 읽지 않는다. 이미 Adapter가 만든 `ThermalPrediction`과 전기/아크/절연 스냅샷만 읽는다.

`thermal_confirmed_anomaly`:

- 열화상이 있고
- `uncertainty_status` ∈ {`single`, `top2`}
- `predicted_class` ≠ `No-Anomaly`

`electrical_severe`: `pattern` ∈ {`open_circuit`, `short_circuit`}  
`electrical_degraded`: `pattern` ∈ {`shading`, `degradation`}

**A** — 아래 중 하나라도 `positive`:

1. `arc.status == positive` (회로 자산)
2. `insulation.status == positive`
3. `ground.status == positive`

화재 확률 없음. 출처가 `lab_label` / `simulated`이면 rationale에 출처를 그대로 적는다.

**B** — A가 아니고 아래 중 하나:

1. `electrical_severe`
2. `thermal_confirmed_anomaly` **그리고** (`electrical_severe` 또는 `electrical_degraded`)

열화상만 있고 전기가 `not_measured`이면 B가 되지 않는다 (성능·영상 이슈는 C 후보).

**C** — A도 B도 아니고, **등급을 매길 최소 근거가 있을 때**:

최소 근거 = 다음 중 하나 이상

- 아크·절연·지락 중 하나 이상이 `negative`로 측정됨
- 열화상이 `single` 또는 `top2`로 존재 (정상 포함)
- 전기 패턴이 `normal` 또는 `shading`처럼 측정됨

**null** — A도 B도 아니고 최소 근거도 없을 때. 특히:

- 열화상이 `uncertain` 또는 없음
- 전기 `not_measured`
- 아크·절연·지락이 모두 `not_measured` 또는 `unknown`

`not_measured` / `unknown`은 절대 `negative`로 바꾸지 않는다.

### 5.3 `info_gap` 코드

| 코드 | 조건 |
|---|---|
| `arc_not_measured` | `arc.status == not_measured` |
| `arc_unknown` | `arc.status == unknown` |
| `insulation_not_measured` | 절연 미측정 |
| `ground_not_measured` | 지락 미측정 |
| `electrical_not_measured` | 전기 입력 없음 |
| `thermal_not_measured` | 열화상 없음 |
| `thermal_uncertain` | `uncertainty_status == uncertain` |
| `virtual_bind` | 이종 데이터셋 결합. 동시 실측이 아님 |
| `power_loss_unavailable` | 손실률 산정 불가 |

### 5.4 출력 저하

`power_loss_ratio`는 다음을 **모두** 만족할 때만 숫자:

1. 같은 `asset_id`의 측정 전력(또는 I·V로부터 계산한 P)이 있다.
2. 같은 자산의 기준 전력(동일 센서, 유사 일사량 구간의 Normal 등)이 있다.
3. 전류 클립·음수 P·일사량 0 등 품질 문제가 없다.

그 외는 `null`. 금지 예:

- 아크 창의 `i_dc`와 패널 kW를 섞기
- ISM 패널에 DS226 손실을 복사
- knapsack 문헌 `expected_recovery_kw`를 안전 API 손실률로 재사용
- Short Circuit 구간의 클립된 7.75 A로 손실률 계산
- RaptorMaps Production Affected %

### 5.5 동일 등급 내 정렬

1. `safety_grade` A → B → C. `null`은 등급 정렬 밖에 두고 정보 부족 큐로 보낸다.
2. 같은 등급 안에서는 `power_loss_ratio`가 `null`이 아닌 항목만 큰 값 우선.
3. 손실률이 없으면 임의 손실을 만들지 않고, `asset_id` 등 안정적인 타이브레이크만 쓴다.
4. `uncertainty_status == uncertain`은 점수를 올리지 않는다. 점검 문구만 추가한다.

### 5.6 점검 방법 (입력 → 권고, 모델 내부와 무관)

| 조건 | 대상 | 권고 |
|---|---|---|
| `arc.status == positive` | `circuit` | 자격자 긴급 안전 확인. 아크 보호장치·차단. 자동 수리 지시 없음 |
| `insulation` 또는 `ground` == `positive` | `circuit` / `string` | 절연·지락 원인 확인. 출처가 `simulated`이면 화면에 합성임을 표시 |
| `open_circuit` | 해당 전기 자산 | 접속·스트링 연속성, I–V |
| `short_circuit` | 해당 전기 자산 | 단락·보호장치. 클립된 전류로 손실 표시 금지 |
| `thermal_confirmed_anomaly` | `panel` | 후보 클래스에 따른 현장 확인. `top2`면 두 유형 모두 점검 목록에 포함 |
| `thermal_uncertain` | `panel` | 재촬영·현장 확인. 안전 등급을 열화상만으로 올리지 않음 |
| `predicted_class == No-Anomaly` 이고 `electrical_severe` | 패널과 전기 자산을 **따로** | 열화상 정상만 믿고 종결하지 않음. 전기 측 점검 우선 |

---

## 6. 시나리오 8개 (입력 매핑)

모든 결합의 `binding_provenance = virtual_bind`. 시나리오 ID는 평가 함수 입력을 가리키는 이름일 뿐, 등급이 아니다.

열화상 예측은 `demo_manifest.csv`의 고정 E0 결과이다. 재추론해도 같은 규칙을 쓰며, 본 단계에서는 모델을 돌리지 않는다.

### S1 회로 아크 양성 + 패널 열화상 이상

| 필드 | 값 |
|---|---|
| 평가 자산 | `circuit:I1-600V-9A-10uF` (`asset_type=circuit`) |
| related | `panel:PV-6957` (`virtual_bind`) |
| 열화상 | `6957.jpg`, top1=`Hot-Spot`, p=0.8412, set=`[Hot-Spot]`, `single` |
| 전기 | `not_measured` |
| 아크 | window `arc_41770_...`, Target=1 → `positive`, `lab_label` |
| 절연/지락 | `not_measured` |
| 손실률 | `null` |
| 검증 기대 | `safety_grade=A`, info_gap=`insulation_not_measured, ground_not_measured, electrical_not_measured, virtual_bind, power_loss_unavailable` |

아크는 회로 자산의 실험 정답이다. PV-6957이 아크의 원인 패널이라고 쓰지 않는다.

### S2 같은 조건 아크 음성 (대조)

| 필드 | 값 |
|---|---|
| 평가 자산 | `circuit:I1-600V-9A-10uF-ctrl` |
| related | 없음 또는 동일 Group 비교용 메타만 |
| 열화상 | `not_measured` |
| 전기 | `not_measured` |
| 아크 | window `arc_42434_...`, Target=0 → `negative`, `lab_label` |
| 절연/지락 | `not_measured` |
| 손실률 | `null` |
| 검증 기대 | `safety_grade=C`, info_gap=`thermal_not_measured, electrical_not_measured, insulation_not_measured, ground_not_measured, power_loss_unavailable` |

S1과 파형 비교용. `negative`는 이 실험 창에서 아크가 없었다는 뜻이지, 현장 설비가 안전하다는 인증이 아니다.

파형 차이 (`I1_600V_9A_10uF`, 실측):

| 신호 | Target=0 행 42434 | Target=1 행 41770 |
|---|---|---|
| i_arc | min/max ≈ −0.056 / 0.056, std ≈ 0.020 | min/max ≈ −1.682 / 1.037, std ≈ 0.283 |
| i_dc | 8.86–8.97, 거의 평탄 | 6.76–10.70, 평균은 비슷 |
| v_dut | 601.7–602.6 | 558.3–603.4, 평균 약 594 |

### S3 개방회로 전기 + Diode 열화상

| 필드 | 값 |
|---|---|
| 평가 자산 | `panel:PV-1471` |
| related | `panel:DS226-S1` (`virtual_bind`) |
| 열화상 | `1471.jpg`, top1=`Diode`, p=0.9817, set=`[Diode]`, `single` |
| 전기 | DS226 행 **116643**, Label_S1=`Open Circuit`, I1≈0.0687 A, V1≈18.78 V, Irr=792, T1=45, P1≈1.29 W, `measured` on DS226-S1 |
| 아크 | `not_measured` |
| 절연/지락 | `not_measured` |
| 손실률 | 패널 PV-1471은 `null`. DS226-S1만 기준 Normal이 있으면 그 자산에 한해 산정 가능 |
| 검증 기대 | `safety_grade=B` (`electrical_severe` + 확정 열화상 이상), info_gap에 `virtual_bind` |

### S4 단락 전기 패턴 (아크 아님)

| 필드 | 값 |
|---|---|
| 평가 자산 | `panel:DS226-S1` |
| related | 선택 `panel:PV-6795` (`virtual_bind`, 열화상은 참고) |
| 열화상 | 선택 `6795.jpg`, top1=`Hot-Spot-Multi`, set=`Hot-Spot-Multi\|Hot-Spot`, `top2` |
| 전기 | DS226 행 **150905**, Label_S1=`Short Circuit`, I1=7.75 (클립), V1≈0.0038, Irr≈746, P1≈−0.08, `measured` |
| 아크 | `not_measured` (SC ≠ 아크) |
| 절연/지락 | `not_measured` |
| 손실률 | `null` (음수 P, 전류 클립) |
| 검증 기대 | `safety_grade=B`, A로 올리지 않음 |

### S5 열화상 차광 후보 + 전기 Shading

| 필드 | 값 |
|---|---|
| 평가 자산 | `panel:PV-9085` |
| related | `panel:DS226-S1` (`virtual_bind`) |
| 열화상 | `9085.jpg`, top1=`Vegetation`, p=0.2964, set=`Vegetation\|Cell-Multi`, `top2` |
| 전기 | DS226 행 **15402**, Label_S1=`Shading`, I1≈0.063, V1≈12.65, Irr=793, P1≈0.80, `measured` |
| 아크 | window `arc_75036_...`를 **이 패널에 복사하지 않음**. 회로를 별도 자산으로 둘 때만 Target=0 |
| 절연/지락 | `not_measured` |
| 손실률 | 패널은 `null` |
| 검증 기대 | `safety_grade=B` (확정 열화상 이상 **그리고** `electrical_degraded`) |

`top2`는 유형이 Vegetation 또는 Cell-Multi라는 뜻이다. 위험 점수를 올리지 않고 점검 항목만 두 갈래로 적는다.

### S6 CP 판단 보류, 기타 센서 없음

| 필드 | 값 |
|---|---|
| 평가 자산 | `panel:PV-184` |
| 열화상 | `184.jpg`, top1=`Vegetation`, set=`Vegetation\|Cell\|No-Anomaly`, `uncertain` |
| 전기 | `not_measured` |
| 아크/절연/지락 | `not_measured` |
| 손실률 | `null` |
| 검증 기대 | `safety_grade=null`, info_gap=`thermal_uncertain, electrical_not_measured, arc_not_measured, insulation_not_measured, ground_not_measured, power_loss_unavailable` |

열화상 후보가 여러 개여도 화재·아크 점수로 바꾸지 않는다. 재촬영·현장 확인만 권고한다.

### S7 합성 절연 불합격

| 필드 | 값 |
|---|---|
| 평가 자산 | `panel:PV-4057` |
| 열화상 | `4057.jpg`, top1=`Cell-Multi`, p=0.9537, `single` |
| 전기 | `not_measured` |
| 아크 | `not_measured` |
| 절연 | `positive`, `provenance=simulated` |
| 지락 | `not_measured` |
| 손실률 | `null` |
| 검증 기대 | `safety_grade=A`, rationale에 **합성 입력**임을 명시 |

DS226/아크 CSV를 절연 실측처럼 보이게 하지 않는다.

### S8 열화상 AI 정상 vs 전기 Open Circuit

열화상만 보면 종결하기 쉬운 실패 모드를 검증한다. 현재 데모 14장 중 `639.jpg`가 E0에서 `No-Anomaly` / `single`이다 (`demo_manifest.csv`, true_label은 Offline-Module).

| 필드 | 값 |
|---|---|
| 평가 자산 | `panel:PV-639` |
| related | `panel:DS226-S1` (`virtual_bind`) |
| 열화상 | `639.jpg`, top1=`No-Anomaly`, p=0.7479, set=`[No-Anomaly]`, `single` |
| 전기 | DS226 행 **116643**, `Open Circuit`, I1≈0.0687 A, V1≈18.78 V, Irr=792, `measured` on DS226-S1 |
| 아크/절연/지락 | `not_measured` |
| 손실률 | PV-639는 `null` (패널 전력 실측 없음). DS226-S1의 OC vs 같은 Irr Normal(예: 행 142820, Irr=792, P1≈68.6 W)은 **전기 자산에만** 산정 가능 |
| 검증 기대 | `safety_grade=B` (`electrical_severe`). 열화상이 정상이어도 A/C로 내리지 않음 |

ISM true_label `Offline-Module`과 DS226 OC는 개념적으로 비슷해 보이지만 **같은 사건이 아니다.** `virtual_bind`를 유지한다.

참고로 쓰지 않는 창: `arc_43735` (150 nF, Target=1), `arc_58574` (800 V 6 A, Target=1). 조건 변화 대조·추가 A 테스트 픽스처로 남겨 둔다.

---

## 7. 검증 테스트 기대표

이 표는 시나리오 입력이 아니라 `evaluate_safety`의 **테스트 기대값**이다. 구현 시 시나리오 JSON에 등급을 저장하지 않는다.

| ID | expected_safety_grade | expected_info_gap에 반드시 포함 | 정렬 키 |
|---|---|---|---|
| S1 | A | `virtual_bind`, `arc` 출처 `lab_label` | 손실 `null` → 타이브레이크 |
| S7 | A | 절연 `simulated` | 손실 `null` |
| S3 | B | `virtual_bind` | 패널 손실 `null` |
| S4 | B | `power_loss_unavailable` | 손실 `null` |
| S5 | B | `virtual_bind` | 패널 손실 `null` |
| S8 | B | `virtual_bind` | 패널 손실 `null` |
| S2 | C | `thermal_not_measured` | 손실 `null` |
| S6 | `null` | `thermal_uncertain`, `arc_not_measured` | 정보 부족 큐 |

같은 A 안 정렬: S1과 S7 모두 손실 `null`이면 `asset_id` 순. 절연 합성을 아크보다 위에 두기 위해 손실을 만들지 않는다.

---

## 8. 모델 Adapter 계약

### 8.1 현재 결합 상태 (변경하지 않음)

```
solarops_infer.SolarOpsPredictor
  하드코딩: E0_best.pt, conformal_config.json T=1.3898, qhat=0.7618
  전처리: (40,24) uint8 → /255 → 224 bilinear → 3ch → ImageNet mean/std
        ↑
backend/app/services/inference.py  _predictor() / infer_image()
        ↑
mock_data.py  display==uncertain → unknown_anomaly, knapsack 제외
        ↑
기존 /api/panels 및 프론트 (top1, candidate_set, display, message)
```

안전 모듈이 아직 없으므로, 이후 추가분은 이 그래프 **옆**에 붙인다. `infer_image`를 바꿔 안전 필드를 넣지 않는다.

### 8.2 공통 DTO

```text
ThermalPrediction
  predicted_class: str
  candidate_set: list[str]
  uncertainty_status: "single" | "top2" | "uncertain"
  model_name: str                 # 예: "swin_tiny_e0"
  model_version: str              # checkpoint + conformal config id
  top1_prob: float | null
  message: str
  provenance: "measured"
```

`SwinE0Adapter.predict(images)`는 기존 `SolarOpsPredictor.predict()` 결과를 이 DTO로만 옮긴다.

- `solarops_infer.py` 수정 없음
- 안전 모듈은 Adapter DTO만 import
- DINOv3 / ConvNeXt는 **새 Adapter + 그 모델로 재보정한** conformal 파일을 쓴다
- Swin의 T / qhat을 다른 모델에 재사용하지 않는다

전기·아크·절연·성능 모듈은 이미지 모델 없이 실행 가능해야 한다.

### 8.3 이후 안전 API 카드 (기존 패널 API와 별도)

```text
asset_id
asset_type
related_assets
thermal: ThermalPrediction | null
electrical: {pattern, I, V, Irr, T, P, source_row, provenance} | null
arc: {status, window_id, source_row, Group, Target, scope: "circuit", provenance} | null
insulation: {status, provenance}
ground: {status, provenance}
performance: {power_loss_ratio: number | null, method, provenance}
safety_grade: "A" | "B" | "C" | null
info_gap: string[]
recommended_inspections: [{target_asset_id, method, reason}]
rationale: string[]
binding_provenance: "measured" | "virtual_bind"
```

UI가 붙을 때 각 측정값 옆에 출처 배지를 단다. 이번 단계에서는 UI를 수정하지 않는다.

---

## 9. 향후 구현 계획 (본 단계 이후)

순서만 고정한다. 구현은 설계 검토 후.

1. **시나리오 로더**  
   `arc_windows_5.json` + 본 문서의 8개 입력 스냅샷을 테스트 픽스처로 로드. 등급 필드는 픽스처에 넣지 않음.

2. **`evaluate_safety` + 단위 테스트**  
   7절 기대표로만 검증. 실패 시 입력을 바꾸지 말고 규칙을 명시적으로 수정.

3. **모듈 경계**  
   `adapters/swin_e0.py` (래핑만), `electrical.py`, `arc.py`, `performance.py`, `safety.py`. `safety.py`는 torch/timm 비의존.

4. **새 엔드포인트**  
   예: `GET /api/safety/scenarios`. 기존 `infer_image` / `/api/panels` / knapsack 유지.

5. **UI**  
   자산 타입, 출처 배지, `safety_grade=null` 공백 상태, 회로 vs 패널. 별도 작업.

6. **모델 교체 시**  
   새 Adapter, 새 conformal 보정, `model_name` / `model_version` 교체. 안전 규칙 본문은 그대로.

원본 아크 CSV와 DS226 전체는 레포에 넣지 않는다.
