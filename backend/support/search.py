"""Helpers for text search."""


def contains_pattern(term: str) -> str:
    """A LIKE pattern that matches `term` anywhere, with % and _ taken literally.

    Use it with `.like(pattern, escape="\\")`.
    """
    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"
