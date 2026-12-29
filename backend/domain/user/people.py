from collections.abc import Callable, Iterable

from domain.repositories import Repos
from domain.user.schema import Person


async def find_people(
    repos: Repos, squadron_id: str, service_nos: Iterable[str | None]
) -> Callable[[str | None], Person | None]:
    """Look up the people a squadron's records name. Anyone who has left it is named by service number."""
    users = await repos.users.list_by_service_no([service_no for service_no in service_nos if service_no])
    names = {user.service_no: user.name for user in users if user.squadron_id == squadron_id}
    return lambda service_no: (
        Person(service_no=service_no, name=names.get(service_no, service_no)) if service_no else None
    )
