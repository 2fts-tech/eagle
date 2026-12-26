from datetime import date

from fastapi import APIRouter, Depends

from auth import Principal, get_current_principal
from dependencies import get_winch_service
from domain.winch.schema import BroughtForwardInfoResponse, WinchExport
from domain.winch.service import WinchService

router = APIRouter(tags=["winches"], dependencies=[Depends(get_current_principal)])


@router.get("/winches/{winch_id}/export", response_model=WinchExport)
async def export_day(
    winch_id: int,
    day: date,
    winches: WinchService = Depends(get_winch_service),
    principal: Principal = Depends(get_current_principal),
):
    return await winches.export(principal, winch_id, day)


@router.get("/winch/{winch_id}/bf_info", response_model=BroughtForwardInfoResponse)
async def get_bf_info(
    winch_id: int,
    day: date,
    winches: WinchService = Depends(get_winch_service),
    principal: Principal = Depends(get_current_principal),
):
    return await winches.brought_forward(principal, winch_id, day)
