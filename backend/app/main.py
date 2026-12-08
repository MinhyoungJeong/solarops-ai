from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.routers import agent, panels, safety

GALLERY_DIR = (
    Path(__file__).resolve().parents[1] / "ml" / "solarops_model" / "demo_images"
)
LEGACY_GALLERY_DIR = Path(__file__).resolve().parents[1] / "ml" / "demo_gallery"

app = FastAPI(
    title="SolarOps-ai",
    description="Thermal-fault inference and safety inspection worklist.",
    version="0.2.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(panels.router, prefix="/api")
app.include_router(agent.router, prefix="/api")
app.include_router(safety.router, prefix="/api")
app.mount("/demo-gallery", StaticFiles(directory=GALLERY_DIR), name="demo_gallery")
app.mount("/legacy-gallery", StaticFiles(directory=LEGACY_GALLERY_DIR), name="legacy_gallery")


@app.get("/")
def root() -> dict:
    return {"service": "SolarOps-ai", "docs": "/docs"}
