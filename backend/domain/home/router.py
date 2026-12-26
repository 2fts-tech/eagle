from fastapi import APIRouter, Depends

from auth import Principal, get_refreshed_principal
from dependencies import get_home_service
from domain.home.schema import Home
from domain.home.service import HomeService

router = APIRouter(tags=["home"])


@router.get("/home", response_model=Home)
async def get_home(
    home: HomeService = Depends(get_home_service),
    principal: Principal = Depends(get_refreshed_principal),
):
    return await home.get(principal)
