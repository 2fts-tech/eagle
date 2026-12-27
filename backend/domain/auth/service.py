import os

from core.errors import Forbidden, NotFound
from core.principal import Principal
from domain.day_log.entities import DayLog
from domain.repositories import Repos
from domain.user.entities import User
from domain.winch.entities import Winch


class AuthorizationService:
    """Checks what a signed-in user may do. Other services call it inside their transactions."""

    async def winch(self, repos: Repos, principal: Principal, winch_id: int) -> Winch:
        return await self._check_winch(repos, principal, await repos.winches.get(winch_id))

    async def lock_winch(self, repos: Repos, principal: Principal, winch_id: int) -> Winch:
        """Like winch, but first waits for any other transaction holding this winch to finish."""
        return await self._check_winch(repos, principal, await repos.winches.lock(winch_id))

    async def _check_winch(self, repos: Repos, principal: Principal, winch: Winch | None) -> Winch:
        if winch is None:
            raise NotFound("Winch not found")
        if principal.bypass_authorization:
            return winch
        user = await repos.users.get(principal.operator_sn) if principal.operator_sn else None
        if user is None or not (user.squadron_id == winch.squadron_id == principal.squadron_id):
            raise Forbidden("Operator is not authorized for this winch")
        return winch

    async def user(self, repos: Repos, principal: Principal, operator_sn: str) -> User:
        user = await repos.users.get(operator_sn)
        if user is None:
            raise NotFound("Operator not found")
        if principal.bypass_authorization:
            return user
        if user.service_no != principal.operator_sn:
            raise Forbidden("Operator does not match the authenticated user")
        return self._check_squadron(principal, user)

    async def launch_operator(
        self, repos: Repos, principal: Principal, operator_sn: str, sign_on: DayLog | None
    ) -> User:
        """Check the operator a launch is recorded under.

        `sign_on` is the latest one to the winch today, and it decides: only the operator who
        made it may record launches, under their own number or that sign-on's
        trainee. Anyone it replaced, operator or trainee, is refused. Before
        anyone signs on, the signed-in operator may record under their own
        number only.
        """
        if principal.bypass_authorization:
            return await self.user(repos, principal, operator_sn)
        if sign_on is not None and sign_on.operator_sn != principal.operator_sn:
            raise Forbidden("Another operator has signed on to this winch")
        if operator_sn == principal.operator_sn:
            return await self.user(repos, principal, operator_sn)
        user = await repos.users.get(operator_sn)
        if user is None:
            raise NotFound("Operator not found")
        if sign_on is None or operator_sn != sign_on.trainee:
            raise Forbidden("Operator does not match the authenticated user")
        return self._check_squadron(principal, user)

    def _check_squadron(self, principal: Principal, user: User) -> User:
        if user.squadron_id != principal.squadron_id:
            raise Forbidden("Operator is outside your authorized squadron")
        return user

    def require_admin(self, principal: Principal) -> None:
        listed = os.getenv("ADMIN_OPERATOR_SERVICE_NOS", "").split(",")
        admins = {service_no.strip() for service_no in listed if service_no.strip()}
        if principal.operator_sn not in admins:
            raise Forbidden("Administrator access is required")
