from google.cloud.firestore import AsyncClient, AsyncTransaction

from domain.day_log.repository import DayRepository
from domain.remark.repository import RemarkRepository
from domain.repair.repository import RepairRepository
from domain.squadron.repository import SquadronRepository
from domain.user.repository import UserRepository
from domain.winch.repository import WinchRepository


class Repos:
    """Every repository, sharing one transaction."""

    def __init__(self, client: AsyncClient, tx: AsyncTransaction):
        self.squadrons = SquadronRepository(client, tx)
        self.users = UserRepository(client, tx)
        self.winches = WinchRepository(client, tx)
        self.days = DayRepository(client, tx)
        self.remarks = RemarkRepository(client, tx)
        self.repairs = RepairRepository(client, tx)
