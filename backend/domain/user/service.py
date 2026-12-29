from collections.abc import Awaitable, Callable
from dataclasses import replace

from core.errors import Forbidden, NotFound
from core.principal import Principal
from database.firestore import TransactionRunner
from domain.repositories import Repos
from domain.user.entities import NewUser, User
from domain.user.identity import ClerkProfile
from domain.user.schema import Initials


class UserService:
    def __init__(
        self,
        tx: TransactionRunner[Repos],
        fetch_clerk_profile: Callable[[str], Awaitable[ClerkProfile]],
    ):
        self._tx = tx
        self._fetch_clerk_profile = fetch_clerk_profile

    async def resolve(self, subject: str) -> User:
        """The user for a Clerk login, as last saved here. Clerk is asked only about a new one."""
        user = await self._tx.read(lambda repos: self._find(repos, subject))
        return user or await self.refresh(subject)

    async def refresh(self, subject: str) -> User:
        """Add or update the user for a Clerk login from their Clerk profile."""
        profile = await self._fetch_clerk_profile(subject)
        return await self._tx.run(lambda repos: self._link(repos, subject, profile))

    async def initials(self, principal: Principal, service_no: str) -> Initials:
        """Someone in the caller's squadron. The refusal does not say whether the number exists elsewhere."""
        user = await self._tx.read(lambda repos: repos.users.get(service_no))
        if user is None or user.squadron_id != principal.squadron_id:
            raise NotFound("No one in your squadron has that number. Check it.")
        return Initials(initials="".join(f"{name[0]}." for name in user.name.upper().split()))

    async def _find(self, repos: Repos, subject: str) -> User | None:
        users = await repos.users.list_by_auth_subject(subject)
        if len(users) > 1:
            raise Forbidden("More than one user is linked to this login. Ask an administrator to fix it.")
        return users[0] if users else None

    async def _link(self, repos: Repos, subject: str, profile: ClerkProfile) -> User:
        if not await repos.squadrons.exists(profile.squadron_id):
            raise Forbidden("Operator's squadron is not configured")

        linked = await self._find(repos, subject)
        holder = await repos.users.get(profile.service_no)
        if holder is not None and (linked is None or holder.service_no != linked.service_no):
            raise Forbidden("Operator service number is already linked to another identity")

        if linked is None:
            return await repos.users.add(NewUser(
                service_no=profile.service_no,
                auth_subject=subject,
                name=profile.name,
                squadron_id=profile.squadron_id,
            ))
        if linked.service_no != profile.service_no:
            raise Forbidden("Provider operator number does not match the linked identity")

        updated = replace(linked, name=profile.name, squadron_id=profile.squadron_id)
        # Usually nothing has changed, and writing anyway would make requests from this user clash.
        if updated != linked:
            await repos.users.update_identity(
                linked.service_no, name=profile.name, squadron_id=profile.squadron_id,
            )
        return updated
