import pytest

from scenes.legacy_scene_utils.scripts import rewrite, rewrite_properties
from scenes.legacy_scene_utils.symbols import MAX_DEPTH


@pytest.mark.parametrize(
    ("latex", "expected"),
    [
        ("x_{a}_b", "x_{a_{b}}"),
        ("x_{a}_b_c", "x_{a_{b_{c}}}"),
        # The parser reads a nested subscript only last.
        ("x_{a_{c}}_b", "x_{a_{c_{b}}}"),
        ("x_{a_c}_b", "x_{a_{c_{b}}}"),
        ("x_{a_\\theta}_b", "x_{a_{\\theta_{b}}}"),
        ("x_{\\hat{a}}_b", "x_{\\hat{a}_{b}}"),
        # Without the parentheses, the parser would read `e^(-(a^2))`.
        ("e^{-a}^2", "e^{\\left(-a\\right)^{2}}"),
        ("e^{a}^{b}+1", "e^{\\left(a\\right)^{b}}+1"),
        ("e^{a}^{b}^{c}", "e^{\\left(a\\right)^{\\left(b\\right)^{c}}}"),
        ("e^{a}^b^c", "e^{\\left(a\\right)^{\\left(b\\right)^{c}}}"),
        ("x^.5", "x^{.5}"),
        ("x^.5e-3", "x^{.5e-3}"),
        ("t^.25e^{-t}", "t^{.25}e^{-t}"),
    ],
)
def test_rewrites_scripts(latex, expected):
    assert rewrite(latex) == expected


@pytest.mark.parametrize(
    "latex",
    [
        "x_{a}^{b}",
        # A command is not a subscript the parser reads.
        "x_{a}_\\alpha",
        # `!` binds to `b`; after a join it would bind to `a^b`.
        "x^{a}^b!",
        # Not `x^{.2}5e+x`, which splits the number.
        "x^.25e+x",
    ],
)
def test_keeps_text_as_written(latex):
    assert rewrite(latex) == latex


def test_nests_no_deeper_than_the_depth_cap():
    # A limit, not a goal: past the cap `_c` follows the nested subscript, which
    # the parser rejects.
    name = "a_{" * (MAX_DEPTH + 1) + "b" + "}" * (MAX_DEPTH + 1)
    assert rewrite(f"x_{{{name}}}_c") == f"x_{{{name}_{{c}}}}"


def test_rewrites_a_definitions_left_side_and_params():
    properties = {
        "value": {"type": "assignment", "lhs": "x_{a}_b", "rhs": "x_{a}_b+1"},
        "expr": {"type": "function", "params": ["t_{a}_b"], "rhs": "t_{a}_b"},
    }
    assert rewrite_properties(properties) == {
        "value": {"type": "assignment", "lhs": "x_{a_{b}}", "rhs": "x_{a_{b}}+1"},
        "expr": {"type": "function", "params": ["t_{a_{b}}"], "rhs": "t_{a_{b}}"},
    }
