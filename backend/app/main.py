from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.routers import agent, optimize, panels, safety

GALLERY_DIR = (
    Path(__file__).resolve().parents[1] / "ml" / "solarops_model" / "demo_images"
)

app = FastAPI(
    title="SolarOps-ai",
    description="Thermal-fault inference plus simulated maintenance optimization.",
    version="0.2.0",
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
app.include_router(safety.router, prefix="/api")
app.mount("/demo-gallery", StaticFiles(directory=GALLERY_DIR), name="demo_gallery")


@app.get("/")
def root() -> dict:
    return {"service": "SolarOps-ai", "docs": "/docs"}
