# SolarOps AI

태양광 패널 열화상 이상탐지 → 발전영향 시뮬레이션 → 유지보수 시간제약 최적화 → AI Agent로 이어지는 의사결정 지원 웹 서비스.

현재는 1~4단계(레포 구조, 프론트 목업, 백엔드 목 API, 프론트-백엔드 연결)까지 반영되어 있습니다. Supabase는 이후 단계에서 붙입니다.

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

대시보드·패널 상세·Agent는 `NEXT_PUBLIC_API_BASE_URL`의 FastAPI 목 API(`GET /api/panels`, `GET /api/panels/{id}`, `POST /api/optimize`, `POST /api/agent/query`)를 호출합니다.

## 로컬 실행

프론트와 백엔드를 같이 켭니다. `frontend/.env.local`에 `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000`이 있어야 합니다.

```bash
cd frontend
npm install
npm run dev
```

브라우저에서 [http://localhost:3000](http://localhost:3000)을 엽니다.

백엔드 목 API:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

브라우저에서 [http://localhost:8000/docs](http://localhost:8000/docs)를 열거나, `GET /api/panels` 등을 curl로 확인합니다.

로그인 화면에서 아무 이메일/비밀번호나 입력하면 대시보드로 이동합니다. 실제 인증은 이후 Supabase Auth 단계에서 연결합니다.
