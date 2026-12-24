import os
import urllib.request
from pathlib import Path

MODELS_DIR = Path(__file__).resolve().parent / "models"

MODELS = {
    "face_detection_yunet_2023mar.onnx": (
        "https://github.com/opencv/opencv_zoo/raw/main/models/"
        "face_detection_yunet/face_detection_yunet_2023mar.onnx"
    ),
    "face_recognition_sface_2021dec.onnx": (
        "https://github.com/opencv/opencv_zoo/raw/main/models/"
        "face_recognition_sface/face_recognition_sface_2021dec.onnx"
    ),
}


def download_models() -> dict[str, Path]:
    """Download official OpenCV YuNet & SFace ONNX models locally if missing."""
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    resolved: dict[str, Path] = {}

    for filename, url in MODELS.items():
        dest = MODELS_DIR / filename
        if dest.exists() and dest.stat().st_size > 10_000:
            resolved[filename] = dest
            continue

        tmp_dest = dest.with_suffix(".onnx.tmp")
        print(f"[face-service] Downloading {filename} from {url} ...")
        req = urllib.request.Request(
            url,
            headers={"User-Agent": "NavoLive-FaceService/1.0"},
        )
        with urllib.request.urlopen(req, timeout=120) as resp, open(tmp_dest, "wb") as out:
            while True:
                chunk = resp.read(65536)
                if not chunk:
                    break
                out.write(chunk)

        if tmp_dest.stat().st_size <= 10_000:
            raise RuntimeError(f"Downloaded model {filename} looks invalid/empty.")

        os.replace(tmp_dest, dest)
        print(f"[face-service] Saved {filename} ({dest.stat().st_size / 1024:.1f} KB)")
        resolved[filename] = dest

    return resolved


if __name__ == "__main__":
    download_models()
    print("[face-service] All ONNX models ready.")
