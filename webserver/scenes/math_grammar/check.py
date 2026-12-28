"""The grammar's reader in Python. It gives the answers of ``checkGrammar`` in
packages/math-grammar, whose comments say why the offset is as it is; ADR-0014
says where the limits come from. That package writes ``grammar.json`` and the
cases that hold this reader to its own.

``checkGrammar`` walks the grammar's nodes as it reads. This reader compiles
each node into a closure at import, and a choice tries only the alternatives
that can start with the next character. In Python each of the two makes a check
about three times as fast."""

import json
import re
from collections.abc import Callable, Iterator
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
# `_TOKEN` without the plain characters: skipping them makes a check over 10%
# faster. An escaped character stays, or the brace of `\{` would open a group.
_NESTING = re.compile(r"\\[a-zA-Z]+|\\.|[{}]", re.DOTALL)
_OPENS = {"{", "\\left", "\\begin"}
_CLOSES = {"}", "\\right", "\\end"}


@dataclass(frozen=True)
class Refusal:
    reason: Literal["grammar", "non-ascii", "length", "depth"]
    # Where reading stopped, as an index into the text.
    offset: int


def _too_deep_at(text: str) -> int | None:
    depth = 0
    for token in _NESTING.finditer(text):
        if token.group() in _OPENS:
            depth += 1
            if depth > MAX_DEPTH:
                return token.start()
        elif token.group() in _CLOSES:
            depth = max(0, depth - 1)
    return None


def _token_start(text: str, at: int) -> int:
    return next((t.start() for t in _TOKEN.finditer(text) if t.end() > at), at)


# Reads ASCII text from an index and returns the index after what it read, or -1.
# The list holds one number, the furthest index at which a literal, a class or a
# `!` failed: a lookahead reads with a list of its own, so its failures don't count.
type _Read = Callable[[str, int, list[int]], int]


def _fail(_text: str, at: int, furthest: list[int]) -> int:
    # `max()` makes the whole check 10% slower.
    if at > furthest[0]:  # noqa: PLR1730
        furthest[0] = at
    return -1


def _class_chars(node: dict) -> set[str]:
    return {
        chr(code)
        # A part is a character or a [first, last] pair.
        for part in node["parts"]
        for code in range(ord(part[0]), ord(part[-1]) + 1)
    }


# Every character that `_NON_ASCII` lets through, and "" for the end of the text.
_NEXT_CHARS = {"", *map(chr, range(128))}


def _first_chars(node: dict) -> set[str]:
    """The next characters ``node`` has to be read at: at any other, all it does
    is record a failure there. All of them for a node that may read nothing or
    that starts with a lookahead (a ``&`` that fails records nothing)."""
    match node["type"]:
        case "rule_ref":
            return _first_chars(_RULES[node["name"]])
        case "group" | "one_or_more":
            return _first_chars(node["expression"])
        case "literal":
            return {node["value"][0]}
        case "class":
            return _class_chars(node)
        case "sequence":
            return _first_chars(node["elements"][0])
        case "choice":
            return set().union(*map(_first_chars, node["alternatives"]))
    return _NEXT_CHARS


_readers: dict[str, _Read] = {}


def _rule_reader(name: str) -> _Read:
    if name not in _readers:
        # For a rule that refers to itself: found while the rule is being
        # compiled, and looks up the finished reader when called.
        _readers[name] = lambda text, at, furthest: _readers[name](text, at, furthest)
        _readers[name] = _compile(_RULES[name])
    return _readers[name]


def _compile(node: dict) -> _Read:
    match node["type"]:
        # These two add no closure of their own: with a call for each,
        # MAX_DEPTH nested groups take most of Python's recursion limit.
        case "rule_ref":
            return _rule_reader(node["name"])
        case "group":
            return _compile(node["expression"])

        case "literal":
            value, length = node["value"], len(node["value"])

            def read(text: str, at: int, furthest: list[int]) -> int:
                if text.startswith(value, at):
                    return at + length
                return _fail(text, at, furthest)

        case "class":
            chars = _class_chars(node)

            def read(text: str, at: int, furthest: list[int]) -> int:
                # A slice is "" at the end of the text, where an index raises.
                if text[at : at + 1] in chars:
                    return at + 1
                return _fail(text, at, furthest)

        case "sequence":
            elements = [_compile(element) for element in node["elements"]]

            def read(text: str, at: int, furthest: list[int]) -> int:
                for element in elements:
                    at = element(text, at, furthest)
                    if at < 0:
                        break
                return at

        case "choice":
            alternatives = [
                (_compile(part), _first_chars(part)) for part in node["alternatives"]
            ]
            # The alternatives to try at each next character, in order. The others
            # would all fail at one index, which can be the refusal's offset, so
            # `_fail` stands in for them; `fromkeys` drops all but the first one.
            by_next_char = {
                char: [
                    *dict.fromkeys(
                        reader if char in firsts else _fail
                        for reader, firsts in alternatives
                    )
                ]
                for char in _NEXT_CHARS
            }

            def read(text: str, at: int, furthest: list[int]) -> int:
                for alternative in by_next_char[text[at : at + 1]]:
                    end = alternative(text, at, furthest)
                    if end >= 0:
                        return end
                return -1

        case "optional":
            expression = _compile(node["expression"])

            def read(text: str, at: int, furthest: list[int]) -> int:
                end = expression(text, at, furthest)
                return at if end < 0 else end

        case "zero_or_more" | "one_or_more":
            expression = _compile(node["expression"])
            needs_one = node["type"] == "one_or_more"

            def read(text: str, at: int, furthest: list[int]) -> int:
                end = -1 if needs_one else at
                while (at := expression(text, at, furthest)) >= 0:
                    end = at
                return end

        case "simple_and":
            expression = _compile(node["expression"])

            def read(text: str, at: int, furthest: list[int]) -> int:
                return at if expression(text, at, [0]) >= 0 else -1

        case "simple_not":
            expression = _compile(node["expression"])

            def read(text: str, at: int, furthest: list[int]) -> int:
                if expression(text, at, [0]) >= 0:
                    return _fail(text, at, furthest)
                return at

        case _:
            raise ValueError(f"Unknown grammar node: {node}")
    return read


_read_start = _rule_reader(_START)


def _furthest_failure(text: str) -> int | None:
    """None when all of ``text`` reads, else the furthest index at which a
    literal, a class or a ``!`` failed outside a lookahead."""
    furthest = [0]
    return None if _read_start(text, 0, furthest) == len(text) else furthest[0]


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
