"""The grammar's reader in Python: ``checkGrammar`` of packages/math-grammar,
whose comments say why each step is as it is. That package writes
``grammar.json`` and the cases that hold this reader to its own."""

import json
import re
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

_RULES = {
    rule["name"]: rule["expression"]
    for rule in json.loads((Path(__file__).parent / "grammar.json").read_text())[
        "rules"
    ]
}
_START = next(iter(_RULES))


def _literals(node: dict) -> Iterator[str]:
    if node["type"] == "literal":
        yield node["value"]
    for part in (
        node.get("elements") or node.get("alternatives") or [node.get("expression")]
    ):
        if part:
            yield from _literals(part)


# The names of the grammar's commands, without the backslash (`frac`, `sin`),
# and of its environments (`cases`).
GRAMMAR_WORDS = frozenset(
    word
    for expression in _RULES.values()
    for literal in _literals(expression)
    for word in re.findall(r"[a-zA-Z]+", literal)
)

MAX_LENGTH = 50_000
MAX_DEPTH = 40

_NON_ASCII = re.compile(r"[^\x00-\x7F]")
_TOKEN = re.compile(r"\\[a-zA-Z]+|\\.|.", re.DOTALL)
_OPENS = {"{", "\\left", "\\begin"}
_CLOSES = {"}", "\\right", "\\end"}


@dataclass(frozen=True)
class Refusal:
    reason: Literal["grammar", "non-ascii", "length", "depth"]
    # Where reading stopped, as an index into the text.
    offset: int


def _too_deep_at(text: str) -> int | None:
    depth = 0
    for token in _TOKEN.finditer(text):
        if token.group() in _OPENS:
            depth += 1
            if depth > MAX_DEPTH:
                return token.start()
        elif token.group() in _CLOSES:
            depth = max(0, depth - 1)
    return None


def _token_start(text: str, at: int) -> int:
    return next((t.start() for t in _TOKEN.finditer(text) if t.end() > at), at)


def _furthest_failure(text: str) -> int | None:
    """None when all of ``text`` reads, else the furthest index at which a
    literal, a class or a ``!`` failed outside a lookahead."""
    furthest = 0
    lookaheads = 0

    def fail(at: int) -> int:
        nonlocal furthest
        if not lookaheads and at > furthest:
            furthest = at
        return -1

    def read(node: dict, at: int) -> int:
        """The index after ``node``, read from ``at``, or -1."""
        nonlocal lookaheads
        # A loop and not a call: with a call for each, MAX_DEPTH nested groups
        # take most of Python's recursion limit.
        while node["type"] in ("rule_ref", "group"):
            node = _RULES[node["name"]] if "name" in node else node["expression"]
        match node["type"]:
            case "literal":
                found = text.startswith(node["value"], at)
                return at + len(node["value"]) if found else fail(at)
            case "class":
                found = at < len(text) and any(
                    part == text[at]
                    if isinstance(part, str)
                    else part[0] <= text[at] <= part[1]
                    for part in node["parts"]
                )
                return at + 1 if found else fail(at)
            case "sequence":
                for element in node["elements"]:
                    at = read(element, at)
                    if at < 0:
                        break
                return at
            case "choice":
                for alternative in node["alternatives"]:
                    end = read(alternative, at)
                    if end >= 0:
                        return end
                return -1
            case "optional":
                end = read(node["expression"], at)
                return at if end < 0 else end
            case "zero_or_more" | "one_or_more":
                end = -1 if node["type"] == "one_or_more" else at
                while (at := read(node["expression"], at)) >= 0:
                    end = at
                return end
            case "simple_and" | "simple_not":
                lookaheads += 1
                reads = read(node["expression"], at) >= 0
                lookaheads -= 1
                if node["type"] == "simple_and":
                    return at if reads else -1
                return fail(at) if reads else at
        raise ValueError(f"Unknown grammar node: {node}")

    return None if read(_RULES[_START], 0) == len(text) else furthest


def check_grammar(text: str) -> Refusal | None:
    """None when ``text`` is in the grammar and within its two limits. That
    says nothing about whether it evaluates: ``1+`` is in the grammar."""
    if non_ascii := _NON_ASCII.search(text):
        return Refusal("non-ascii", non_ascii.start())
    if len(text) > MAX_LENGTH:
        return Refusal("length", MAX_LENGTH)
    if (deep_at := _too_deep_at(text)) is not None:
        return Refusal("depth", deep_at)
    if (furthest := _furthest_failure(text)) is not None:
        return Refusal("grammar", _token_start(text, furthest))
    return None
