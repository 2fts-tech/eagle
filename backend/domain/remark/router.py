from fastapi import APIRouter, Depends, status

from auth import Principal, get_current_principal
from dependencies import get_remark_service
from domain.remark.schema import RemarkCreate, RemarkView
from domain.remark.service import RemarkService

router = APIRouter(
    prefix="/winches/{winch_id}/remarks", tags=["remarks"], dependencies=[Depends(get_current_principal)]
)


@router.post("", response_model=RemarkView, status_code=status.HTTP_201_CREATED)
async def add_remark(
    winch_id: int,
    payload: RemarkCreate,
    remarks: RemarkService = Depends(get_remark_service),
    principal: Principal = Depends(get_current_principal),
):
    return await remarks.add(principal, winch_id, payload)
