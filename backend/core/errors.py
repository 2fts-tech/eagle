"""Errors a service raises when it refuses a request.

The message is shown to the caller. main.py picks the HTTP status, so services
need to know nothing about HTTP.
"""


class DomainError(Exception):
    """Raise one of the subclasses below, not this."""


class NotFound(DomainError):
    pass


class Forbidden(DomainError):
    pass


class RuleViolation(DomainError):
    """The request is allowed, but breaks a rule such as "the day is finished"."""


class Conflict(DomainError):
    """The request no longer fits the state of the day, usually because the app is showing an old one."""


class ServiceUnavailable(DomainError):
    """An outside service, such as Clerk, did not answer properly."""


class DatabaseUnavailable(Exception):
    """The database did not answer in time, or saves kept clashing. Not a refusal, so not a DomainError."""
