from domain.day_log.repository import DayLogRepository
from domain.launch.repository import LaunchRepository
from domain.squadron.repository import SquadronRepository
from domain.user.repository import UserRepository
from domain.winch.repository import WinchRepository


class Repos:
    """Every repository, sharing one database session and so one transaction."""

    def __init__(self, session):
        self.squadrons = SquadronRepository(session)
        self.users = UserRepository(session)
        self.winches = WinchRepository(session)
        self.day_logs = DayLogRepository(session)
        self.launches = LaunchRepository(session)
