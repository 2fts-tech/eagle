from fastapi import APIRouter, Depends, HTTPException, status

from auth import Principal, get_current_principal
from dependencies import get_launch_service
from domain.launch.schema import LaunchCreate, LaunchView, RemarkCreate, RepairCreate
from domain.launch.service import LaunchService

router = APIRouter(
    prefix="/winches/{winch_id}/launches", tags=["launches"], dependencies=[Depends(get_current_principal)]
)


@router.post("", response_model=LaunchView, status_code=status.HTTP_201_CREATED)
async def create_launch(
    winch_id: int,
    payload: LaunchCreate,
    launches: LaunchService = Depends(get_launch_service),
    principal: Principal = Depends(get_current_principal),
):
    return LaunchView.of(await launches.create_launch(principal, winch_id, payload))


@router.delete("/{launch_id}", status_code=status.HTTP_204_NO_CONTENT)
async def undo_launch(
    winch_id: int,
    launch_id: int,
    launches: LaunchService = Depends(get_launch_service),
    principal: Principal = Depends(get_current_principal),
):
    await launches.undo(principal, winch_id, launch_id)


# Nothing saves remarks or repairs until #156, so these refuse instead of seeming to work.
@router.post("/{launch_id}/remarks", response_model=LaunchView, status_code=status.HTTP_201_CREATED)
async def add_remark(winch_id: int, launch_id: int, payload: RemarkCreate):
    raise HTTPException(status.HTTP_501_NOT_IMPLEMENTED, "Remarks cannot be saved yet")


@router.post("/{launch_id}/repairs", response_model=LaunchView, status_code=status.HTTP_201_CREATED)
async def add_repair(winch_id: int, launch_id: int, payload: RepairCreate):
    raise HTTPException(status.HTTP_501_NOT_IMPLEMENTED, "Repairs cannot be saved yet")
