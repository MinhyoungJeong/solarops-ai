# SolarOps AI

SolarOps AI 저해상도 열화상 결함 오분류 분석과 불확실성기반 신뢰성 진단 시스템(쏠라팀)

백엔드는 FastAPI, 프론트엔드는 Next.js입니다. 백엔드와 프론트엔드는 터미널을 하나씩 열어서 같이 켜 둡니다.

## 준비

- Windows 10 이상
- Python 3.9–3.12
- Node.js 18.17 이상

### 모델 가중치

화면에서 모델을 사용해 추론하려면 아래 파일을 받아 `backend\ml\solarops_model\E0_best.pt`로 저장합니다. 용량 때문에 저장소에는 들어 있지 않습니다.

- 모델 가중치 `E0_best.pt` (Swin-Tiny, 시드 42): https://drive.google.com/file/d/1n0tNA0O4aXgRxh7TyhUj268lpv4qV-tE/view?usp=sharing

이 파일이 없으면 서버는 그대로 켜지고, 패널 진단은 `backend\ml\solarops_model\demo_manifest.csv`에 저장해 둔 시연 결과를 사용합니다.

### 사용 데이터

아래 원본 전체를 내려받을 필요는 없습니다. 시연에 쓰는 일부만 저장소에 들어 있습니다. 세 데이터는 서로 다른 출처이며 같은 설비 데이터는 아니지만 가상 시뮬레이션을 위해 사용하였습니다.

**InfraredSolarModules** (Raptor Maps, 2020, 20,000장, MIT License)

- https://github.com/RaptorMaps/InfraredSolarModules
- 열화상 학습 원본입니다. 시연 이미지 14장이 `backend\ml\solarops_model\demo_images`에 있습니다.

**PV-Fault-DS226** (2026, 226,175개 레코드, CC BY 4.0)

- https://doi.org/10.5281/zenodo.19259504
- 전압, 전류, 전력, 온도, 일사량. 결함 유형은 정상, 단락, 개방회로, 열화, 부분 음영입니다.
- 원본 CSV 전체는 넣지 않았습니다. 시연에 쓰는 행만 `backend\ml\scenarios\ds226_rows.json`에 있습니다.

**Photovoltaic DC Arc Faults Dataset** (2025, CC BY 4.0)

- https://zenodo.org/records/14804124
- DOI: https://doi.org/10.5281/zenodo.14804124
- Aditi Abhijit Bongale, Felix Kulenkampff, Lennart Oswald Purucker. University of Freiburg, Fraunhofer Institute for Solar Energy Systems.
- 원본 전체는 넣지 않았습니다. 시연에 쓰는 62.5ms 구간 5개만 `backend\ml\scenarios\arc_windows_5.json`에 있습니다.

SQLite 데이터베이스는 백엔드를 처음 실행할 때 `backend\data\solarops.db`로 만들어집니다. 따로 설치하지 않습니다.

## 백엔드, 최초 1회

PowerShell에서 저장소 루트로 이동한 뒤 실행합니다.

```powershell
cd backend
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000 --reload-exclude .venv
```

`py` 명령이 없으면 `py -3` 대신 `python`을 사용합니다.

`Activate.ps1` 실행이 막히면, 그 터미널에서만 아래를 실행한 뒤 다시 활성화합니다.

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
```

명령 프롬프트(cmd)라면 활성화 명령만 `.\.venv\Scripts\activate.bat`입니다.

`pip install`은 PyTorch를 포함하므로 시간이 걸립니다. 사용하는 버전은 `backend\requirements.txt`의 `torch==2.8.0`, `timm==1.0.30`입니다.

## 백엔드, 두 번째부터

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --port 8000 --reload-exclude .venv
```

## 프론트엔드, 최초 1회

다른 터미널에서 실행합니다.

```powershell
cd frontend
copy ..\.env.example .env.local
npm install
npm run dev
```

`npm install`은 `frontend\package-lock.json`에 고정된 버전을 설치합니다.

`.env.local`에서 필요한 값은 아래 한 줄입니다.

```
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

`.env.example`을 복사하면 이 값이 이미 들어 있습니다. 같은 파일의 Supabase 항목은 비워 둡니다. 기상청 API 키(`KMA_WEATHER_API_KEY`)는 보안상 저장소에 넣지 않았고, 최종보고서 6. 소스 공유 정보에 있습니다. 키가 없으면 날씨만 표시되지 않습니다.

## 프론트엔드, 두 번째부터

```powershell
cd frontend
npm run dev
```

## 접속

- 웹: http://localhost:3000
- API 문서: http://localhost:8000/docs

로그인 화면에서는 이메일과 비밀번호에 아무 값이나 입력하면 대시보드로 이동합니다.
