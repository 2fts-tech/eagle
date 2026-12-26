from datetime import date

from fastapi import APIRouter, Depends, status

from auth import Principal, get_current_principal
from dependencies import get_launch_service
from domain.launch.schema import (
    LaunchCreate,
    LaunchRead,
    LaunchView,
    RemarkCreate,
    RepairCreate,
    LaunchCorrectionCreate,
)
from domain.launch.service import LaunchService

router = APIRouter(tags=["launches"], dependencies=[Depends(get_current_principal)])


@router.post("/launches", response_model=LaunchRead, status_code=status.HTTP_201_CREATED)
async def create_launch(
    payload: LaunchCreate,
    launches: LaunchService = Depends(get_launch_service),
    principal: Principal = Depends(get_current_principal),
):
    return await launches.create_launch(principal, payload)


@router.post("/launches/corrections", response_model=list[LaunchRead], status_code=status.HTTP_201_CREATED)
async def create_launch_correction(
    payload: LaunchCorrectionCreate,
    launches: LaunchService = Depends(get_launch_service),
    principal: Principal = Depends(get_current_principal),
):
    return await launches.create_corrections(principal, payload)


@router.delete("/launches/{launch_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_launch(
    launch_id: int,
    launches: LaunchService = Depends(get_launch_service),
    principal: Principal = Depends(get_current_principal),
):
    await launches.delete(principal, launch_id)


@router.post(
    "/winches/{winch_id}/launches/{launch_id}/remarks", response_model=LaunchView, status_code=status.HTTP_201_CREATED
)
async def add_remark(
    winch_id: int,
    launch_id: int,
    payload: RemarkCreate,
    launches: LaunchService = Depends(get_launch_service),
    principal: Principal = Depends(get_current_principal),
):
    return LaunchView.of(await launches.add_remark(principal, winch_id, launch_id, payload))


@router.post(
    "/winches/{winch_id}/launches/{launch_id}/repairs", response_model=LaunchView, status_code=status.HTTP_201_CREATED
)
async def add_repair(
    winch_id: int,
    launch_id: int,
    payload: RepairCreate,
    launches: LaunchService = Depends(get_launch_service),
    principal: Principal = Depends(get_current_principal),
):
    return LaunchView.of(await launches.add_repair(principal, winch_id, launch_id, payload))


@router.get("/launches", response_model=list[LaunchRead])
async def get_launches(
    winch_id: int,
    day: date,
    launches: LaunchService = Depends(get_launch_service),
    principal: Principal = Depends(get_current_principal),
):
    """All launches for a winch on a given date (?winch_id=N&day=YYYY-MM-DD)."""
    return await launches.list_for_day(principal, winch_id, day)
