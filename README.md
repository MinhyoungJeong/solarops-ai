# SolarOps AI

태양광 패널 열화상 이상탐지 → 발전영향 시뮬레이션 → 유지보수 시간제약 최적화 → AI Agent로 이어지는 의사결정 지원 웹 서비스.

탐지(CNN / LCO-CNN / AutoEncoder)는 `backend/ml/models`의 학습 가중치로 실제 추론합니다. 발전량·정비시간은 문헌 기반 시뮬레이션이며, 화면에도 그렇게 표시합니다. Supabase는 이후 단계에서 붙입니다.

## 레포 구조

```
solarops-ai/
├── backend/     # FastAPI mock API (Supabase 미연동)
├── frontend/    # Next.js 14 App Router + TypeScript + Tailwind
├── data/        # 원본 데이터셋 (별도 다운로드)
└── docs/        # 제안서, 발표자료
```

## 프론트 목업 화면

| 경로 | 내용 |
|---|---|
| `/` | 랜딩 Hero + Get started |
| `/login` | 이메일/비밀번호 로그인 UI (아직 Auth 미연동) |
| `/dashboard` | 현황 stat 카드 + 패널 목록 |
| `/dashboard/[panelId]` | 패널 상세 (시뮬레이션 라벨 포함) |
| `/dashboard/agent` | Agent 채팅 목업 |

대시보드·패널 상세·Agent는 `NEXT_PUBLIC_API_BASE_URL`의 FastAPI(`GET /api/panels`, `GET /api/panels/{id}`, `POST /api/optimize`, `POST /api/agent/query`)를 호출합니다. 열화상 원본은 `/demo-gallery/*.jpg`로 제공합니다.

## 로컬 실행

프론트와 백엔드를 같이 켭니다. `frontend/.env.local`에 `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000`이 있어야 합니다.

```bash
cd frontend
npm install
npm run dev
```

브라우저에서 [http://localhost:3000](http://localhost:3000)을 엽니다.

백엔드 (Python 3.9–3.12 권장. 시스템 Python 3.14에는 TensorFlow 휠이 없습니다):

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000 --reload-exclude '.venv'
```

브라우저에서 [http://localhost:8000/docs](http://localhost:8000/docs)를 열거나, `GET /api/panels` 등을 curl로 확인합니다.

로그인 화면에서 아무 이메일/비밀번호나 입력하면 대시보드로 이동합니다. 실제 인증은 이후 Supabase Auth 단계에서 연결합니다.
