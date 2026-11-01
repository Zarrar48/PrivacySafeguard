from fastapi import Response

from app.services.results import DownloadPayload


def download_response(payload: DownloadPayload) -> Response:
    return Response(
        content=payload.data,
        media_type=payload.media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{payload.filename}"',
            "Cache-Control": "no-store",
        },
    )
