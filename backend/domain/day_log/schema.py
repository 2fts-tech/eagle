from typing import Annotated

from pydantic import BaseModel, Field

DrumNumber = Annotated[int, Field(ge=0, le=2_147_483_647)]
Hours = Annotated[float, Field(ge=0, allow_inf_nan=False)]


class InspectionCreate(BaseModel):
    left: DrumNumber
    right: DrumNumber
    hours: Hours


class SignOnCreate(BaseModel):
    trainee_sn: str | None


class FinishCreate(BaseModel):
    hours: Hours
