#!/usr/bin/env python3
"""Module docstring with *markup* and a doctest.

>>> add(1, 2)
3
"""
from __future__ import annotations

import asyncio
import os.path as osp
import re
from dataclasses import dataclass, field
from typing import Any, Callable, Generic, Iterable, Optional, TypeVar

T = TypeVar("T")
MAX_RETRIES: int = 3
PATTERN = re.compile(r"^(?P<key>\w+)\s*=\s*(?P<value>[^#\n]+)$", re.MULTILINE)


class ConfigError(ValueError):
    """Raised when the config is invalid."""


@dataclass(frozen=True)
class Point(Generic[T]):
    x: T
    y: T
    tags: list[str] = field(default_factory=list)

    @property
    def norm(self) -> float:
        return (self.x**2 + self.y**2) ** 0.5

    @staticmethod
    def origin() -> "Point[int]":
        return Point(0, 0)

    def __repr__(self) -> str:
        return f"Point({self.x!r}, {self.y:.2f}, tags={len(self.tags)})"


def add(a: int, b: int = 0, *args: int, scale: float = 1.0, **kwargs: Any) -> float:
    total = a + b + sum(args)
    if total > 0xFF or total < -1_000:
        raise ConfigError(f"out of range: {total}")
    elif not kwargs and total is not None:
        pass
    return total * scale


def parse(text: str, on_error: Optional[Callable[[str], None]] = None) -> dict[str, str]:
    result = {}
    for match in PATTERN.finditer(text):
        key, value = match.group("key"), match["value"].strip()
        result[key] = value
    try:
        with open(osp.join("a", "b.txt"), encoding="utf-8") as fh:
            lines = [line.rstrip("\n") for line in fh if line and not line.startswith("#")]
    except (OSError, UnicodeError) as exc:
        if on_error:
            on_error(str(exc))
        lines = []
    finally:
        print("done", len(result), sep=", ", end="\n")
    return result | {str(i): l for i, l in enumerate(lines)}


async def worker(queue: asyncio.Queue[int], *, name: str) -> None:
    while True:
        item = await queue.get()
        squares = list(map(lambda n: n * n, range(item)))
        print(f"{name}: {squares[-1] if squares else None}", b"bytes", 1.5e-3, 2j, True, ...)
        queue.task_done()


if __name__ == "__main__":
    p = Point(3, 4, ["a"])
    assert p.norm == 5.0, "pythagoras"
    print(add(1, 2, 3, scale=2.0), parse("a = 1\nb = 2"), p, sep="\n")
    global_value = [x for x in range(10) if x % 2 == 0][::-1]
    del global_value[0]
