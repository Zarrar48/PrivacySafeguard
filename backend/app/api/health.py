from fastapi import APIRouter

from app import __version__
from app.api.deps import ContainerDep

router = APIRouter(tags=["health"])


@router.get("/health")
async def health(container: ContainerDep) -> dict[str, str]:
    mode = "hosted" if container.settings.hosted else "local"
    return {"status": "ok", "version": __version__, "mode": mode}
