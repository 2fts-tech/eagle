from fastapi import APIRouter, Depends

from auth import Principal, get_current_principal
from dependencies import get_user_service
from domain.user.schema import Initials
from domain.user.service import UserService

router = APIRouter(tags=["people"])


# A path, so that a number typed with a slash in it is refused like any other wrong one.
@router.get("/people/{service_no:path}", response_model=Initials)
async def get_initials(
    service_no: str,
    users: UserService = Depends(get_user_service),
    principal: Principal = Depends(get_current_principal),
):
    return await users.initials(principal, service_no)
