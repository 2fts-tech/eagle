"""Builds the services for FastAPI. Tests override get_transaction_runner."""
from fastapi import Depends

from database.firestore import TransactionRunner
from domain.day_log.service import DayLogService
from domain.home.service import HomeService
from domain.launch.service import LaunchService
from domain.remark.service import RemarkService
from domain.repair.service import RepairService
from domain.repositories import Repos
from domain.reset.service import ResetService
from domain.user.identity import fetch_clerk_profile
from domain.user.service import UserService
from domain.winch.service import WinchService

# One for the whole app, because it holds the connection to the database.
_transactions = TransactionRunner(Repos)


def get_transaction_runner() -> TransactionRunner[Repos]:
    return _transactions


def get_user_service(tx: TransactionRunner[Repos] = Depends(get_transaction_runner)) -> UserService:
    return UserService(tx, fetch_clerk_profile)


def get_home_service(tx: TransactionRunner[Repos] = Depends(get_transaction_runner)) -> HomeService:
    return HomeService(tx)


def get_winch_service(tx: TransactionRunner[Repos] = Depends(get_transaction_runner)) -> WinchService:
    return WinchService(tx)


def get_day_log_service(tx: TransactionRunner[Repos] = Depends(get_transaction_runner)) -> DayLogService:
    return DayLogService(tx, WinchService(tx))


def get_launch_service(tx: TransactionRunner[Repos] = Depends(get_transaction_runner)) -> LaunchService:
    return LaunchService(tx)


def get_remark_service(tx: TransactionRunner[Repos] = Depends(get_transaction_runner)) -> RemarkService:
    return RemarkService(tx)


def get_repair_service(tx: TransactionRunner[Repos] = Depends(get_transaction_runner)) -> RepairService:
    return RepairService(tx)


def get_reset_service(tx: TransactionRunner[Repos] = Depends(get_transaction_runner)) -> ResetService:
    return ResetService(tx)
