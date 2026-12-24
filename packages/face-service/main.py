import json
import os
from pathlib import Path
from typing import Any, List, Optional

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from insightface.app import FaceAnalysis

BASE_DIR = Path(__file__).resolve().parent
INSIGHTFACE_ROOT = os.environ.get("INSIGHTFACE_HOME", str(BASE_DIR / ".insightface"))
os.environ["INSIGHTFACE_HOME"] = INSIGHTFACE_ROOT
Path(INSIGHTFACE_ROOT).mkdir(parents=True, exist_ok=True)

SIMILARITY_THRESHOLD = float(os.environ.get("FACE_SIMILARITY_THRESHOLD", "0.60"))
DET_SIZE = (640, 640)

app = FastAPI(
    title="Navo Live AI Face Verification Service",
    version="1.0.0",
    description="InsightFace buffalo_l 512D embedding extraction & 1:N cosine duplicate detection.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

face_analyzer: Optional[FaceAnalysis] = None


def get_face_analyzer() -> FaceAnalysis:
    """Lazily initialize and cache the InsightFace buffalo_l FaceAnalysis pipeline."""
    global face_analyzer
    if face_analyzer is None:
        analyzer = FaceAnalysis(
            name="buffalo_l",
            root=INSIGHTFACE_ROOT,
            providers=["CPUExecutionProvider"],
        )
        analyzer.prepare(ctx_id=-1, det_size=DET_SIZE)
        face_analyzer = analyzer
    return face_analyzer


@app.on_event("startup")
def startup_preload_model() -> None:
    """Warm up buffalo_l weights on startup so the first verification request is fast."""
    try:
        get_face_analyzer()
    except Exception as exc:
        print(f"[face-service] Startup model preload warning: {exc}")


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "model": "buffalo_l",
        "threshold": SIMILARITY_THRESHOLD,
        "ready": face_analyzer is not None,
    }


def _normalize_vector(vec: np.ndarray) -> np.ndarray:
    norm = float(np.linalg.norm(vec))
    if norm <= 1e-12:
        return vec
    return vec / norm


def _parse_existing_embeddings(
    raw_json: Optional[str], exclude_user_id: Optional[str]
) -> List[tuple[Optional[str], np.ndarray]]:
    if not raw_json:
        return []
    parsed = json.loads(raw_json)
    if not isinstance(parsed, list):
        return []

    records: List[tuple[Optional[str], np.ndarray]] = []
    for entry in parsed:
        user_id: Optional[str] = None
        raw_vec: Any = entry
        if isinstance(entry, dict):
            user_id = str(entry.get("userId") or entry.get("_id") or "") or None
            raw_vec = entry.get("embedding")
        if exclude_user_id and user_id and user_id == exclude_user_id:
            continue
        if not isinstance(raw_vec, list) or len(raw_vec) != 512:
            continue
        vec = np.asarray(raw_vec, dtype=np.float32)
        norm = float(np.linalg.norm(vec))
        if norm <= 1e-12:
            continue
        records.append((user_id, vec / norm))
    return records


@app.post("/verify-face")
async def verify_face(
    file: Optional[UploadFile] = File(default=None),
    selfie: Optional[UploadFile] = File(default=None),
    existing_embeddings: Optional[str] = Form(default=None),
    exclude_user_id: Optional[str] = Form(default=None),
):
    upload = file or selfie
    if upload is None:
        return JSONResponse(
            status_code=400,
            content={
                "status": "error",
                "code": "MISSING_IMAGE",
                "message": "Selfie image file is required.",
            },
        )

    raw_bytes = await upload.read()
    if not raw_bytes:
        return JSONResponse(
            status_code=400,
            content={
                "status": "error",
                "code": "EMPTY_IMAGE",
                "message": "Uploaded image is empty.",
            },
        )

    np_arr = np.frombuffer(raw_bytes, np.uint8)
    bgr_img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
    if bgr_img is None or bgr_img.size == 0:
        return JSONResponse(
            status_code=400,
            content={
                "status": "error",
                "code": "INVALID_IMAGE",
                "message": "Unable to decode image. Please retake your selfie.",
            },
        )

    analyzer = get_face_analyzer()
    faces = analyzer.get(bgr_img)

    if len(faces) == 0:
        return JSONResponse(
            status_code=400,
            content={
                "status": "error",
                "code": "NO_FACE",
                "message": "No human face detected in the selfie. Please ensure good lighting and try again.",
            },
        )

    if len(faces) > 1:
        return JSONResponse(
            status_code=400,
            content={
                "status": "error",
                "code": "MULTIPLE_FACES",
                "message": "Multiple faces detected. Only one person is allowed in the frame.",
            },
        )

    face = faces[0]
    raw_emb = getattr(face, "normed_embedding", None)
    if raw_emb is None:
        raw_emb = getattr(face, "embedding", None)
    if raw_emb is None:
        return JSONResponse(
            status_code=400,
            content={
                "status": "error",
                "code": "EMBEDDING_FAILED",
                "message": "Could not extract facial features. Please try again.",
            },
        )

    emb_vec = _normalize_vector(np.asarray(raw_emb, dtype=np.float32))
    if emb_vec.shape[0] != 512:
        return JSONResponse(
            status_code=500,
            content={
                "status": "error",
                "code": "INVALID_EMBEDDING_DIM",
                "message": f"Unexpected embedding dimension: {emb_vec.shape[0]}",
            },
        )

    try:
        known_records = _parse_existing_embeddings(existing_embeddings, exclude_user_id)
    except Exception:
        return JSONResponse(
            status_code=400,
            content={
                "status": "error",
                "code": "INVALID_EMBEDDINGS_PAYLOAD",
                "message": "Invalid existing_embeddings format.",
            },
        )

    best_similarity = -1.0
    matched_user_id: Optional[str] = None
    if known_records:
        matrix = np.stack([vec for _, vec in known_records], axis=0)
        similarities = matrix @ emb_vec
        best_idx = int(np.argmax(similarities))
        best_similarity = float(similarities[best_idx])
        if best_similarity > SIMILARITY_THRESHOLD:
            matched_user_id = known_records[best_idx][0]
            return JSONResponse(
                status_code=409,
                content={
                    "status": "duplicate",
                    "similarity": round(best_similarity, 4),
                    "matchedUserId": matched_user_id,
                    "message": "An account already exists with this face.",
                },
            )

    embedding_list = [float(x) for x in emb_vec.tolist()]
    return {
        "status": "unique",
        "embedding": embedding_list,
        "detScore": round(float(getattr(face, "det_score", 1.0)), 4),
        "maxSimilarity": round(best_similarity, 4) if known_records else 0.0,
    }


if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("FACE_SERVICE_PORT", "8001"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)
