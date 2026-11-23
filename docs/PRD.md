# SolarOps-ai PRD

**문서 목적:** 이 레포를 처음 보는 사람이 “무엇을, 왜, 어디까지 만들었는지”를 빠르게 이해하도록 정리한다.  
**기준 시점:** 2026-09-13 (`main`, 탐지 = 실제 Keras 추론 / 발전량 = 문헌 시뮬레이션)  
**제품 한 줄:** 태양광 패널 열화상을 AI로 분류하고, 그 결과를 바탕으로 **제한된 정비 시간 안에 어디부터 고칠지** 보여 주는 운영 데모.

---

## 1. 이 제품이 하는 일

발전소 운영자가 드론·열화상으로 찍은 패널 사진을 보면, 보통 이런 질문이 남는다.

1. 이 패널에 **무슨 결함**이 있나?
2. 그 결함 때문에 **발전량이 얼마나** 줄었을까? (추정)
3. 오늘 **3시간만** 쓸 수 있다면 **어디부터** 고칠까?
4. 그 판단을 **말로** 물어볼 수 있나?

SolarOps-ai는 이 네 단계를 한 웹 화면에서 이어서 보여 준다.

```
열화상 이미지
    → ① 결함 탐지 (학습된 CNN / AutoEncoder)
    → ② 발전 영향 (문헌 기반 시뮬레이션, 모델 출력 아님)
    → ③ 시간 제약 정비 계획 (0-1 knapsack)
    → ④ Agent 질의응답
```

---

## 2. 처음 볼 때 꼭 기억할 구분

| | 실제인가? | 어디서 오나 |
|---|---|---|
| 열화상 사진 | 실제 데이터셋 이미지 13장 | `backend/ml/demo_gallery/` |
| 결함 종류, 신뢰도, AE 재구성 오차 | **실제 모델 출력** | `baseline_cnn_v2.keras`, `lco_cnn.keras`, `autoencoder_small.keras` |
| 예상 발전량, 회복 kW, 정비 분 | **문헌 가정값** | 결함 유형별로 코드에 적어 둔 표 |
| 로그인 / 현장 전력계 / DB | **아직 없음** | UI만 있거나 스텁 |

화면에 “시뮬레이션 값 — 실제 결함 이미지 분석과는 별개”라고 적어 두는 이유가 이것이다.  
**탐지는 AI, 에너지는 가정**이다. 둘을 섞어서 “모델이 1.2 kW를 예측했다”고 말하면 안 된다.

---

## 3. 누가 쓰는가 (현재 데모 기준)

| 사용자 | 하고 싶은 것 | 지금 제품에서 하는 일 |
|---|---|---|
| 발전소 운영 / 정비 담당 (페르소나) | 오늘 정비 우선순위를 빨리 보고 싶다 | 대시보드에서 이상 패널을 보고, 180분 계획을 돌리고, Agent에게 묻는다 |
| 발표 / 심사 청중 | “AI가 실제로 돌아간다”와 “운영 의사결정까지 이어진다”를 보고 싶다 | 13장 중 Hot-Spot·Unknown을 열고, knapsack이 2.0 kW를 고르는 장면을 본다 |
| 개발자 | 로컬에서 재현한다 | 프론트 `:3000` + 백엔드 `:8000` |

실제 현장 계정, 권한, 다중 사이트는 **이번 범위 밖**이다. 로그인은 아무 이메일/비밀번호로 대시보드에 들어가는 UI만 있다.

---

## 4. 문제와 목표

### 문제

- 열화상만 있으면 “이상처럼 보인다”는 느낌만 있고, **무슨 결함인지 / 오늘 어디를 고칠지**가 끊긴다.
- CNN은 학습한 12개 클래스 중 하나로만 답을 내므로, **한 번도 안 본 결함**을 자신 있게 틀린 라벨로 붙일 수 있다.
- 정비 시간은 유한하다. 결함을 다 나열하는 것만으로는 운영 계획이 되지 않는다.

### 이번 버전의 목표

1. 데모 갤러리 13장에 대해 **학습된 모델로 결함을 분류**한다.
2. 신뢰도가 낮거나 학습 범위 밖인 결과는 **“1차 스크리닝, 최종 확인 필요”**로 표시한다.
3. 보지 못한 결함(unknown)은 CNN 라벨을 그대로 믿지 않고, **정상만 학습한 AutoEncoder의 재구성 오차**로 이상 여부를 표시한다.
4. 문헌 기반 회복량·정비시간으로 **0-1 knapsack**을 돌려, 제한 시간 안 최적 조합을 보여 준다.
5. 같은 결과를 Agent가 문장으로 설명한다.
6. 에너지 숫자는 항상 **시뮬레이션**이라고 라벨링한다.

### 성공한 데모가 보이는 모습

- 대시보드 통계: **Normal 1 / Known Anomaly 11 / Unknown Anomaly 1**
- `PV-6969` (Hot-Spot): 신뢰도 약 **49.9%**, 뱃지 `AI 1차 스크리닝 결과 — 최종 확인 필요`, 실제 jpg
- `PV-945` (unknown): LCO-CNN은 Diode로 오분류(약 0.995), AE는 이상으로 플래그
- 180분 Optimize: **PV-6969 + PV-2694 + PV-8251**, 합계 **2.0 kW**
- 90분 Optimize: **PV-6969만**, **1.2 kW**

---

## 5. 범위

### 이번 버전에 포함 (In scope)

- 랜딩 → 로그인 UI → 대시보드 → 패널 상세 → Agent 채팅
- 13장 고정 갤러리 + 로컬 FastAPI
- 12클래스 CNN, 10클래스 LCO-CNN(unknown용), 소형 AutoEncoder
- 문헌 가정 에너지 + 180/90분 knapsack
- 규칙 기반 Agent (`POST /api/agent/query`)

### 이번 버전에 포함하지 않음 (Out of scope)

- Supabase / Postgres / 실제 로그인·권한
- 현장 인버터·전력계 실시간 연동
- 사용자가 새 열화상을 업로드하는 기능
- 드론 연동, 지도, 워크오더 발행
- LLM 기반 Agent (지금은 키워드 + 로컬 도구 호출 시뮬레이션)
- 모델 재학습 UI

이후 단계에서 `backend/app/db.py`, `frontend/lib/supabase.ts`를 채울 예정이다.

---

## 6. 사용자 여정

```
/  랜딩 (“Get started”)
    → /login  (아무 계정이나 입력)
        → /dashboard
            → 통계 카드 + 180분 계획 버튼 + 13패널 표
            → /dashboard/PV-6969  (Hot-Spot, 스크리닝 뱃지, 실제 열화상)
            → /dashboard/PV-945   (Unknown, AE 플래그)
            → /dashboard/agent    (“오늘 3시간, 어디부터?”)
```

운영자 관점의 한 줄 스토리:

> “오늘 이상 패널이 12장이다. Hot-Spot은 자신 있게 단정할 수 없으니 현장 확인이 필요하다.  
> 그래도 3시간 창이라면 Hot-Spot, Shadowing, Soiling을 고치는 편이 문헌 가정 기준 회복량이 가장 크다.  
> 한 번도 안 본 결함(PV-945)은 계획에 넣지 않고 따로 큐에 둔다.”

---

## 7. 화면 요구사항

### 7.1 랜딩 `/`

- 제품이 탐지 → 시뮬레이션 → 최적화 → Agent로 이어진다고 한 화면에 설명한다.
- CTA는 `/login`으로 간다.

### 7.2 로그인 `/login`

- 이메일/비밀번호 폼이 있다.
- **인증은 하지 않는다.** 제출하면 대시보드로 이동한다.
- 이후 Supabase Auth로 교체할 자리이다.

### 7.3 대시보드 `/dashboard`

- 카드: Normal / Known Anomaly / Unknown Anomaly 개수.
- 문구: 탐지는 모델, 발전량·정비시간은 문헌 시뮬레이션.
- Maintenance window: 90/180분(또는 직접 입력) → `POST /api/optimize`.
- 표: 패널 ID, 상태, 결함 유형, 신뢰도 → 상세로 이동.

### 7.4 패널 상세 `/dashboard/[panelId]`

- 실제 열화상 (`http://localhost:8000/demo-gallery/...jpg`).
- Detection: predicted class, confidence, reconstruction error, AE flag.
- `reliability_tier === screening_only`이면 스크리닝 뱃지 필수.
- Unknown이면 “LCO는 아는 클래스만 고른다 / AE가 이상을 잡는다” 설명을 보여 준다.
- Generation impact 블록은 한국어로 **시뮬레이션임을 명시**한다.

### 7.5 Agent `/dashboard/agent`

- 예시 질문: “오늘 3시간, 어디부터 점검해야 해?”
- 응답에 추천 패널 ID와 사용한 도구 이름을 보여 준다.
- 에너지 숫자는 시뮬레이션이라고 유지한다.

---

## 8. 패널·모델·에너지 규칙

데모 사이트는 **고정 13장**이다. ID는 이미지 번호에서 온다.

| ID | 이미지 | 역할 |
|---|---|---|
| PV-6225 | Cell | known |
| PV-4538 | Cell-Multi | known |
| PV-7655 | Cracking | known, 신뢰도 높음 |
| PV-2289 | Diode | known, 신뢰도 높음 |
| PV-951 | Diode-Multi | known, 신뢰도 높음 (unknown 데모와 혼동 금지) |
| PV-6969 | Hot-Spot | known, confidence ≈ 0.50, 스크리닝 |
| PV-8034 | Hot-Spot-Multi | known, 스크리닝 |
| PV-17540 | No-Anomaly | normal |
| PV-609 | Offline-Module | known, 스크리닝 |
| PV-2694 | Shadowing | known, knapsack 후보 |
| PV-8251 | Soiling | known, knapsack 후보 |
| PV-8482 | Vegetation | known, 스크리닝 |
| PV-945 | `945_Diode-Multi_UNKNOWN.jpg` | **unknown**. 진짜 라벨은 Diode-Multi이나 LCO 학습에서 뺐다 |

### 탐지 규칙

- 입력 이미지: 그레이스케일, 배열 shape `(40, 24, 1)`.
- 일반 패널: 12클래스 CNN (`baseline_cnn_v2`).
- Unknown 패널: 10클래스 LCO-CNN (`Soiling`, `Diode-Multi` 제외) + AE.
- AE는 No-Anomaly만 보고 학습했다. 재구성 오차가 threshold(약 `0.00149`)보다 크면 `is_anomaly_flagged`.
- `reliability_tier`
  - `high`: Diode, Diode-Multi, Cracking, No-Anomaly
  - `screening_only`: 그 외 + unknown 전부
- Keras 로드가 실패하면 갤러리 JSON에 적어 둔 **같은 숫자**로 폴백한다. 가짜 0.962 같은 목 숫자는 쓰지 않는다.

### 상태 매핑

| 조건 | `status` | `fault_type` |
|---|---|---|
| unknown 플래그 | `unknown_anomaly` | `null` (LCO 예측은 `predicted_class`에만) |
| 예측이 No-Anomaly | `normal` | `null` |
| 그 외 | `known_anomaly` | CNN이 고른 클래스 |

### 에너지·knapsack 규칙 (시뮬레이션)

문헌 스타일 가정이다. 모델이 kW를 회귀하지 않는다.

| 클래스 | 회복 kW | 정비 분 | knapsack 후보 |
|---|---|---|---|
| Hot-Spot | 1.2 | 90 | 예 |
| Cracking | 0.9 | 120 | 예 (180분이면 Hot-Spot과 같이 못 들어감) |
| Shadowing | 0.5 | 15 | 예 |
| Soiling | 0.3 | 20 | 예 |
| 기타 known 결함 | 0.15 | 30 | 아니오 (표시만) |
| No-Anomaly, unknown | 0 | 0 | 아니오 |

180분 창의 의도된 해: Hot-Spot + Shadowing + Soiling = **2.0 kW**, 총 125분.

---

## 9. 시스템 구조 (개발자용)

```
브라우저 :3000 (Next.js 14)
    │  lib/api.ts
    ▼
FastAPI :8000
    ├── /api/panels, /api/optimize, /api/agent/query
    └── /demo-gallery/*.jpg
            │
            ├── inference.py  →  .keras 또는 JSON 폴백
            └── mock_data.py  →  13패널 카탈로그 + 시뮬레이션 + knapsack + agent
```

레포 위치:

- `frontend/` — App Router, Tailwind, CUR8 톤(로고 SolarOps-ai, 앰버 `#F5A623`)
- `backend/app/` — 라우터 + 서비스. `energy.py` / `optimizer.py` / `db.py`는 자리만 있음
- `backend/ml/` — 런타임 재료(가중치 + 13장). 노트북은 근거 자료이지 서버가 실행하지 않음
- `data/`, `docs/` — 원본 데이터셋·발표자료. PRD는 여기(`docs/PRD.md`)

Python은 **3.9–3.12**를 권장한다. 3.14에는 TensorFlow 휠이 없다. 이 프로젝트의 `.venv`만 쓰면 되고, 맥 전역 Python을 바꾸지 않는다.

---

## 10. API 계약

Base URL: `http://localhost:8000` (`NEXT_PUBLIC_API_BASE_URL`)

### `GET /api/panels`

목록. 각 행: `id`, `status`, `fault_type`, `confidence`, `reliability_tier`.

### `GET /api/panels/{id}`

상세. 탐지 필드 + `thermal_image_url` + 시뮬레이션 에너지(`energy_is_simulated: true`).  
없는 ID는 404.

### `POST /api/optimize`

```json
{ "available_minutes": 180 }
```

응답 예:

```json
{
  "selected_panels": [
    { "id": "PV-6969", "expected_recovery_kw": 1.2, "repair_minutes": 90 },
    { "id": "PV-2694", "expected_recovery_kw": 0.5, "repair_minutes": 15 },
    { "id": "PV-8251", "expected_recovery_kw": 0.3, "repair_minutes": 20 }
  ],
  "total_recovery_kw": 2.0,
  "energy_is_simulated": true
}
```

### `POST /api/agent/query`

```json
{ "question": "오늘 3시간, 어디부터 점검해야 해?" }
```

시간/optimize 키워드가 있으면 180분 knapsack을 설명하고, 아니면 우선순위(Hot-Spot)와 unknown 큐를 설명한다.

---

## 11. 품질·데모 체크리스트

발표 전에 아래가 되면 이 PRD의 MVP는 충족이다.

- [ ] 백엔드 `:8000`, 프론트 `:3000`이 같이 떠 있다
- [ ] `/dashboard`에 패널 13개, 통계 1 / 11 / 1
- [ ] `PV-6969`에 실제 jpg, Hot-Spot, ~49.9%, 스크리닝 뱃지
- [ ] `PV-945`가 Unknown이고 AE Flagged, 계획에 안 들어간다
- [ ] 180분 Optimize가 위 3장, 2.0 kW
- [ ] 상세·플래너에 시뮬레이션 문구가 보인다
- [ ] Agent가 같은 3장을 추천한다
- [ ] 에너지 숫자를 “모델이 예측한 kW”로 소개하지 않는다

---

## 12. 로컬에서 켜는 법

터미널 2개.

```bash
# 백엔드
cd backend
source .venv/bin/activate
uvicorn app.main:app --reload --port 8000 --reload-exclude '.venv'
```

```bash
# 프론트
cd frontend
npm run dev
```

브라우저: http://localhost:3000  
API 문서: http://localhost:8000/docs

`frontend/.env.local`에 `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000`이 있어야 한다. 이 파일은 커밋하지 않는다.

---

## 13. 이후 로드맵 (PRD 다음 단계)

우선순위는 제안서·팀 일정에 따라 조정한다.

1. **Supabase Auth + 패널 테이블** — 로그인 실연동, 목 카탈로그를 DB로 이전
2. **에너지 모듈 분리** — `energy.py`에 문헌 모델/수식을 옮기고, 화면 라벨은 유지
3. **업로드 추론** — 갤러리 밖 이미지를 받아 같은 CNN/AE 파이프라인 실행
4. **Agent 고도화** — 로컬 도구 호출은 유지한 채 LLM으로 문장만 생성하거나, 근거 인용을 강화
5. **운영 고도화** — 사이트/스트링 계층, 정비 티켓, 이력

어떤 단계를 가든 **탐지와 에너지를 한 숫자로 섞지 않는 원칙**은 유지한다.
