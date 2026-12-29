"""Отчёт о движении денежных средств и сверка кассовой книги.

Демонстрационный пример на вымышленных данных за один период.
Запуск на Python 3.10+ командой python cash_report_demo.py
"""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from decimal import Decimal


@dataclass(frozen=True)
class Payment:
    document: str
    day: date
    amount: Decimal  # Приход положительный, расход отрицательный.


def cash_flow(payments: list[Payment], opening: Decimal) -> dict[str, Decimal]:
    income = sum((p.amount for p in payments if p.amount > 0), Decimal(0))
    expense = sum((-p.amount for p in payments if p.amount < 0), Decimal(0))
    return {
        "Начальный остаток": opening,
        "Приход": income,
        "Расход": expense,
        "Конечный остаток": opening + income - expense,
    }


def group_by_document(payments: list[Payment]) -> dict[str, list[Payment]]:
    # Сохраняем все строки, чтобы повторный номер не затёр первую запись.
    groups = defaultdict(list)
    for payment in payments:
        groups[payment.document].append(payment)
    return groups


def reconcile(records: list[Payment], cashbook: list[Payment]) -> list[str]:
    expected = group_by_document(records)
    actual = group_by_document(cashbook)
    issues = []

    for document in sorted(expected.keys() | actual.keys()):
        left = expected.get(document, [])
        right = actual.get(document, [])

        for rows, source in [(left, "в учёте"), (right, "в кассовой книге")]:
            if not rows:
                issues.append(f"{document} — нет {source}")
            elif len(rows) > 1:
                issues.append(f"{document} — дубль {source} (записей — {len(rows)})")

        # При неоднозначном совпадении нельзя произвольно выбирать одну строку.
        if len(left) != 1 or len(right) != 1:
            continue

        original, entry = left[0], right[0]
        if original.day != entry.day:
            issues.append(
                f"{document} — дата в учёте {original.day:%d.%m.%Y}, "
                f"в книге {entry.day:%d.%m.%Y}"
            )
        if original.amount != entry.amount:
            difference = entry.amount - original.amount
            issues.append(f"{document} — разница в сумме {difference:+.2f} руб.")

    return issues


def print_report(records: list[Payment], cashbook: list[Payment], opening: Decimal) -> None:
    # В итогах виден эффект каждой записи, включая дубли.
    expected = cash_flow(records, opening)
    actual = cash_flow(cashbook, opening)
    print(f"{'Движение, руб.':<22}{'Учёт':>12}{'Книга':>12}{'Разница':>12}")
    for label, amount in expected.items():
        difference = actual[label] - amount
        print(f"{label:<22}{amount:>12.2f}{actual[label]:>12.2f}{difference:>+12.2f}")

    issues = reconcile(records, cashbook)
    print(f"\nРасхождений по документам — {len(issues)}")
    for issue in issues:
        print(issue)


if __name__ == "__main__":
    first = date(2026, 4, 1)
    second = date(2026, 4, 2)

    records = [
        Payment("ПКО-01", first, Decimal("8000.00")),
        Payment("ПКО-02", first, Decimal("1500.00")),
        Payment("РКО-01", first, Decimal("-700.00")),
        Payment("РКО-02", second, Decimal("-300.00")),
        Payment("РКО-03", second, Decimal("-500.00")),
    ]
    cashbook = [
        Payment("ПКО-01", first, Decimal("8000.00")),
        Payment("ПКО-02", second, Decimal("1800.00")),
        Payment("РКО-01", first, Decimal("-700.00")),
        Payment("РКО-02", second, Decimal("-300.00")),
        Payment("РКО-02", second, Decimal("-300.00")),
        Payment("РКО-04", first, Decimal("-500.00")),
    ]

    # Ошибки компенсируют друг друга. Совпадение остатков их не выявит.
    print_report(records, cashbook, opening=Decimal("2000.00"))
