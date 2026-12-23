"""Money arithmetic in whole pence. Prices are stored as floats, so never truncate (int(19.99 * 100) == 1998)."""
from decimal import ROUND_HALF_UP, Decimal


def to_pence(amount: float | int | None) -> int:
    return int((Decimal(str(amount or 0)) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def to_pounds(pence: int) -> float:
    return float(Decimal(pence) / 100)


def percent_of(amount: float | int | None, percentage: float) -> float:
    """`percentage` % of a pound amount, rounded to the nearest penny."""
    pence = (Decimal(to_pence(amount)) * Decimal(str(percentage)) / 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    return to_pounds(int(pence))
