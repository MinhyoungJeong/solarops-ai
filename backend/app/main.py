from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import agent, optimize, panels

app = FastAPI(
    title="SolarOps-ai",
    description="Mock API for thermal-anomaly operations. Supabase is not wired yet.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(panels.router, prefix="/api")
app.include_router(optimize.router, prefix="/api")
app.include_router(agent.router, prefix="/api")


@app.get("/")
def root() -> dict:
    return {"service": "SolarOps-ai", "docs": "/docs"}
