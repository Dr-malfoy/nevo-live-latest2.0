import gradio as gr
import uvicorn
from api import app as fastapi_app

# Minimal status interface for Hugging Face Gradio health checks
with gr.Blocks(title="MovieBox 1080p Stream API") as demo:
    gr.Markdown("""
    # 🎬 MovieBox 1080p Stream API
    ### Status: Online 24/7 (Running)
    
    This Space is serving your movie and series streaming website.
    
    **Available Endpoints:**
    - `GET /search?q={query}`
    - `GET /detail?id={subject_id}`
    - `GET /streams?id={subject_id}&season=1&episode=1`
    - `GET /episodes?id={subject_id}`
    """)

# Mount Gradio dashboard into FastAPI
app = gr.mount_gradio_app(fastapi_app, demo, path="/")

if __name__ == "__main__":
    uvicorn.run("app:app", host="0.0.0.0", port=7860, reload=False)
