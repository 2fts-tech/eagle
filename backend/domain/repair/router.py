from uuid import UUID

from fastapi import APIRouter, Depends, status

from auth import Principal, get_current_principal
from dependencies import get_repair_service
from domain.repair.schema import RepairCreate, RepairDetail, RepairView, SignatureCreate
from domain.repair.service import RepairService

router = APIRouter(
    prefix="/winches/{winch_id}/repairs", tags=["repairs"], dependencies=[Depends(get_current_principal)]
)


@router.post("", response_model=RepairView, status_code=status.HTTP_201_CREATED)
async def add_repair(
    winch_id: int,
    payload: RepairCreate,
    repairs: RepairService = Depends(get_repair_service),
    principal: Principal = Depends(get_current_principal),
):
    return await repairs.add(principal, winch_id, payload)


@router.get("/{repair_id}", response_model=RepairDetail)
async def get_repair(
    winch_id: int,
    repair_id: UUID,
    repairs: RepairService = Depends(get_repair_service),
    principal: Principal = Depends(get_current_principal),
):
    return await repairs.get(principal, winch_id, str(repair_id))


@router.post("/{repair_id}/signatures", response_model=RepairView)
async def sign_repair(
    winch_id: int,
    repair_id: UUID,
    payload: SignatureCreate,
    repairs: RepairService = Depends(get_repair_service),
    principal: Principal = Depends(get_current_principal),
):
    return await repairs.sign(principal, winch_id, str(repair_id), payload.role)


@router.delete("/{repair_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_repair(
    winch_id: int,
    repair_id: UUID,
    repairs: RepairService = Depends(get_repair_service),
    principal: Principal = Depends(get_current_principal),
):
    await repairs.delete(principal, winch_id, str(repair_id))
