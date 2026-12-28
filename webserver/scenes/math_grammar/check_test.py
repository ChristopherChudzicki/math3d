import json
from pathlib import Path

from scenes.math_grammar.check import (
    GRAMMAR_WORDS,
    MAX_DEPTH,
    MAX_LENGTH,
    Refusal,
    check_grammar,
)

# What the JavaScript reader answers: `yarn workspace @math3d/math-grammar generate`.
CASES = json.loads((Path(__file__).parent / "check_cases.json").read_text())


def test_it_gives_the_javascript_readers_answer():
    differing = [
        (text, answer, expected)
        for text, *refusal in CASES["cases"]
        if (answer := check_grammar(text))
        != (expected := Refusal(*refusal) if refusal else None)
    ]
    assert differing[:5] == []


def test_it_has_the_javascript_readers_words():
    assert sorted(GRAMMAR_WORDS) == CASES["words"]


def test_the_length_limit():
    assert CASES["maxLength"] == MAX_LENGTH
    assert check_grammar("1" * MAX_LENGTH) is None
    assert check_grammar("1" * (MAX_LENGTH + 1)) == Refusal("length", MAX_LENGTH)


def test_an_escaped_brace_is_not_a_group():
    assert check_grammar("\\{" * (MAX_DEPTH + 1)) is None


def test_the_deepest_text_leaves_stack_for_the_caller():
    """The API calls this with Django's own frames below it."""
    # Of the groups that nest, a subscript after a bracket takes the most calls.
    nested = "(x_{" * MAX_DEPTH + "}" * MAX_DEPTH

    def under(frames: int):
        return under(frames - 1) if frames else check_grammar(nested)

    assert under(400) is None
