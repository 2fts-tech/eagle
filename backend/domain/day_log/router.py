from fastapi import APIRouter, Depends

from auth import Principal, get_current_principal
from dependencies import get_day_log_service
from domain.day_log.schema import FinishCreate, InspectionCreate, SignOnCreate
from domain.day_log.service import DayLogService
from domain.winch.schema import Today

router = APIRouter(prefix="/winches/{winch_id}", tags=["day-log"], dependencies=[Depends(get_current_principal)])


@router.post("/inspection", response_model=Today)
async def sign_inspection(
    winch_id: int,
    payload: InspectionCreate,
    day_logs: DayLogService = Depends(get_day_log_service),
    principal: Principal = Depends(get_current_principal),
):
    return await day_logs.sign_inspection(principal, winch_id, payload)


@router.post("/sign-on", response_model=Today)
async def sign_on(
    winch_id: int,
    payload: SignOnCreate,
    day_logs: DayLogService = Depends(get_day_log_service),
    principal: Principal = Depends(get_current_principal),
):
    return await day_logs.sign_on(principal, winch_id, payload)


@router.post("/cable-check", response_model=Today)
async def sign_cable_check(
    winch_id: int,
    day_logs: DayLogService = Depends(get_day_log_service),
    principal: Principal = Depends(get_current_principal),
):
    return await day_logs.sign_cable_check(principal, winch_id)


@router.post("/finish", response_model=Today)
async def finish(
    winch_id: int,
    payload: FinishCreate,
    day_logs: DayLogService = Depends(get_day_log_service),
    principal: Principal = Depends(get_current_principal),
):
    return await day_logs.finish(principal, winch_id, payload)
