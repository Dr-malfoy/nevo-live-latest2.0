import os
from pathlib import Path
from typing import Any, Optional

import cv2
import numpy as np
from fastapi import FastAPI, File, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from download_models import MODELS_DIR, download_models

YUNET_PATH = MODELS_DIR / "face_detection_yunet_2023mar.onnx"
SFACE_PATH = MODELS_DIR / "face_recognition_sface_2021dec.onnx"

YUNET_SCORE_THRESHOLD = float(os.environ.get("YUNET_SCORE_THRESHOLD", "0.75"))
YUNET_NMS_THRESHOLD = float(os.environ.get("YUNET_NMS_THRESHOLD", "0.30"))
EMBEDDING_DIM = 128

app = FastAPI(
    title="Navo Live SFace AI Microservice",
    version="2.0.0",
    description="Lightweight OpenCV YuNet + SFace 128D face embedding extractor (~37MB total).",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_recognizer: Optional[Any] = None


def _ensure_models_exist() -> None:
    if not YUNET_PATH.exists() or not SFACE_PATH.exists():
        download_models()


def _get_recognizer() -> Any:
    global _recognizer
    _ensure_models_exist()
    if _recognizer is None:
        _recognizer = cv2.FaceRecognizerSF.create(str(SFACE_PATH), "")
    return _recognizer


@app.on_event("startup")
def startup_load_models() -> None:
    """Verify YuNet + SFace ONNX weights exist and warm up SFace recognizer."""
    _ensure_models_exist()
    _get_recognizer()


@app.get("/health")
def health() -> dict[str, Any]:
    yunet_ready = YUNET_PATH.exists() and YUNET_PATH.stat().st_size > 10_000
    sface_ready = SFACE_PATH.exists() and SFACE_PATH.stat().st_size > 10_000
    return {
        "status": "ok",
        "engine": "opencv-yunet-sface",
        "dimension": EMBEDDING_DIM,
        "ready": bool(yunet_ready and sface_ready and _recognizer is not None),
    }


def _normalize_vector(vec: np.ndarray) -> np.ndarray:
    norm = float(np.linalg.norm(vec))
    if norm <= 1e-12:
        return vec
    return vec / norm


@app.post("/extract-embedding")
async def extract_embedding(
    file: Optional[UploadFile] = File(default=None),
    selfie: Optional[UploadFile] = File(default=None),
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

    # Cap excessive resolution cleanly while preserving aspect ratio for low RAM usage
    height, width = bgr_img.shape[:2]
    max_dim = max(height, width)
    if max_dim > 1280:
        scale = 1280.0 / float(max_dim)
        bgr_img = cv2.resize(
            bgr_img,
            (max(1, int(width * scale)), max(1, int(height * scale))),
            interpolation=cv2.INTER_AREA,
        )
        height, width = bgr_img.shape[:2]

    _ensure_models_exist()
    detector = cv2.FaceDetectorYN.create(
        str(YUNET_PATH),
        "",
        (width, height),
        YUNET_SCORE_THRESHOLD,
        YUNET_NMS_THRESHOLD,
        5000,
    )
    detector.setInputSize((width, height))
    _, faces = detector.detect(bgr_img)

    num_faces = 0 if faces is None else int(faces.shape[0])
    if num_faces == 0:
        return JSONResponse(
            status_code=400,
            content={
                "status": "error",
                "code": "NO_FACE",
                "message": "No human face detected in the selfie. Please ensure good lighting and try again.",
            },
        )

    if num_faces > 1:
        return JSONResponse(
            status_code=400,
            content={
                "status": "error",
                "code": "MULTIPLE_FACES",
                "message": "Multiple faces detected. Only one person is allowed in the frame.",
            },
        )

    face = faces[0]
    det_score = float(face[-1]) if len(face) > 0 else 1.0

    recognizer = _get_recognizer()
    aligned_crop = recognizer.alignCrop(bgr_img, face)
    raw_feature = recognizer.feature(aligned_crop)
    if raw_feature is None or raw_feature.size == 0:
        return JSONResponse(
            status_code=400,
            content={
                "status": "error",
                "code": "EMBEDDING_FAILED",
                "message": "Could not extract facial features. Please try again.",
            },
        )

    flat_vec = np.asarray(raw_feature, dtype=np.float32).reshape(-1)
    if flat_vec.shape[0] != EMBEDDING_DIM or not np.all(np.isfinite(flat_vec)):
        return JSONResponse(
            status_code=500,
            content={
                "status": "error",
                "code": "INVALID_EMBEDDING",
                "message": "Unexpected face embedding format.",
            },
        )

    norm_val = float(np.linalg.norm(flat_vec))
    if norm_val <= 1e-12:
        return JSONResponse(
            status_code=400,
            content={
                "status": "error",
                "code": "EMBEDDING_FAILED",
                "message": "Face image quality is too poor. Please try again in better lighting.",
            },
        )

    emb_vec = _normalize_vector(flat_vec)
    return {
        "status": "ok",
        "embedding": [float(x) for x in emb_vec.tolist()],
        "dimension": EMBEDDING_DIM,
        "detScore": round(det_score, 4),
    }


if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("PORT", os.environ.get("FACE_SERVICE_PORT", "8001")))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)
