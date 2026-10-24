from fastapi import APIRouter, FastAPI, status
from fastapi.responses import JSONResponse

from app.config import settings

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="Internal AI microservice for HealthDastaan (Crisis Detection, Intake & RAG)",
)

v1_router = APIRouter(prefix="/v1")


@app.get("/health", tags=["Health"])
async def health_check():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "llm_model": settings.LLM_MODEL,
        "embedding_model": settings.EMBEDDING_MODEL,
    }


@v1_router.post("/crisis-check", tags=["Crisis Check"])
async def crisis_check():
    return JSONResponse(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        content={
            "statusCode": 501,
            "errorCode": "NOT_IMPLEMENTED",
            "message": "Crisis check model inference is not yet implemented (skeleton).",
        },
    )


@v1_router.post("/intake", tags=["Intake"])
async def intake():
    return JSONResponse(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        content={
            "statusCode": 501,
            "errorCode": "NOT_IMPLEMENTED",
            "message": "Patient intake assessment model is not yet implemented (skeleton).",
        },
    )


@v1_router.post("/recommend", tags=["Recommendations"])
async def recommend():
    return JSONResponse(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        content={
            "statusCode": 501,
            "errorCode": "NOT_IMPLEMENTED",
            "message": "RAG recommendation pipeline is not yet implemented (skeleton).",
        },
    )


app.include_router(v1_router)
